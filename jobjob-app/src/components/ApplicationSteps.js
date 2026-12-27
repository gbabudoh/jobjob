import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import api, { apiError } from '../api/client';
import InterviewCard from './InterviewCard';
import InterviewSheet from './InterviewSheet';
import Journey from './Journey';
import { Banner, Button, Section } from './UI';
import { confirm, notify } from '../utils/dialog';
import { formatDate } from '../utils/format';
import { colors, spacing } from '../theme';

/** The employer's view of an application's progress, with the steps they can take next. */
export default function ApplicationSteps({ candidate: c, onChanged }) {
  const [busy, setBusy] = useState(null);
  const [inviting, setInviting] = useState(false);

  async function move(status, question) {
    if (question && !(await confirm(question))) return;
    setBusy(status);
    try {
      await api.patch(`/employer/applications/${c.applicationId}/status`, { status });
    } catch (err) {
      await notify('Could not update the application', apiError(err), { tone: 'danger' });
    }
    await onChanged();
    setBusy(null);
  }

  const button = (title, status, variant, question, icon) => (
    <Button
      title={title}
      icon={icon}
      variant={variant}
      loading={busy === status}
      disabled={busy !== null}
      onPress={() => move(status, question)}
      style={styles.btn}
    />
  );
  const shortlist = (title) => button(title, 'shortlisted', 'dark', null, 'star-outline');
  const invite = (variant) => (
    <Button
      title="Invite to interview"
      icon="calendar-outline"
      variant={variant}
      disabled={busy !== null}
      onPress={() => setInviting(true)}
      style={styles.btn}
    />
  );
  const hire = (variant) =>
    button('Hire', 'hired', variant, {
      title: `Hire ${c.name}?`,
      message: 'They are congratulated straight away, and this cannot be undone. Your role stays live until you close it.',
      confirmLabel: 'Hire',
    });
  const reject = button('Not selected', 'rejected', 'ghost', {
    title: `Tell ${c.name} they are not selected?`,
    message: 'They get a polite message in their Inbox, and any interview is cancelled. You can still reconsider them later.',
    confirmLabel: 'Not selected',
    destructive: true,
  });

  return (
    <Section title="Application status">
      <Journey status={c.status} reached={c.reached} />
      <Text style={styles.body}>
        {c.jobTitle}, applied {formatDate(c.appliedAt)}
      </Text>

      {c.status === 'interview' && !!c.interview && (
        <InterviewCard interview={c.interview} applicationId={c.applicationId} live onChanged={onChanged} />
      )}

      {['pending', 'reviewed'].includes(c.status) && (
        <View style={styles.actions}>
          {shortlist('Shortlist')}
          {invite('ghost')}
          {reject}
        </View>
      )}
      {c.status === 'shortlisted' && (
        <View style={styles.actions}>
          {invite('dark')}
          <View style={styles.row}>
            {hire('ghost')}
            {reject}
          </View>
        </View>
      )}
      {c.status === 'interview' && (
        <View style={styles.row}>
          {hire('dark')}
          {reject}
        </View>
      )}
      {c.status === 'rejected' && shortlist('Reconsider and shortlist')}

      {c.status === 'hired' ? (
        <Banner tone="success" text={`You hired ${c.name}. Message them to agree the next steps.`} />
      ) : (
        <Text style={styles.note}>{c.name} is told about each step in their Inbox.</Text>
      )}

      {inviting && (
        <InterviewSheet applicationId={c.applicationId} onClose={() => setInviting(false)} onSent={onChanged} />
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 15, color: colors.text, lineHeight: 23 },
  note: { fontSize: 13, color: colors.muted },
  actions: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  btn: { flexGrow: 1, minHeight: 46 },
});
