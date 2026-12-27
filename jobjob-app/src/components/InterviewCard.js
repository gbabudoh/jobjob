import React, { useState } from 'react';
import { View, Text, StyleSheet, Linking } from 'react-native';
import api, { apiError } from '../api/client';
import InterviewSheet from './InterviewSheet';
import Sheet from './Sheet';
import { Banner, Button, Field, Meta, Pill } from './UI';
import { useSession } from '../session/SessionContext';
import { formatDay, formatTime } from '../utils/format';
import { confirm, notify } from '../utils/dialog';
import { colors, radius, spacing } from '../theme';

const STATE = {
  invited: { employer: 'Waiting for a reply', candidate: 'Please reply', tone: 'warn' },
  accepted: { employer: 'Accepted', candidate: 'You accepted', tone: 'success' },
  new_time: { employer: 'Wants another time', candidate: 'You asked for another time', tone: 'warn' },
  declined: { employer: 'Declined', candidate: 'You declined', tone: 'danger' },
  replaced: { employer: 'Time changed', candidate: 'Time changed', tone: 'neutral' },
  cancelled: { employer: 'Cancelled', candidate: 'Cancelled', tone: 'neutral' },
};
const MODE = {
  in_person: { label: 'In person', icon: 'location-outline' },
  phone: { label: 'Phone call', icon: 'call-outline' },
  video: { label: 'Video call', icon: 'videocam-outline' },
};

/**
 * An interview, with the replies or changes the signed-in side can make.
 * `live` is false once the application has moved on. `onChanged` reloads.
 */
export default function InterviewCard({ interview: v, applicationId, live, onChanged }) {
  const side = useSession().user?.role === 'employer' ? 'employer' : 'candidate';
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const at = new Date(v.starts_at);
  const passed = at.getTime() <= Date.now();
  const current = live && !['replaced', 'cancelled'].includes(v.state);
  const canReply = current && !passed && side === 'candidate' && v.state !== 'declined';
  const mode = MODE[v.mode];
  const phoneNote = {
    candidate: 'They will call the number on your CV',
    employer: v.state === 'accepted' ? 'You call them' : 'You call them. You get their number when they accept',
  };
  const where = v.mode === 'phone' ? phoneNote[side] : v.place;

  async function reply(answer, text) {
    setBusy(true);
    try {
      await api.post(`/interviews/${v.id}/reply`, { answer, note: text });
      setSheet(null);
      setNote('');
    } catch (err) {
      // The sheet covers the app's dialogs, so its errors show inside it.
      if (answer === 'new_time') setError(apiError(err));
      else await notify('Could not send your reply', apiError(err), { tone: 'danger' });
    }
    await onChanged();
    setBusy(false);
  }

  async function decline() {
    const sure = await confirm({
      title: 'Decline this interview?',
      message: 'The employer is told straight away. If only the time is a problem, ask for another one instead.',
      confirmLabel: 'Decline',
      destructive: true,
    });
    if (sure) await reply('declined');
  }

  return (
    <View style={[styles.card, !current && styles.old]}>
      <Pill label={STATE[v.state][side]} tone={STATE[v.state].tone} />
      <Text style={styles.when}>
        {formatDay(at)}, {formatTime(at)}
      </Text>
      <Meta icon={mode.icon} text={[mode.label, where].filter(Boolean).join(': ')} />
      {!!v.note && <Text style={styles.note}>{v.note}</Text>}
      {current && passed && <Text style={styles.small}>This time has passed.</Text>}

      {current && !passed && v.mode === 'video' && v.state === 'accepted' && /^https?:\/\//i.test(v.place) && (
        <Button title="Open video call" icon="videocam-outline" variant="ghost" onPress={() => Linking.openURL(v.place)} />
      )}

      {canReply && v.mode === 'phone' && v.state !== 'accepted' && (
        <Text style={styles.small}>If you accept, the employer can see your phone number.</Text>
      )}
      {canReply && (
        <View style={{ gap: 8 }}>
          {v.state !== 'accepted' && <Button title="Accept interview" onPress={() => reply('accepted')} loading={busy} />}
          <View style={styles.row}>
            <Button
              title="Another time"
              variant="ghost"
              disabled={busy}
              style={styles.half}
              onPress={() => {
                setError('');
                setSheet('time');
              }}
            />
            <Button title="Decline" variant="ghost" disabled={busy} style={styles.half} onPress={decline} />
          </View>
        </View>
      )}
      {current && side === 'employer' && (
        <Button
          title={v.state === 'invited' || v.state === 'accepted' ? 'Change the time' : 'Offer another time'}
          icon="calendar-outline"
          variant="ghost"
          onPress={() => setSheet('invite')}
        />
      )}

      {sheet === 'invite' && (
        <InterviewSheet applicationId={applicationId} previous={v} onClose={() => setSheet(null)} onSent={onChanged} />
      )}
      <Sheet
        visible={sheet === 'time'}
        title="Ask for another time"
        onClose={() => setSheet(null)}
        footer={
          <Button
            title="Send to the employer"
            style={{ flex: 1 }}
            loading={busy}
            disabled={!note.trim()}
            onPress={() => reply('new_time', note.trim())}
          />
        }
      >
        <Banner text={error} tone="danger" />
        <Field
          label="When are you free?"
          value={note}
          onChangeText={setNote}
          placeholder="For example: Thursday after 2, or any time on Friday"
          multiline
          maxLength={1000}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.raised,
  },
  old: { opacity: 0.65 },
  when: { fontSize: 18, fontWeight: '800', color: colors.textStrong },
  note: { fontSize: 14.5, lineHeight: 21, color: colors.text },
  small: { fontSize: 13, color: colors.muted },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1, minHeight: 44 },
});
