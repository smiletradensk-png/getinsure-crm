import { PermissionsAndroid, Platform, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  initializeDatabase, getAllLeadsLocal, saveLeadLocal, saveInteractionLocal,
  hasCallLog, saveCallLog,
} from './database';

let CallLogs: any = null;
try { CallLogs = require('react-native-call-log').default || require('react-native-call-log'); } catch {}

export const last10 = (n: string) => String(n || '').replace(/\D/g, '').slice(-10);

export const fmtDur = (s: number) => {
  s = Math.max(0, Math.round(s || 0));
  const m = Math.floor(s / 60), r = s % 60;
  if (m === 0) return `${r} सेकंद`;
  return r ? `${m} मि ${r} से` : `${m} मि`;
};

// ── "who did I just call" — set when the user taps Call, read when the app returns ──
export type PendingCall = { leadId: string; name: string; mobile: string; startedAt: number };
let pending: PendingCall | null = null;
export const peekPendingCall = () => pending;
export const takePendingCall = () => { const p = pending; pending = null; return p; };

export const dialLead = (lead: { id: string; name: string; mobile: string }) => {
  pending = { leadId: lead.id, name: lead.name, mobile: lead.mobile, startedAt: Date.now() };
  Linking.openURL(`tel:${lead.mobile}`);
};

export const hasCallPermission = async (): Promise<boolean> => {
  if (Platform.OS !== 'android' || !CallLogs) return false;
  try { return await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_CALL_LOG); } catch { return false; }
};

export const requestCallPermission = async (): Promise<boolean> => {
  if (Platform.OS !== 'android' || !CallLogs) return false;
  try {
    const r = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.READ_CALL_LOG,
      PermissionsAndroid.PERMISSIONS.READ_PHONE_STATE,
    ]);
    return r[PermissionsAndroid.PERMISSIONS.READ_CALL_LOG] === PermissionsAndroid.RESULTS.GRANTED;
  } catch { return false; }
};

const typeLabel = (type: string, dur: number) => {
  switch (type) {
    case 'OUTGOING': case 'WIFI_OUTGOING': return dur > 0 ? `Outgoing call · connected · ${fmtDur(dur)}` : 'Outgoing call · not answered';
    case 'INCOMING': case 'WIFI_INCOMING': case 'ANSWERED_EXTERNALLY': return `Incoming call · ${fmtDur(dur)}`;
    case 'MISSED': return 'Missed call (lead called you)';
    case 'REJECTED': return 'Call rejected';
    default: return `Call · ${fmtDur(dur)}`;
  }
};

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export type SyncResult = { ok: boolean; added: number; latest: Record<string, { type: string; duration: number; ts: number }> };

// Read the phone's call log, keep only calls with our leads, write them as interactions.
export const syncCallLogs = async (full = false): Promise<SyncResult> => {
  const out: SyncResult = { ok: false, added: 0, latest: {} };
  try {
    if (!(await hasCallPermission())) return out;
    await initializeDatabase();
    const email = (await AsyncStorage.getItem('user_email')) ?? '';
    const leads = getAllLeadsLocal(email);
    const byNum: Record<string, any> = {};
    leads.forEach((l: any) => { const k = last10(l.mobile); if (k.length === 10) byNum[k] = l; });

    const lastTs = full ? 0 : Number(await AsyncStorage.getItem('call_sync_ts')) || (Date.now() - 30 * 24 * 3600 * 1000);
    const logs: any[] = await CallLogs.load(-1, { minTimestamp: lastTs });
    let maxTs = lastTs;
    const today = ymd(new Date());

    for (const lg of logs || []) {
      const ts = Number(lg.timestamp) || 0;
      if (ts > maxTs) maxTs = ts;
      const lead = byNum[last10(lg.phoneNumber)];
      if (!lead) continue;
      const id = `call_${lg.id}_${ts}`;
      if (hasCallLog(id)) continue;
      const dur = Number(lg.duration) || 0;
      const when = new Date(ts);
      saveCallLog({ id, lead_id: lead.id, number: last10(lg.phoneNumber), type: lg.type, duration: dur, ts });
      await saveInteractionLocal({
        id,
        lead_id: lead.id,
        type: 'Call',
        description: typeLabel(lg.type, dur) + (lg.simDisplayName ? ` · ${lg.simDisplayName}` : ''),
        interaction_date: ymd(when),
        interaction_time: `${pad(when.getHours())}:${pad(when.getMinutes())}`,
        created_at: when.toISOString(),
      });
      out.added++;
      const prev = out.latest[lead.id];
      if (!prev || prev.ts < ts) out.latest[lead.id] = { type: lg.type, duration: dur, ts };

      // Not answered / missed → bring the lead back into today's follow-ups
      const notConnected = (lg.type === 'MISSED') || ((lg.type === 'OUTGOING' || lg.type === 'WIFI_OUTGOING') && dur === 0);
      const closed = ['Closed', 'Not Interested'].includes(lead.status);
      const fd = String(lead.next_followup_date || '').slice(0, 10);
      if (notConnected && !closed && (!fd || fd < today) && ymd(when) === today && !full) {
        const t2 = new Date(Math.min(Date.now() + 2 * 3600 * 1000, new Date().setHours(20, 0, 0, 0)));
        await saveLeadLocal({
          ...lead,
          next_followup_date: today,
          next_followup_time: `${pad(t2.getHours())}:${pad(t2.getMinutes())}`,
          next_followup_type: 'Call',
          updated_at: new Date().toISOString(),
        }, lead.user_email || email);
        lead.next_followup_date = today;
      }
    }
    await AsyncStorage.setItem('call_sync_ts', String(maxTs + 1));
    out.ok = true;
    return out;
  } catch (e) {
    console.error('syncCallLogs', e);
    return out;
  }
};
