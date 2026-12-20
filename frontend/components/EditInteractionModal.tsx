import React, { useEffect, useState } from 'react';
import { Modal, View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { fmt12 } from '../utils/time12';
import TimePickerModal from './TimePickerModal';
import DatePickModal from './DatePickModal';

const TYPES = ['Call', 'Meeting', 'Online', 'Email', 'Message', 'Other'];
const fd = (d?: string) => (d ? String(d).slice(0, 10).split('-').reverse().join('-') : 'निवडा');

export default function EditInteractionModal({ interaction, onSave, onClose }: {
  interaction: any | null; onSave: (updated: any) => void; onClose: () => void;
}) {
  const [type, setType] = useState('Call');
  const [desc, setDesc] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [nDate, setNDate] = useState('');
  const [nTime, setNTime] = useState('10:00');
  const [nType, setNType] = useState('Call');
  const [nNote, setNNote] = useState('');
  const [picker, setPicker] = useState<null | 'date' | 'time' | 'ndate' | 'ntime'>(null);

  useEffect(() => {
    if (!interaction) return;
    setType(interaction.type || 'Call');
    setDesc(interaction.description || '');
    setDate(String(interaction.interaction_date || '').slice(0, 10));
    setTime(interaction.interaction_time || '');
    setNDate(String(interaction.next_appointment_date || '').slice(0, 10));
    setNTime(interaction.next_appointment_time || '10:00');
    setNType(interaction.next_appointment_type || 'Call');
    setNNote(interaction.next_appointment_note || '');
  }, [interaction]);

  if (!interaction) return null;
  const save = () => onSave({
    ...interaction, type, description: desc.trim(), interaction_date: date, interaction_time: time,
    next_appointment_date: nDate, next_appointment_time: nDate ? nTime : '', next_appointment_type: nDate ? nType : '', next_appointment_note: nDate ? nNote : '',
  });

  const Row = ({ label, value, onPress, icon }: any) => (
    <TouchableOpacity style={s.pick} onPress={onPress}>
      <MaterialCommunityIcons name={icon} size={18} color="#1A237E" />
      <Text style={s.pickTxt}>{label}: <Text style={{ fontWeight: '800' }}>{value}</Text></Text>
    </TouchableOpacity>
  );

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.head}>
            <Text style={s.title}>Interaction बदला</Text>
            <TouchableOpacity onPress={onClose}><MaterialCommunityIcons name="close" size={24} color="#757575" /></TouchableOpacity>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={s.label}>प्रकार</Text>
            <View style={s.wrap}>
              {TYPES.map(t => (
                <TouchableOpacity key={t} onPress={() => setType(t)} style={[s.chip, type === t && s.chipOn]}>
                  <Text style={[s.chipTxt, type === t && { color: '#fff' }]}>{t}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={s.label}>नोट</Text>
            <TextInput style={s.input} value={desc} onChangeText={setDesc} multiline placeholder="नोट" />
            <Text style={s.label}>तारीख आणि वेळ</Text>
            <View style={s.wrap}>
              <Row icon="calendar" label="तारीख" value={fd(date)} onPress={() => setPicker('date')} />
              <Row icon="clock-outline" label="वेळ" value={time ? fmt12(time) : 'निवडा'} onPress={() => setPicker('time')} />
            </View>
            <Text style={s.label}>पुढची अपॉइंटमेंट</Text>
            <View style={s.wrap}>
              <Row icon="calendar-clock" label="तारीख" value={fd(nDate)} onPress={() => setPicker('ndate')} />
              {nDate ? <Row icon="clock-outline" label="वेळ" value={fmt12(nTime)} onPress={() => setPicker('ntime')} /> : null}
              {nDate ? (
                <TouchableOpacity style={[s.pick, { backgroundColor: '#FFEBEE' }]} onPress={() => setNDate('')}>
                  <MaterialCommunityIcons name="close-circle-outline" size={18} color="#C62828" /><Text style={[s.pickTxt, { color: '#C62828' }]}>काढा</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {nDate ? (
              <>
                <View style={[s.wrap, { marginTop: 8 }]}>
                  {TYPES.map(t => (
                    <TouchableOpacity key={t} onPress={() => setNType(t)} style={[s.chip, nType === t && s.chipOn]}>
                      <Text style={[s.chipTxt, nType === t && { color: '#fff' }]}>{t}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput style={[s.input, { marginTop: 8, minHeight: 44 }]} value={nNote} onChangeText={setNNote} placeholder="अपॉइंटमेंट नोट" multiline />
              </>
            ) : null}
          </ScrollView>
          <TouchableOpacity style={s.save} onPress={save}><Text style={s.saveTxt}>सेव्ह करा</Text></TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
      <DatePickModal visible={picker === 'date' || picker === 'ndate'} value={picker === 'ndate' ? nDate : date}
        onClose={() => setPicker(null)} onSelect={d => { if (picker === 'ndate') setNDate(d); else setDate(d); setPicker(null); }} />
      <TimePickerModal visible={picker === 'time' || picker === 'ntime'} value={picker === 'ntime' ? nTime : time}
        onClose={() => setPicker(null)} onSelect={v => { if (picker === 'ntime') setNTime(v); else setTime(v); setPicker(null); }} />
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, maxHeight: '90%' },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '800', color: '#1A237E' },
  label: { fontSize: 12, fontWeight: '700', color: '#757575', marginTop: 12, marginBottom: 6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: '#F1F3F8', borderWidth: 1, borderColor: '#D6DAE3' },
  chipOn: { backgroundColor: '#1A237E', borderColor: '#1A237E' },
  chipTxt: { fontSize: 13, fontWeight: '600', color: '#424242' },
  input: { borderWidth: 1, borderColor: '#D6DAE3', borderRadius: 12, padding: 10, minHeight: 64, textAlignVertical: 'top', fontSize: 14, color: '#212121' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#EEF1FA', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  pickTxt: { color: '#1A237E', fontSize: 13 },
  save: { backgroundColor: '#1A237E', borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  saveTxt: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
