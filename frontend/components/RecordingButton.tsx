import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { findRecording, getRecFolder } from '../utils/recordings';

const mmss = (s: number) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Player({ uri }: { uri: string }) {
  const player = useAudioPlayer({ uri });
  const st = useAudioPlayerStatus(player);
  useEffect(() => { try { player.play(); } catch {} return () => { try { player.pause(); } catch {} }; }, []);
  const pct = st.duration ? Math.min(100, (st.currentTime / st.duration) * 100) : 0;
  return (
    <View style={s.player}>
      <TouchableOpacity onPress={() => { try { player.seekTo(Math.max(0, st.currentTime - 10)); } catch {} }}>
        <MaterialCommunityIcons name="rewind-10" size={24} color="#1A237E" />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => { try { if (st.playing) player.pause(); else { if (st.duration && st.currentTime >= st.duration - 0.2) player.seekTo(0); player.play(); } } catch {} }} style={s.pp}>
        <MaterialCommunityIcons name={st.playing ? 'pause' : 'play'} size={24} color="#fff" />
      </TouchableOpacity>
      <TouchableOpacity onPress={() => { try { player.seekTo(Math.min(st.duration || 0, st.currentTime + 10)); } catch {} }}>
        <MaterialCommunityIcons name="fast-forward-10" size={24} color="#1A237E" />
      </TouchableOpacity>
      <View style={s.barWrap}><View style={s.bar}><View style={[s.fill, { width: `${pct}%` }]} /></View></View>
      <Text style={s.time}>{mmss(st.currentTime)} / {mmss(st.duration)}</Text>
    </View>
  );
}

// Finds the call's recording in the chosen folder and lets you listen to it right there.
export default function RecordingButton({ call, wide = false }: { call: { ts: number; number?: string; duration?: number }; wide?: boolean }) {
  const [uri, setUri] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'none' | 'nofolder' | 'found'>('loading');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (call.duration === 0) { if (alive) setState('none'); return; }
      const dir = await getRecFolder();
      if (!dir) { if (alive) setState('nofolder'); return; }
      const f = await findRecording(call, wide);
      if (!alive) return;
      if (f) { setUri(f.uri); setState('found'); } else setState('none');
    })();
    return () => { alive = false; };
  }, [call.ts]);

  if (state === 'loading') return null;
  if (state === 'nofolder') return <Text style={s.hint}>🎙️ रेकॉर्डिंग ऐकण्यासाठी Calls Analytics मध्ये फोल्डर निवडा</Text>;
  if (state === 'none') return call.duration === 0 ? null : <Text style={s.hint}>रेकॉर्डिंग सापडली नाही</Text>;
  return (
    <View style={{ marginTop: 6 }}>
      {!open ? (
        <TouchableOpacity style={s.btn} onPress={() => setOpen(true)}>
          <MaterialCommunityIcons name="headphones" size={16} color="#fff" />
          <Text style={s.btnTxt}>रेकॉर्डिंग ऐका</Text>
        </TouchableOpacity>
      ) : (uri ? <Player uri={uri} /> : null)}
    </View>
  );
}

const s = StyleSheet.create({
  hint: { marginTop: 6, fontSize: 11, color: '#9E9E9E' },
  btn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: '#6A1B9A', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6, gap: 6 },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 12 },
  player: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#EEF1FA', borderRadius: 14, padding: 8, gap: 8 },
  pp: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1A237E', alignItems: 'center', justifyContent: 'center' },
  barWrap: { flex: 1 },
  bar: { height: 5, borderRadius: 3, backgroundColor: '#C5CAE9', overflow: 'hidden' },
  fill: { height: 5, backgroundColor: '#1A237E' },
  time: { fontSize: 11, color: '#424242', fontWeight: '600' },
});
