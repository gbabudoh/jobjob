import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import api, { apiError } from '../api/client';
import DateTimePicker from './DateTimePicker';
import Sheet from './Sheet';
import { Banner, Button, ChoiceChips, Field } from './UI';
import { colors } from '../theme';

const MODES = [
  { id: 'in_person', label: 'In person' },
  { id: 'phone', label: 'Phone' },
  { id: 'video', label: 'Video' },
];

/**
 * The employer's interview form. Mount it only while it is open, so it starts
 * fresh. `previous` is the interview being moved, if there is one.
 */
export default function InterviewSheet({ applicationId, previous, onClose, onSent }) {
  const [day, setDay] = useState(null);
  const [time, setTime] = useState(null);
  const [mode, setMode] = useState(previous?.mode || 'in_person');
  const [place, setPlace] = useState(previous?.place || '');
  const [note, setNote] = useState(previous?.note || '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Any change may have fixed the problem, so stop showing it.
  useEffect(() => setError(''), [day, time, mode, place, note]);

  function pickMode(next) {
    if (next === mode) return;
    setMode(next);
    setPlace(next === previous?.mode ? previous.place || '' : '');
  }

  async function send() {
    if (!day) return setError('Choose a day.');
    if (!time) return setError('Choose a start time.');
    setSending(true);
    setError('');
    try {
      await api.post(`/employer/applications/${applicationId}/interviews`, {
        starts_at: time.toISOString(),
        mode,
        place,
        note,
      });
    } catch (err) {
      setSending(false);
      return setError(apiError(err, 'Could not send the invite.'));
    }
    onClose();
    return onSent();
  }

  return (
    <Sheet
      visible
      title={previous ? 'Offer another time' : 'Invite to interview'}
      onClose={onClose}
      footer={
        <View style={{ flex: 1, gap: 8 }}>
          <Banner text={error} tone="danger" />
          <Button title={previous ? 'Send new time' : 'Send invite'} icon="paper-plane-outline" onPress={send} loading={sending} />
        </View>
      }
    >
      <DateTimePicker
        day={day}
        time={time}
        onChange={(nextDay, nextTime) => {
          setDay(nextDay);
          setTime(nextTime);
        }}
      />
      <View style={styles.group}>
        <Text style={styles.label}>How</Text>
        <ChoiceChips options={MODES} value={mode} onChange={pickMode} />
        {mode === 'phone' && <Text style={styles.hint}>You call them. You get their number when they accept.</Text>}
      </View>
      {mode === 'in_person' && (
        <Field label="Address" value={place} onChangeText={setPlace} placeholder="Where should they go?" maxLength={500} />
      )}
      {mode === 'video' && (
        <Field
          label="Video link"
          value={place}
          onChangeText={setPlace}
          placeholder="Paste your meeting link"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={480}
        />
      )}
      <Field
        label="Anything they should know? (optional)"
        value={note}
        onChangeText={setNote}
        placeholder="Who to ask for, what to bring"
        multiline
        maxLength={1000}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.dim },
  hint: { fontSize: 13, color: colors.muted },
});
