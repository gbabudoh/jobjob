import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import api, { apiError } from '../api/client';
import Sheet from './Sheet';
import { Banner, Button, ChoiceChips, Field } from './UI';
import { colors } from '../theme';
import { formatDay, formatTime } from '../utils/format';

const DAYS_AHEAD = 42;
const MODES = [
  { id: 'in_person', label: 'In person' },
  { id: 'phone', label: 'Phone' },
  { id: 'video', label: 'Video' },
];

/** Half-hour slots from 7:00 to 20:30 on that day, leaving out any that have passed. */
function slotsOn(day) {
  const slots = [];
  for (let half = 14; half <= 41; half++) {
    const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(half / 2), (half % 2) * 30);
    if (at.getTime() > Date.now()) slots.push({ id: at.toISOString(), label: formatTime(at) });
  }
  return slots;
}

function nextDays() {
  const now = new Date();
  const days = [];
  for (let i = 0; i < DAYS_AHEAD; i++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const slots = slotsOn(day);
    if (slots.length) days.push({ id: day.toDateString(), label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : formatDay(day), slots });
  }
  return days;
}

/**
 * The employer's interview form. Mount it only while it is open, so it starts
 * fresh. `previous` is the interview being moved, if there is one.
 */
export default function InterviewSheet({ applicationId, previous, onClose, onSent }) {
  const days = useMemo(nextDays, []);
  const [dayId, setDayId] = useState(null);
  const [startsAt, setStartsAt] = useState(null);
  const [mode, setMode] = useState(previous?.mode || 'in_person');
  const [place, setPlace] = useState(previous?.place || '');
  const [note, setNote] = useState(previous?.note || '');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Any change may have fixed the problem, so stop showing it.
  useEffect(() => setError(''), [startsAt, mode, place, note]);

  const day = days.find((d) => d.id === dayId);

  function pickMode(next) {
    if (next === mode) return;
    setMode(next);
    setPlace(next === previous?.mode ? previous.place || '' : '');
  }

  async function send() {
    if (!startsAt) return setError('Choose a day and time.');
    setSending(true);
    setError('');
    try {
      await api.post(`/employer/applications/${applicationId}/interviews`, { starts_at: startsAt, mode, place, note });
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
      <View style={styles.group}>
        <Text style={styles.label}>Day</Text>
        <ChoiceChips
          scroll
          options={days}
          value={dayId}
          onChange={(id) => {
            setDayId(id);
            setStartsAt(null);
          }}
        />
      </View>
      {!!day && (
        <View style={styles.group}>
          <Text style={styles.label}>Start time</Text>
          <ChoiceChips options={day.slots} value={startsAt} onChange={setStartsAt} />
        </View>
      )}
      <View style={styles.group}>
        <Text style={styles.label}>How</Text>
        <ChoiceChips options={MODES} value={mode} onChange={pickMode} />
        {mode === 'phone' && <Text style={styles.hint}>You call them on the number in their CV.</Text>}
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
