import React, { useEffect, useRef, useState } from 'react';
import { AppState, Modal, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  peekPendingCall, takePendingCall, syncCallLogs, requestCallPermission, hasCallPermission, fmtDur,
} from '../utils/callTracker';
import {
  initializeDatabase, getLeadByIdLocal, updateLeadStatusLocal, saveLeadLocal, saveInteractionLocal,
} from '../utils/database';
import { loadDropdowns, DEFAULT_STATUSES } from '../utils/dropdowns';
import { scheduleFollowupNotification, cancelAllLeadNotifications } from '../utils/notifications';
import { emitDataChanged } from '../utils/events';
import { fmt12 } from '../utils/time12';
import TimePickerModal from './TimePickerModal';
import DatePickModal from './DatePickModal';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

const DATES = [
  { k: 'none', label: 'तारीख नको', v: '' },
  { k: 'today', label: 'आज', v: 0 },
  { k: 'tom', label: 'उद्या', v: 1 },
  { k: 'd3', label: '3 दिवस', v: 3 },
  { k: 'w1', label: '1 आठवडा', v: 7 },
  { k: 'm1', label: '1 महिना', v: 30 },
  { k: 'custom', label: '📅 तारीख निवडा', v: -1 },
];

// Appears right after you come back from a phone call made through the app.
export default function PostCallSheet() {
  const [show, setShow] = useState(false);
  const [lead, setLead] = useState<any>(null);
  const [call, setCall] = useState<{ type: string; duration: number; ts?: number } | null>(null);
  const [status, setStatus] = useState('');
  const [statuses, setStatuses] = useState<string[]>(DEFAULT_STATUSES);
  const [note, setNote] = useState('');
  const [dateKey, setDateKey] = useState('none');
  const [time, setTime] = useState('10:00');
  const [showTime, setShowTime] = useState(false);
  const [customDate, setCustomDate] = useState('');
  const [showDate, setShowDate] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', async st => {
      if (st !== 'active' || busy.current) return;
      const p = peekPendingCall();
      if (!p) {
        // Call made from the dialer / Truecaller directly: sync, and offer the same sheet for a fresh call with a lead
        if (await hasCallPermission()) {
          busy.current = true;
          try {
            const r = await syncCallLogs();
            if (r.added) emitDataChanged();
            const fresh = Object.entries(r.latest).filter(([, c]) => Date.now() - c.ts < 20 * 60 * 1000).sort((a, b) => b[1].ts - a[1].ts)[0];
            if (fresh && !show) {
              await initializeDatabase();
              const l = getLeadByIdLocal(fresh[0]);
              if (l) {
                const dd = await loadDropdowns().catch(() => null);
                if (dd?.statuses?.length) setStatuses(dd.statuses);
                setLead(l); setStatus(l.status); setNote(''); setDateKey('none'); setTime('10:00'); setCustomDate('');
                setCall({ type: fresh[1].type, duration: fresh[1].duration, ts: fresh[1].ts });
                setShow(true);
              }
            }
          } finally { busy.current = false; }
        }
        return;
      }
      if (Date.now() - p.startedAt < 4000) return;
      busy.current = true;
      takePendingCall();
      try {
        await initializeDatabase();
        const asked = await AsyncStorage.getItem('call_perm_asked');
        if (!(await hasCallPermission()) && !asked) {
          await AsyncStorage.setItem('call_perm_asked', '1');
          await requestCallPermission();
        }
        await new Promise(r => setTimeout(r, 1200));
        const res = await syncCallLogs();
        const l = getLeadByIdLocal(p.leadId);
        if (!l) return;
        const dd = await loadDropdowns().catch(() => null);
        if (dd?.statuses?.length) setStatuses(dd.statuses);
        setLead(l); setStatus(l.status); setNote(''); setDateKey('none'); setTime('10:00'); setCustomDate('');
        setCall(res.latest[p.leadId] || null);
        setShow(true);
        emitDataChanged();
      } finally { busy.current = false; }
    });
    return () => sub.remove();
  }, []);

  const save = async () => {
    if (!lead) return;
    try {
      if (status !== lead.status) {
        updateLeadStatusLocal(lead.id, status);
        if (status === 'Closed' || status === 'Not Interested') await cancelAllLeadNotifications(lead.id);
      }
      const opt = DATES.find(d => d.k === dateKey)!;
      const nextDate = opt.v === '' ? '' : opt.k === 'custom' ? customDate : addDays(opt.v as number);
      if (note.trim() || nextDate) {
        await saveInteractionLocal({
          lead_id: lead.id, type: 'Call', description: note.trim() || 'Follow-up set after call',
          interaction_date: ymd(new Date()), interaction_time: `${pad(new Date().getHours())}:${pad(new Date().getMinutes())}`,
          next_appointment_date: nextDate, next_appointment_time: nextDate ? time : '', next_appointment_type: nextDate ? 'Call' : '',
          created_at: new Date().toISOString(),
        });
      }
      if (nextDate) {
        const fresh = getLeadByIdLocal(lead.id) || lead;
        await saveLeadLocal({ ...fresh, status, next_followup_date: nextDate, next_followup_time: time, next_followup_type: 'Call', updated_at: new Date().toISOString() }, fresh.user_email || '');
        await cancelAllLeadNotifications(lead.id);
        await scheduleFollowupNotification(lead.id, lead.name, nextDate, time);
      }
    } catch (e) { console.error(e); }
    setShow(false);
    emitDataChanged();
  };

  if (!lead) return null;
  const connected = call && call.duration > 0;
  return (
    <Modal visible={show} transparent animationType="slide" onRequestClose={() => setShow(false)}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.head}>
            <MaterialCommunityIcons name={connected ? 'phone-check' : 'phone-missed'} size={26} color={connected ? '#2E7D32' : '#C62828'} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={s.name} numberOfLines={1}>{lead.name}</Text>
              <Text style={[s.sub, { color: connected ? '#2E7D32' : '#C62828' }]}>
                {call ? (connected ? `संपर्क झाला · ${fmtDur(call.duration)}` : 'फोन उचलला नाही / संपर्क झाला नाही') : 'कॉलची माहिती उपलब्ध नाही'}
              </Text>
              <Text style={s.stamp}>🕒 {new Date(call?.ts || Date.now()).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}</Text>
            </View>
            <TouchableOpacity onPress={() => setShow(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <MaterialCommunityIcons name="close" size={24} color="#757575" />
            </TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={s.label}>स्टेटस</Text>
            <View style={s.wrap}>
              {statuses.map(st => (
                <TouchableOpacity key={st} onPress={() => setStatus(st)} style={[s.chip, status === st && s.chipOn]}>
                  <Text style={[s.chipTxt, status === st && { color: '#fff' }]}>{st}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.label}>नोट</Text>
            <TextInput style={s.input} value={note} onChangeText={setNote} placeholder="काय बोलणे झाले? (कीबोर्डवरील माइकने मराठीत बोलून लिहा)" multiline />
            <Text style={s.label}>पुढचा फॉलो-अप</Text>
            <View style={s.wrap}>
              {DATES.map(d => (
                <TouchableOpacity key={d.k} onPress={() => { setDateKey(d.k); if (d.k === 'custom') setShowDate(true); }} style={[s.chip, dateKey === d.k && s.chipOn]}>
                  <Text style={[s.chipTxt, dateKey === d.k && { color: '#fff' }]}>{d.k === 'custom' && customDate ? `📅 ${customDate.split('-').reverse().join('-')}` : d.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {dateKey !== 'none' && (
              <TouchableOpacity style={s.timeBtn} onPress={() => setShowTime(true)}>
                <MaterialCommunityIcons name="clock-outline" size={18} color="#1A237E" />
                <Text style={s.timeTxt}>{fmt12(time)}</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
          <TouchableOpacity style={s.save} onPress={save}><Text style={s.saveTxt}>सेव्ह करा</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <DatePickModal visible={showDate} value={customDate} minDate={ymd(new Date())} onClose={() => { setShowDate(false); if (!customDate) setDateKey('none'); }} onSelect={d => { setCustomDate(d); setShowDate(false); }} />
      <TimePickerModal visible={showTime} value={time} onClose={() => setShowTime(false)} onSelect={v => { setTime(v); setShowTime(false); }} />
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, maxHeight: '88%' },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  name: { fontSize: 18, fontWeight: '800', color: '#1A237E' },
  stamp: { fontSize: 12, color: '#616161', marginTop: 2 },
  sub: { fontSize: 13, fontWeight: '600', marginTop: 2 },
  label: { fontSize: 12, fontWeight: '700', color: '#757575', marginTop: 12, marginBottom: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: '#F1F3F8', borderWidth: 1, borderColor: '#D6DAE3' },
  chipOn: { backgroundColor: '#1A237E', borderColor: '#1A237E' },
  chipTxt: { fontSize: 13, fontWeight: '600', color: '#424242' },
  input: { borderWidth: 1, borderColor: '#D6DAE3', borderRadius: 12, padding: 10, minHeight: 64, textAlignVertical: 'top', fontSize: 14, color: '#212121' },
  timeBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: 10, backgroundColor: '#EEF1FA', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, gap: 6 },
  timeTxt: { fontWeight: '700', color: '#1A237E' },
  save: { backgroundColor: '#1A237E', borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  saveTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
