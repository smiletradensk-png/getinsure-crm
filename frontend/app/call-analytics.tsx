import React, { useCallback, useState } from 'react';
import { Share, Alert, View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeDatabase, getCallLogsSince, getAllLeadsLocal, getAllInteractionsLocal } from '../utils/database';
import { syncCallLogs, hasCallPermission, requestCallPermission, fmtDur } from '../utils/callTracker';
import { fmt12 } from '../utils/time12';
import RecordingButton from '../components/RecordingButton';
import { getRecFolder, pickRecFolder, clearRecFolder, loadRecordings } from '../utils/recordings';
import { C } from './theme';

const RANGES = [{ k: 1, label: 'आज' }, { k: 7, label: '7 दिवस' }, { k: 30, label: '30 दिवस' }, { k: 3650, label: 'सर्व' }];
const isOut = (t: string) => t === 'OUTGOING' || t === 'WIFI_OUTGOING';
const isIn = (t: string) => t === 'INCOMING' || t === 'WIFI_INCOMING' || t === 'ANSWERED_EXTERNALLY';

export default function CallAnalytics() {
  const [days, setDays] = useState(7);
  const [perm, setPerm] = useState(true);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<string>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [leadMap, setLeadMap] = useState<Record<string, any>>({});
  const [recDir, setRecDir] = useState<string | null>(null);
  const [recCount, setRecCount] = useState(0);
  const [recSample, setRecSample] = useState('');

  const fullSync = async () => {
    setLoading(true);
    const r = await syncCallLogs(true);
    await load(days, false);
    Alert.alert('सिंक पूर्ण', r.ok ? `फोनच्या संपूर्ण कॉल हिस्टरीतून ${r.added} नवीन कॉल्स लीड्सशी जोडले.` : 'कॉल लॉगची परवानगी हवी.');
  };

  const load = async (d = days, doSync = true) => {
    await initializeDatabase();
    const ok = await hasCallPermission();
    setPerm(ok);
    if (ok && doSync) await syncCallLogs();
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const since = d >= 3650 ? 0 : d === 1 ? start.getTime() : Date.now() - d * 86400000;
    setRows(getCallLogsSince(since));
    const email = (await AsyncStorage.getItem('user_email')) ?? '';
    const m: Record<string, string> = {};
    getAllLeadsLocal(email).forEach((l: any) => { m[l.id] = l.name; });
    setNames(m);
    const lm: Record<string, any> = {};
    getAllLeadsLocal(email).forEach((l: any) => { lm[l.id] = l; });
    setLeadMap(lm);
    const rd = await getRecFolder();
    setRecDir(rd);
    if (rd) { try { const fl = await loadRecordings(true); setRecCount(fl.length); setRecSample(fl.length ? `${fl[0].name} → ${fl[0].ts ? new Date(fl[0].ts).toLocaleString('en-IN') : 'वेळ वाचता आली नाही'}` : ''); } catch {} }
    setLoading(false);
  };

  useFocusEffect(useCallback(() => { load(); }, []));

  const out = rows.filter(r => isOut(r.type));
  const outConn = out.filter(r => r.duration > 0);
  const inn = rows.filter(r => isIn(r.type));
  const missed = rows.filter(r => r.type === 'MISSED');
  const rejected = rows.filter(r => r.type === 'REJECTED');
  const talk = rows.reduce((a, r) => a + (r.duration || 0), 0);
  const connectedAll = rows.filter(r => r.duration > 0);
  const avg = connectedAll.length ? talk / connectedAll.length : 0;

  // best time to call: hour with the best connect rate (at least 3 outgoing calls)
  const hours: Record<number, { t: number; c: number }> = {};
  out.forEach(r => { const h = new Date(r.ts).getHours(); hours[h] = hours[h] || { t: 0, c: 0 }; hours[h].t++; if (r.duration > 0) hours[h].c++; });
  let best: { h: number; rate: number } | null = null;
  Object.keys(hours).forEach(k => { const v = hours[+k]; if (v.t >= 3) { const rate = v.c / v.t; if (!best || rate > best.rate) best = { h: +k, rate }; } });
  const hh = (h: number) => fmt12(`${String(h).padStart(2, '0')}:00`);

  // contacted leads (connected call in range) with no note written by hand
  const noteIds = new Set<string>();
  try { getAllInteractionsLocal().forEach((i: any) => { if (!String(i.id).startsWith('call_') && String(i.description || '').trim()) noteIds.add(i.lead_id); }); } catch {}
  const contactedMap: Record<string, number> = {};
  rows.forEach(r => { if (r.duration > 0) contactedMap[r.lead_id] = (contactedMap[r.lead_id] || 0) + 1; });
  const contactedIds = Object.keys(contactedMap);
  const noNote = contactedIds.filter(id => !noteIds.has(id));

  const todayS = new Date().toISOString().slice(0, 10);
  const noFollow = contactedIds.filter(id => {
    const l = leadMap[id]; if (!l) return false;
    if (['Closed', 'Not Interested'].includes(l.status)) return false;
    const fd = String(l.next_followup_date || '').slice(0, 10);
    return !fd || fd < todayS;
  });
  const attempts: Record<string, number> = {};
  rows.forEach(r => { if (isOut(r.type)) attempts[r.lead_id] = (attempts[r.lead_id] || 0) + 1; });
  const unreached = Object.keys(attempts).filter(id => attempts[id] >= 2 && !rows.some(r => r.lead_id === id && r.duration > 0) && !['Closed', 'Not Interested'].includes((leadMap[id] || {}).status));
  unreached.forEach(id => { contactedMap[id] = attempts[id]; });
  const leadLists: Record<string, string[]> = { nonote: noNote, nofollow: noFollow, unreached };
  const rangeName = (RANGES.find(r => r.k === days) || RANGES[0]).label;
  const shareReport = () => Share.share({ message:
`📞 GetInsure कॉल रिपोर्ट (${rangeName})
एकूण कॉल्स: ${rows.length}
केलेले: ${out.length} (संपर्क झाला ${outConn.length}, उचलला नाही ${out.length - outConn.length})
आलेले: ${inn.length} · Missed: ${missed.length}
एकूण बोलणे: ${fmtDur(talk)} · सरासरी: ${fmtDur(avg)}
संपर्क झालेले लीड्स: ${contactedIds.length}
नोट नाही: ${noNote.length} · फॉलोअप नाही: ${noFollow.length}
संपर्क न झालेले (2+ प्रयत्न): ${unreached.length}` });

  const LABELS: Record<string, string> = { all: 'सर्व कॉल्स', out: 'केलेले कॉल्स', out_ok: 'संपर्क झालेले', out_no: 'उचलला नाही', in: 'उचललेले (Incoming)', missed: 'Missed', rej: 'Rejected', talk: 'बोलणे झालेले कॉल्स', nonote: 'संपर्क झाला पण नोट नाही (लीड्स)', nofollow: 'संपर्क झाला पण फॉलोअप नाही (लीड्स)', unreached: 'संपर्क न झालेले (2+ प्रयत्न, लीड्स)' };
  const COUNTS: Record<string, number> = { all: rows.length, out: out.length, out_ok: outConn.length, out_no: out.length - outConn.length, in: inn.length, missed: missed.length, rej: rejected.length, talk: connectedAll.length, nonote: 0, nofollow: 0, unreached: 0 };
  const shown = rows.filter(r => {
    switch (sel) {
      case 'out': return isOut(r.type);
      case 'out_ok': return isOut(r.type) && r.duration > 0;
      case 'out_no': return isOut(r.type) && r.duration === 0;
      case 'in': return isIn(r.type);
      case 'missed': return r.type === 'MISSED';
      case 'rej': return r.type === 'REJECTED';
      case 'talk': return r.duration > 0;
      default: return true;
    }
  });

  const Tile = ({ label, value, color, icon, k }: any) => (
    <TouchableOpacity activeOpacity={0.8} onPress={() => setSel(sel === k ? 'all' : k)} style={[s.tile, { borderTopColor: color }, sel === k && { backgroundColor: color + '18', borderWidth: 1.5, borderColor: color }]}>
      <MaterialCommunityIcons name={icon} size={20} color={color} />
      <Text style={[s.tv, { color }]}>{value}</Text>
      <Text style={s.tl}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={s.c} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => router.back()} style={{ marginRight: 12 }}><MaterialCommunityIcons name="arrow-left" size={24} color="#fff" /></TouchableOpacity>
        <Text style={s.title}>Calls Analytics</Text>
      </View>
      <View style={s.tabs}>
        {RANGES.map(r => (
          <TouchableOpacity key={r.k} style={[s.tab, days === r.k && s.tabOn]} onPress={() => { setDays(r.k); load(r.k, false); }}>
            <Text style={[s.tabTxt, days === r.k && { color: '#fff' }]}>{r.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {loading ? <ActivityIndicator style={{ marginTop: 40 }} color={C.navy} /> : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          {!perm && (
            <View style={s.warn}>
              <Text style={{ color: '#E65100', fontWeight: '700' }}>कॉल लॉगची परवानगी हवी</Text>
              <Text style={{ color: '#6D4C41', marginTop: 4 }}>लीड्सशी झालेल्या कॉल्सची वेळ आणि कालावधी आपोआप नोंदवण्यासाठी परवानगी द्या. इतर नंबर वाचले किंवा साठवले जात नाहीत.</Text>
              <TouchableOpacity style={s.permBtn} onPress={async () => { await requestCallPermission(); load(days); }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>परवानगी द्या</Text>
              </TouchableOpacity>
            </View>
          )}
          <TouchableOpacity style={[s.permBtn, { marginBottom: 8, backgroundColor: '#2E7D32' }]} onPress={shareReport}>
            <Text style={{ color: '#fff', fontWeight: '800', textAlign: 'center' }}>📤 रिपोर्ट शेअर करा (WhatsApp)</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[s.permBtn, { marginBottom: 12, backgroundColor: C.navy }]} onPress={fullSync}>
            <Text style={{ color: '#fff', fontWeight: '800', textAlign: 'center' }}>🔄 सर्व लीड्सची संपूर्ण कॉल हिस्टरी सिंक करा</Text>
          </TouchableOpacity>
          <View style={s.recBox}>
            <MaterialCommunityIcons name="microphone" size={22} color="#6A1B9A" />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={{ fontWeight: '800', color: '#4A148C' }}>कॉल रेकॉर्डिंग्स</Text>
              <Text style={{ color: '#616161', fontSize: 12, marginTop: 2 }}>
                {recDir ? `फोल्डर जोडला आहे · ${recCount} फाईल्स सापडल्या${recCount === 0 ? ' (चुकीचा फोल्डर? Recordings → Call निवडा)' : ''}${recSample ? '\nउदा: ' + recSample : ''}` : 'डायलरच्या रेकॉर्डिंग फोल्डरला (Samsung: Recordings → Call) परवानगी द्या. मग प्रत्येक कॉलखाली ऐकण्याचे बटण येईल.'}
              </Text>
            </View>
            <TouchableOpacity style={s.recBtn} onPress={async () => { if (recDir) await clearRecFolder(); const ok = await pickRecFolder(); if (ok || recDir) load(days, false); }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{recDir ? 'बदला' : 'फोल्डर निवडा'}</Text>
            </TouchableOpacity>
          </View>
          <View style={s.row}>
            <Tile k="talk" label="एकूण बोलण्याची वेळ" value={fmtDur(talk)} color="#6A1B9A" icon="timer-outline" />
            <Tile k="talk" label="सरासरी कॉल" value={fmtDur(avg)} color="#00796B" icon="chart-line" />
          </View>
          <TouchableOpacity style={s.dd} onPress={() => setMenuOpen(!menuOpen)}>
            <MaterialCommunityIcons name="filter-variant" size={20} color={C.navy} />
            <Text style={{ flex: 1, marginLeft: 8, fontWeight: '800', color: C.navy }}>{LABELS[sel]} ({leadLists[sel] ? leadLists[sel].length : shown.length})</Text>
            <MaterialCommunityIcons name={menuOpen ? 'chevron-up' : 'chevron-down'} size={22} color={C.navy} />
          </TouchableOpacity>
          {menuOpen && (
            <View style={s.ddList}>
              {Object.keys(LABELS).map(k => (
                <TouchableOpacity key={k} style={[s.ddItem, sel === k && { backgroundColor: '#E8EAF6' }]} onPress={() => { setSel(k); setMenuOpen(false); }}>
                  <Text style={{ color: '#212121', fontWeight: sel === k ? '800' : '500' }}>{LABELS[k]}</Text>
                  <Text style={{ color: C.navy, fontWeight: '800' }}>{leadLists[k] ? leadLists[k].length : COUNTS[k]}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          {best && (
            <View style={s.best}>
              <MaterialCommunityIcons name="lightbulb-on-outline" size={22} color="#F9A825" />
              <Text style={{ flex: 1, marginLeft: 10, color: '#424242' }}>
                फोन लागण्याची सर्वात चांगली वेळ: <Text style={{ fontWeight: '800' }}>{hh((best as any).h)}</Text> ({Math.round((best as any).rate * 100)}% कॉल्स लागले)
              </Text>
            </View>
          )}
          {leadLists[sel] ? (
            leadLists[sel].length === 0 ? <Text style={{ color: '#757575', marginTop: 8 }}>या कालावधीत असे लीड्स नाहीत 👍</Text> :
            leadLists[sel].slice(0, 200).map(id => (
              <TouchableOpacity key={id} onPress={() => router.push({ pathname: '/lead-detail', params: { id } } as any)} style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#FFF8E1', borderRadius: 10, padding: 10, marginTop: 6 }}>
                <Text style={{ fontWeight: '700', color: '#3E2723', flex: 1 }} numberOfLines={1}>{names[id] || 'Lead'}</Text>
                <Text style={{ color: '#E65100', fontSize: 12 }}>{contactedMap[id]} {sel === 'unreached' ? 'प्रयत्न' : 'कॉल'} · {sel === 'nonote' ? 'नोट लिहा' : sel === 'unreached' ? 'पुन्हा प्रयत्न' : 'फॉलोअप ठरवा'} ›</Text>
              </TouchableOpacity>
            ))
          ) : null}
          {leadLists[sel] ? null : shown.length === 0 ? <Text style={{ color: '#757575', marginTop: 6 }}>या कालावधीत कॉल्स नाहीत. ॲपमधून Call बटण दाबून कॉल करा.</Text> :
            shown.slice(0, 300).map(r => (
              <TouchableOpacity key={r.id} activeOpacity={0.85} style={s.item} onPress={() => router.push({ pathname: '/lead-detail', params: { id: r.lead_id } } as any)}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <MaterialCommunityIcons name={isOut(r.type) ? 'phone-outgoing' : r.type === 'MISSED' ? 'phone-missed' : 'phone-incoming'} size={20} color={r.duration > 0 ? '#2E7D32' : '#C62828'} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={{ fontWeight: '700', color: C.navy }} numberOfLines={1}>{names[r.lead_id] || r.number}</Text>
                    <Text style={{ color: '#757575', fontSize: 12 }}>
                      {new Date(r.ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: '700', color: r.duration > 0 ? '#2E7D32' : '#C62828' }}>{r.duration > 0 ? fmtDur(r.duration) : 'नाही उचलला'}</Text>
                  <MaterialCommunityIcons name="chevron-right" size={20} color="#9E9E9E" />
                </View>
                <RecordingButton call={{ ts: r.ts, number: r.number, duration: r.duration }} />
              </TouchableOpacity>
            ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  dd: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 14, marginTop: 14, borderWidth: 1.5, borderColor: '#C5CAE9' },
  ddList: { backgroundColor: '#fff', borderRadius: 12, marginTop: 4, borderWidth: 1, borderColor: '#E0E0E0', overflow: 'hidden' },
  ddItem: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#F0F0F0' },
  c: { flex: 1, backgroundColor: '#F5F6FA' },
  header: { backgroundColor: C.navy, padding: 16, flexDirection: 'row', alignItems: 'center' },
  title: { color: '#fff', fontSize: 20, fontWeight: '800' },
  tabs: { flexDirection: 'row', gap: 8, padding: 12, backgroundColor: '#fff' },
  tab: { flex: 1, paddingVertical: 9, borderRadius: 20, alignItems: 'center', backgroundColor: '#F1F3F8', borderWidth: 1, borderColor: '#D6DAE3' },
  tabOn: { backgroundColor: C.navy, borderColor: C.navy },
  tabTxt: { fontWeight: '700', color: '#424242', fontSize: 13 },
  sec: { fontSize: 12, fontWeight: '800', color: C.navy, marginTop: 16, marginBottom: 8, textTransform: 'uppercase' },
  row: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  tile: { flex: 1, backgroundColor: '#fff', borderRadius: 14, padding: 12, alignItems: 'center', borderTopWidth: 3, elevation: 1 },
  tv: { fontSize: 20, fontWeight: '800', marginTop: 4 },
  tl: { fontSize: 11, color: '#757575', marginTop: 2, textAlign: 'center' },
  warn: { backgroundColor: '#FFF3E0', borderRadius: 14, padding: 14, marginBottom: 6 },
  permBtn: { backgroundColor: '#E65100', borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 10 },
  best: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFDE7', borderRadius: 14, padding: 12, marginTop: 4 },
  item: { backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 6 },
  recBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3E5F5', borderRadius: 14, padding: 12 },
  recBtn: { backgroundColor: '#6A1B9A', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
});
