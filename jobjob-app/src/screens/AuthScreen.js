import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import api, { apiError } from '../api/client';
import { saveSession } from '../utils/session';
import { Field, Button, Banner } from '../components/UI';
import SocialSignIn from '../components/SocialSignIn';
import { ScreenBackground, LogoPlate } from '../components/Brand';
import { colors, radius, shadow, shadowLg, spacing } from '../theme';

export default function AuthScreen({ onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [role, setRole] = useState('candidate');
  const [form, setForm] = useState({
    email: '',
    password: '',
    full_name: '',
    company_name: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const isRegister = mode === 'register';

  async function submit() {
    setError('');

    if (!form.email.trim() || !form.password) {
      return setError('Enter your email and password.');
    }
    if (isRegister) {
      if (form.password.length < 8) return setError('Password must be at least 8 characters.');
      if (!form.full_name.trim()) return setError('Enter your full name.');
      if (role === 'employer' && !form.company_name.trim()) {
        return setError('Enter your company name.');
      }
    }

    setBusy(true);
    try {
      const payload = isRegister
        ? {
            email: form.email.trim(),
            password: form.password,
            role,
            full_name: form.full_name.trim(),
            company_name: role === 'employer' ? form.company_name.trim() : undefined,
          }
        : { email: form.email.trim(), password: form.password };

      const { data } = await api.post(isRegister ? '/auth/register' : '/auth/login', payload);
      await saveSession(data.token, data.user);
      onAuthSuccess(data.user);
    } catch (err) {
      setError(apiError(err, isRegister ? 'Could not create your account.' : 'Could not sign in.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenBackground variant="hero">
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <LogoPlate size="lg" />
            <Text style={styles.tagline}>
              Free job listings. Free applications. No fees, ever.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.tabs}>
              {['login', 'register'].map((m) => (
                <Pressable
                  key={m}
                  onPress={() => {
                    setMode(m);
                    setError('');
                  }}
                  style={[styles.tab, mode === m && styles.tabOn]}
                >
                  <Text style={[styles.tabText, mode === m && styles.tabTextOn]}>
                    {m === 'login' ? 'Sign in' : 'Create account'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {isRegister && (
              <View style={styles.roleRow}>
                {[
                  { key: 'candidate', label: "I'm looking for work" },
                  { key: 'employer', label: "I'm hiring" },
                ].map((r) => (
                  <Pressable
                    key={r.key}
                    onPress={() => setRole(r.key)}
                    style={[styles.role, role === r.key && styles.roleOn]}
                  >
                    <Text style={[styles.roleText, role === r.key && styles.roleTextOn]}>
                      {r.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            )}

            <Banner text={error} tone="error" />

            <View style={{ marginTop: spacing.md }}>
              {isRegister && (
                <Field
                  label="Full name"
                  value={form.full_name}
                  onChangeText={set('full_name')}
                  placeholder="Jane Doe"
                  autoCapitalize="words"
                />
              )}
              {isRegister && role === 'employer' && (
                <Field
                  label="Company name"
                  value={form.company_name}
                  onChangeText={set('company_name')}
                  placeholder="Acme Ltd"
                  autoCapitalize="words"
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
              />
              <Field
                label="Password"
                value={form.password}
                onChangeText={set('password')}
                placeholder={isRegister ? 'At least 8 characters' : 'Your password'}
                secureTextEntry
                autoCapitalize="none"
              />

              <Button
                title={isRegister ? 'Create free account' : 'Sign in'}
                onPress={submit}
                loading={busy}
              />

              {(!isRegister || role === 'candidate') && (
                <SocialSignIn
                  onSuccess={onAuthSuccess}
                  onError={setError}
                  disabled={busy}
                />
              )}
            </View>
          </View>

          <Text style={styles.legal}>
            JOBJOB is free for candidates and employers. Sponsored banners keep it that way.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: spacing.lg,
    flexGrow: 1,
    justifyContent: 'center',
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  header: { alignItems: 'center', marginBottom: spacing.xl },
  tagline: {
    color: colors.muted,
    fontSize: 13.5,
    marginTop: spacing.md,
    textAlign: 'center',
    maxWidth: 270,
    lineHeight: 19,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadowLg,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.raised,
    borderRadius: radius.sm,
    padding: 3,
    gap: 3,
  },
  tab: { flex: 1, paddingVertical: 9, borderRadius: radius.sm - 2, alignItems: 'center' },
  tabOn: { backgroundColor: colors.surface, ...shadow },
  tabText: { fontSize: 13, fontWeight: '700', color: colors.muted },
  tabTextOn: { color: colors.textStrong },
  roleRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  role: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  roleOn: { borderColor: colors.accent, backgroundColor: '#EFF6FF' },
  roleText: { fontSize: 12.5, fontWeight: '600', color: colors.muted, textAlign: 'center' },
  roleTextOn: { color: colors.accent },
  legal: {
    color: colors.muted,
    fontSize: 11.5,
    textAlign: 'center',
    marginTop: spacing.lg,
    lineHeight: 17,
  },
});
