import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  BackHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import api, { apiError } from '../../api/client';
import { saveSession } from '../../session/storage';
import { useSession } from '../../session/SessionContext';
import { Field, Button, Banner, IconButton } from '../../components/UI';
import ForgotPassword from './ForgotPassword';
import SocialSignIn from '../../components/SocialSignIn';
import { ScreenBackground, Wordmark } from '../../components/Brand';
import { colors, radius, spacing, TOUCH } from '../../theme';

const ROLES = [
  { key: 'candidate', label: 'Find work', icon: 'search' },
  { key: 'employer', label: 'Hire people', icon: 'business' },
];

export default function AuthScreen() {
  const { signIn } = useSession();
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [notice, setNotice] = useState('');
  const [role, setRole] = useState('candidate');
  const [form, setForm] = useState({ email: '', password: '', full_name: '', company_name: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const isRegister = mode === 'register';
  const show = (next) => {
    setMode(next);
    setError('');
    setNotice('');
  };

  // Android back steps back to sign-in before it leaves the app.
  useEffect(() => {
    if (mode === 'login' || Platform.OS === 'web') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      show('login');
      return true;
    });
    return () => sub.remove();
  }, [mode]);

  async function submit() {
    setError('');

    if (!form.email.trim() || !form.password) return setError('Enter your email and password.');
    if (isRegister) {
      if (form.password.length < 8) return setError('Password must be at least 8 characters.');
      if (!form.full_name.trim()) return setError('Enter your full name.');
      if (role === 'employer' && !form.company_name.trim()) return setError('Enter your company name.');
    }

    setBusy(true);
    try {
      const credentials = { email: form.email.trim(), password: form.password };
      const payload = isRegister
        ? {
            ...credentials,
            role,
            full_name: form.full_name.trim(),
            company_name: role === 'employer' ? form.company_name.trim() : undefined,
          }
        : credentials;

      const { data } = await api.post(isRegister ? '/auth/register' : '/auth/login', payload);
      await saveSession(data.token, data.user);
      signIn(data.user);
    } catch (err) {
      setError(apiError(err, isRegister ? 'Could not create your account.' : 'Could not sign in.'));
      setBusy(false);
    }
  }

  return (
    <ScreenBackground variant="brand">
      <SafeAreaView style={styles.fill} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
            {mode !== 'login' ? (
              <View style={styles.topBar}>
                <IconButton
                  icon="arrow-back"
                  label="Back to sign in"
                  color={colors.onNavy}
                  onPress={() => show('login')}
                  style={{ marginLeft: -10 }}
                />
                <Text style={styles.heading}>{isRegister ? 'Create your account' : 'Reset your password'}</Text>
              </View>
            ) : (
              <View style={styles.hero}>
                <Wordmark size={48} />
                <Text style={styles.tagline}>One CV for every job. Applying is always free.</Text>
              </View>
            )}

            <View style={styles.card}>
              {mode === 'forgot' ? (
                <ForgotPassword
                  email={form.email}
                  onChangeEmail={set('email')}
                  onDone={() => {
                    show('login');
                    set('password')('');
                    setNotice('Password changed. Sign in with your new one.');
                  }}
                />
              ) : (
                <>
                  {isRegister && (
                    <View>
                      <Text style={styles.question}>What brings you here?</Text>
                      <View style={styles.roleRow}>
                        {ROLES.map((r) => {
                          const on = role === r.key;
                          return (
                            <Pressable
                              key={r.key}
                              onPress={() => setRole(r.key)}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: on }}
                              style={[styles.role, on && styles.roleOn]}
                            >
                              <Ionicons name={r.icon} size={20} color={on ? colors.accent : colors.muted} />
                              <Text style={[styles.roleText, on && { color: colors.accent }]}>{r.label}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {isRegister && (
                    <Field
                      label="Full name"
                      value={form.full_name}
                      onChangeText={set('full_name')}
                      placeholder="Jane Doe"
                      autoCapitalize="words"
                      autoComplete="name"
                    />
                  )}
                  {isRegister && role === 'employer' && (
                    <Field
                      label="Company name"
                      value={form.company_name}
                      onChangeText={set('company_name')}
                      placeholder="Acme Ltd"
                      autoCapitalize="words"
                      hint="Your first 2 listings are free, then £4.99 each."
                    />
                  )}
                  <Field
                    label="Email"
                    value={form.email}
                    onChangeText={set('email')}
                    placeholder="you@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                  />
                  <Field
                    label="Password"
                    value={form.password}
                    onChangeText={set('password')}
                    placeholder={isRegister ? 'At least 8 characters' : 'Your password'}
                    secureTextEntry
                    autoCapitalize="none"
                    autoComplete={isRegister ? 'new-password' : 'current-password'}
                    onSubmitEditing={submit}
                  />

                  <Banner text={notice} tone="success" />
                  <Banner text={error} tone="danger" />
                  <Button title={isRegister ? 'Create account' : 'Sign in'} onPress={submit} loading={busy} />
                  {!isRegister && (
                    <Pressable onPress={() => show('forgot')} accessibilityRole="button" style={styles.forgot}>
                      <Text style={styles.forgotText}>Forgot password?</Text>
                    </Pressable>
                  )}

                  {(!isRegister || role === 'candidate') && (
                    <SocialSignIn onSuccess={signIn} onError={setError} disabled={busy} />
                  )}
                </>
              )}
            </View>

            <Pressable onPress={() => show(mode === 'login' ? 'register' : 'login')} accessibilityRole="button" style={styles.switch}>
              <Text style={styles.switchText}>
                {{ login: 'New to JOBJOB? ', register: 'Already have an account? ', forgot: 'Remembered it? ' }[mode]}
                <Text style={styles.switchLink}>{mode === 'login' ? 'Create an account' : 'Sign in'}</Text>
              </Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: {
    padding: spacing.lg,
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  hero: { marginBottom: spacing.lg, gap: 6 },
  tagline: { color: colors.onNavyMuted, fontSize: 16, lineHeight: 23 },
  topBar: { marginBottom: spacing.md, gap: 4 },
  heading: { color: colors.onNavy, fontSize: 26, fontWeight: '800' },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
  question: { fontSize: 13.5, fontWeight: '600', color: colors.dim, marginBottom: 6 },
  roleRow: { flexDirection: 'row', gap: spacing.sm },
  role: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 12,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  roleOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  roleText: { fontSize: 14.5, fontWeight: '700', color: colors.dim },
  forgot: { minHeight: TOUCH, marginVertical: -8, alignItems: 'center', justifyContent: 'center' },
  forgotText: { color: colors.accent, fontSize: 15, fontWeight: '700' },
  switch: { minHeight: TOUCH, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  switchText: { color: colors.onNavyMuted, fontSize: 15 },
  switchLink: { color: colors.brand, fontWeight: '700' },
});
