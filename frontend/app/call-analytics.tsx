import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initializeDatabase, getCallLogsSince, getAllLeadsLocal } from '../utils/database';
import { syncCallLogs, hasCallPermission, requestCallPermission, fmtDur } from '../utils/callTracker';
import { fmt12 } from '../utils/time12';
import { C } from './theme';

const RANGES = [{ k: 1, label: 'आज' }, { k: 7, label: '7 दिवस' }, { k: 30, label: '30 दिवस' }];
const isOut = (t: string) => t === 'OUTGOING' || t === 'WIFI_OUTGOING';
const isIn = (t: string) => t === 'INCOMING' || t === 'WIFI_INCOMING' || t === 'ANSWERED_EXTERNALLY';

export default function CallAnalytics() {
  const [days, setDays] = useState(7);
  const [perm, setPerm] = useState(true);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});

  const load = async (d = days, doSync = true) => {
    await initializeDatabase();
    const ok = await hasCallPermission();
    setPerm(ok);
    if (ok && doSync) await syncCallLogs();
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const since = d === 1 ? start.getTime() : Date.now() - d * 86400000;
    setRows(getCallLogsSince(since));
    const email = (await AsyncStorage.getItem('user_email')) ?? '';
    const m: Record<string, string> = {};
    getAllLeadsLocal(email).forEach((l: any) => { m[l.id] = l.name; });
    setNames(m);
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

  const Tile = ({ label, value, color, icon }: any) => (
    <View style={[s.tile, { borderTopColor: color }]}>
      <MaterialCommunityIcons name={icon} size={20} color={color} />
      <Text style={[s.tv, { color }]}>{value}</Text>
      <Text style={s.tl}>{label}</Text>
    </View>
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
          <Text style={s.sec}>केलेले कॉल्स (Outgoing)</Text>
          <View style={s.row}>
            <Tile label="एकूण" value={out.length} color="#1565C0" icon="phone-outgoing" />
            <Tile label="संपर्क झाला" value={outConn.length} color="#2E7D32" icon="phone-check" />
            <Tile label="उचलला नाही" value={out.length - outConn.length} color="#C62828" icon="phone-missed" />
          </View>
          <Text style={s.sec}>आलेले कॉल्स (Incoming)</Text>
          <View style={s.row}>
            <Tile label="उचललेले" value={inn.length} color="#2E7D32" icon="phone-incoming" />
            <Tile label="Missed" value={missed.length} color="#E65100" icon="phone-missed" />
            <Tile label="Rejected" value={rejected.length} color="#757575" icon="phone-cancel" />
          </View>
          <View style={s.row}>
            <Tile label="एकूण बोलण्याची वेळ" value={fmtDur(talk)} color="#6A1B9A" icon="timer-outline" />
            <Tile label="सरासरी कॉल" value={fmtDur(avg)} color="#00796B" icon="chart-line" />
          </View>
          {best && (
            <View style={s.best}>
              <MaterialCommunityIcons name="lightbulb-on-outline" size={22} color="#F9A825" />
              <Text style={{ flex: 1, marginLeft: 10, color: '#424242' }}>
                फोन लागण्याची सर्वात चांगली वेळ: <Text style={{ fontWeight: '800' }}>{hh((best as any).h)}</Text> ({Math.round((best as any).rate * 100)}% कॉल्स लागले)
              </Text>
            </View>
          )}
          <Text style={s.sec}>अलीकडील कॉल्स</Text>
          {rows.length === 0 ? <Text style={{ color: '#757575', marginTop: 6 }}>या कालावधीत लीड्सशी कॉल नाहीत. ॲपमधून Call बटण दाबून कॉल करा.</Text> :
            rows.slice(0, 15).map(r => (
              <View key={r.id} style={s.item}>
                <MaterialCommunityIcons name={isOut(r.type) ? 'phone-outgoing' : r.type === 'MISSED' ? 'phone-missed' : 'phone-incoming'} size={20} color={r.duration > 0 ? '#2E7D32' : '#C62828'} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={{ fontWeight: '700', color: C.navy }} numberOfLines={1}>{names[r.lead_id] || r.number}</Text>
                  <Text style={{ color: '#757575', fontSize: 12 }}>
                    {new Date(r.ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}
                  </Text>
                </View>
                <Text style={{ fontWeight: '700', color: r.duration > 0 ? '#2E7D32' : '#C62828' }}>{r.duration > 0 ? fmtDur(r.duration) : 'नाही उचलला'}</Text>
              </View>
            ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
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
  item: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 6 },
});
