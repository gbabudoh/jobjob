import React, { useState } from 'react';
import { Text, StyleSheet } from 'react-native';
import api, { apiError } from '../../api/client';
import { Banner, Button, Field } from '../../components/UI';
import { colors } from '../../theme';

/**
 * Two steps: ask for a reset, then enter the code JOBJOB support sends to the
 * account's email address. `onDone` fires once the new password is saved.
 */
export default function ForgotPassword({ email, onChangeEmail, onDone }) {
  const [step, setStep] = useState('ask'); // 'ask' | 'code'
  const [asked, setAsked] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const goTo = (next) => {
    setStep(next);
    setError('');
  };

  async function run(task, fallback) {
    setError('');
    setBusy(true);
    try {
      await task();
    } catch (err) {
      setError(apiError(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function ask() {
    if (!email.trim()) return setError('Enter your email address.');
    return run(async () => {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setAsked(true);
      goTo('code');
    }, 'Could not send your request.');
  }

  function save() {
    if (!email.trim() || !code.trim()) return setError('Enter your email and the code you were sent.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    return run(async () => {
      await api.post('/auth/reset-password', { email: email.trim(), code: code.trim(), password });
      onDone();
    }, 'Could not change your password.');
  }

  const emailField = (
    <Field
      label="Email"
      value={email}
      onChangeText={onChangeEmail}
      placeholder="you@example.com"
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="email"
    />
  );

  if (step === 'ask') {
    return (
      <>
        <Text style={styles.body}>
          Enter the email you signed up with. Our support team will email you a code to set a new password.
        </Text>
        {emailField}
        <Banner text={error} tone="danger" />
        <Button title="Request a code" onPress={ask} loading={busy} />
        <Button title="I have a code" variant="ghost" onPress={() => goTo('code')} />
      </>
    );
  }

  return (
    <>
      {asked && (
        <Banner
          tone="success"
          text="Request received. If that email has an account, support will email you a code. A person sends it, so it may take a while. You can close the app and come back."
        />
      )}
      {emailField}
      <Field
        label="Code"
        value={code}
        onChangeText={setCode}
        placeholder="ABCD-2345"
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
      />
      <Field
        label="New password"
        value={password}
        onChangeText={setPassword}
        placeholder="At least 8 characters"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
      />
      <Banner text={error} tone="danger" />
      <Button title="Set new password" onPress={save} loading={busy} />
      {!asked && <Button title="Request a code" variant="ghost" onPress={() => goTo('ask')} />}
    </>
  );
}

const styles = StyleSheet.create({
  body: { fontSize: 15, lineHeight: 22, color: colors.dim },
});
