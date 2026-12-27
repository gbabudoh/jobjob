import React, { useState } from 'react';
import { Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import Sheet from './Sheet';
import { Banner, Button, ChoiceChips, Field } from './UI';
import { colors, spacing, TOUCH } from '../theme';

const REASONS = [
  { id: 'scam', label: 'Scam or asking for money' },
  { id: 'abuse', label: 'Abuse or harassment' },
  { id: 'fake', label: 'Fake job or person' },
  { id: 'spam', label: 'Spam' },
  { id: 'other', label: 'Something else' },
];

const JOB_REASONS = [
  { id: 'scam', label: 'Scam or asking for money' },
  { id: 'fake', label: 'Fake or misleading' },
  { id: 'abuse', label: 'Offensive or discriminatory' },
  { id: 'spam', label: 'Spam' },
  { id: 'other', label: 'Something else' },
];

const TITLES = { menu: 'Options', report: 'Report', reported: 'Report sent', block: 'Block' };

function Option({ icon, title, onPress, danger, disabled }) {
  const color = danger ? colors.danger : colors.textStrong;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.option, (pressed || disabled) && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={22} color={color} />
      <Text style={[styles.optionText, { color }]}>{title}</Text>
    </Pressable>
  );
}

/**
 * Report or block the other person in a conversation (`thread`, from the API),
 * or report a listing (`job`). One sheet with steps, because iPhones do not
 * open a second sheet reliably while one is closing. Mount it only while open.
 */
export default function SafetySheet({ thread, job, onClose, onChanged }) {
  const { application_id: applicationId, with_name: name, with_id: personId, blocked } = thread || {};
  const [step, setStep] = useState(job ? 'report' : 'menu');
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function go(next) {
    setError('');
    setStep(next);
  }

  async function run(request, done) {
    setBusy(true);
    setError('');
    try {
      await request();
      await done();
    } catch (err) {
      setError(apiError(err));
    }
    setBusy(false);
  }

  const finish = async () => {
    await onChanged();
    onClose();
  };
  const block = () => run(() => api.post('/blocks', { application_id: applicationId }), finish);
  const unblock = () => run(() => api.delete(`/blocks/${personId}`), finish);

  function report() {
    if (!reason) return setError('Choose a reason.');
    if (reason === 'other' && !note.trim()) return setError('Tell us what happened.');
    return run(
      () => api.post('/reports', { ...(job ? { job_id: job.id } : { application_id: applicationId }), reason, note }),
      () => setStep('reported')
    );
  }

  const canBlock = !job && blocked !== 'mine';
  const footer = {
    report: <Button title="Send report" onPress={report} loading={busy} style={styles.fill} />,
    reported: (
      <>
        {canBlock && <Button title="Block them too" variant="ghost" onPress={() => go('block')} style={styles.fill} />}
        <Button title="Done" onPress={onClose} style={styles.fill} />
      </>
    ),
    block: (
      <>
        <Button title="Cancel" variant="ghost" onPress={onClose} disabled={busy} style={styles.fill} />
        <Button title="Block" variant="danger" onPress={block} loading={busy} style={styles.fill} />
      </>
    ),
  }[step];

  return (
    <Sheet
      visible
      title={TITLES[step]}
      onClose={onClose}
      onBack={!job && (step === 'report' || step === 'block') ? () => go('menu') : onClose}
      footer={footer}
    >
      {step === 'menu' && (
        <>
          <Option icon="flag-outline" title={`Report ${name}`} onPress={() => go('report')} disabled={busy} />
          {canBlock ? (
            <Option icon="ban-outline" title={`Block ${name}`} onPress={() => go('block')} danger />
          ) : (
            <Option icon="checkmark-circle-outline" title={`Unblock ${name}`} onPress={unblock} disabled={busy} />
          )}
        </>
      )}

      {step === 'report' && (
        <>
          <Text style={styles.heading}>What is wrong with {job ? 'this job' : name}?</Text>
          <ChoiceChips
            options={job ? JOB_REASONS : REASONS}
            value={reason}
            onChange={(id) => {
              setReason(id);
              setError('');
            }}
          />
          <Field
            label={reason === 'other' ? 'What happened?' : 'What happened? (optional)'}
            value={note}
            onChangeText={(text) => {
              setNote(text);
              setError('');
            }}
            multiline
            maxLength={1000}
          />
          <Text style={styles.body}>
            {job
              ? 'The JOBJOB team will check this job. We do not tell the employer that you reported it. '
              : `The JOBJOB team will see this and the recent messages in this conversation. We do not tell ${name} that you reported them. `}
            If you are in danger, call 999.
          </Text>
        </>
      )}

      {step === 'reported' && (
        <Text style={styles.body}>
          Thank you. The JOBJOB team will look into it.
          {job ? ' Never pay money or share bank details to get a job.' : ''}
          {canBlock ? ` If you do not want to hear from ${name} again, you can block them too.` : ''}
        </Text>
      )}

      {step === 'block' && (
        <>
          <Text style={styles.heading}>Block {name}?</Text>
          <Text style={styles.body}>
            Neither of you will be able to message the other, and invites between you stop. They may notice that messages
            are off, but we do not tell them why. You can unblock them at any time.
          </Text>
        </>
      )}

      <Banner text={error} tone="danger" />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: TOUCH + 8, paddingHorizontal: spacing.xs },
  optionText: { flex: 1, fontSize: 16, fontWeight: '600' },
  heading: { fontSize: 16, fontWeight: '700', color: colors.textStrong },
  body: { fontSize: 14.5, lineHeight: 22, color: colors.dim },
  fill: { flex: 1 },
});
