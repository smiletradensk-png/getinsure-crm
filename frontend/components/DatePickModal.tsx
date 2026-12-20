import React from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Pressable } from 'react-native';
import { Calendar } from 'react-native-calendars';

export default function DatePickModal({ visible, value, minDate, onSelect, onClose }: {
  visible: boolean; value?: string; minDate?: string; onSelect: (d: string) => void; onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <Calendar
            current={value || undefined}
            minDate={minDate}
            onDayPress={(d: any) => onSelect(d.dateString)}
            markedDates={value ? { [value]: { selected: true, selectedColor: '#1A237E' } } : {}}
            theme={{ todayTextColor: '#1A237E', arrowColor: '#1A237E' }}
          />
          <TouchableOpacity onPress={onClose} style={s.close}><Text style={s.closeTxt}>रद्द करा</Text></TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
const s = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 18 },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 10 },
  close: { alignSelf: 'flex-end', padding: 10 },
  closeTxt: { color: '#757575', fontWeight: '700' },
});
