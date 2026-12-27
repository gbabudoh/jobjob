import React, { useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import { apiError } from '../api/client';
import { usePush } from '../session/PushContext';
import { notify } from '../utils/dialog';
import { colors } from '../theme';
import { Button, Section } from './UI';

const TEXT = {
  off: 'Off. You only see new messages and updates when you open JOBJOB.',
  on: 'On. This phone tells you about new messages and updates.',
  blocked: "Notifications for JOBJOB are switched off in your phone's settings.",
};

/** Turns notifications on or off for this phone. Shows nothing in a browser. */
export default function NotificationSettings() {
  const { state, turnOn, turnOff, openSettings } = usePush();
  const [busy, setBusy] = useState(false);
  if (state === 'unavailable') return null;

  async function change() {
    if (state === 'blocked') return openSettings();
    setBusy(true);
    try {
      await (state === 'on' ? turnOff() : turnOn());
    } catch (err) {
      await notify('Could not change notifications', apiError(err), { tone: 'danger' });
    }
    return setBusy(false);
  }

  return (
    <Section title="Notifications">
      <Text style={styles.body}>{TEXT[state]}</Text>
      <Button
        title={{ off: 'Turn on', on: 'Turn off', blocked: 'Open settings' }[state]}
        icon={state === 'on' ? 'notifications-off-outline' : 'notifications-outline'}
        variant="ghost"
        loading={busy}
        onPress={change}
      />
    </Section>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 14.5, color: colors.dim, lineHeight: 22 },
});
