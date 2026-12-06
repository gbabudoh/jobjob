import React from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import { useSocialProviders, useGoogleSignIn, useAppleSignIn } from '../api/socialAuth';
import { colors, radius, shadow, spacing } from '../theme';

/**
 * Google and Apple buttons, for candidates only.
 *
 * Each provider lives in its own component so its hook only ever mounts when
 * that provider is actually configured. expo-auth-session starts building an
 * auth URL as soon as its hook runs — which needs WebCrypto — so mounting it
 * for a provider nobody set up would throw for no reason.
 */
export default function SocialSignIn({ onSuccess, onError, disabled }) {
  const providers = useSocialProviders();

  const showGoogle = Boolean(providers.google);
  const showApple = Boolean(providers.apple) && Platform.OS === 'ios';

  if (!showGoogle && !showApple) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.rule}>
        <View style={styles.line} />
        <Text style={styles.ruleText}>OR</Text>
        <View style={styles.line} />
      </View>

      {showGoogle && <GoogleButton onSuccess={onSuccess} onError={onError} disabled={disabled} />}
      {showApple && <AppleButton onSuccess={onSuccess} onError={onError} disabled={disabled} />}

      <Text style={styles.note}>
        Social sign-in creates a candidate account. Employers sign in with an email and password.
      </Text>
    </View>
  );
}

function GoogleButton({ onSuccess, onError, disabled }) {
  const google = useGoogleSignIn({ onSuccess, onError });
  if (!google.available) return null;

  return (
    <SocialButton
      label="Continue with Google"
      mark={<GoogleMark />}
      onPress={google.signIn}
      loading={google.busy}
      disabled={disabled}
    />
  );
}

function AppleButton({ onSuccess, onError, disabled }) {
  const apple = useAppleSignIn({ onSuccess, onError });
  if (!apple.available) return null;

  return (
    <SocialButton
      label="Continue with Apple"
      mark={<Text style={styles.appleMark}>&#63743;</Text>}
      onPress={apple.signIn}
      loading={apple.busy}
      disabled={disabled}
      dark
    />
  );
}

function SocialButton({ label, mark, onPress, loading, disabled, dark }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.btn,
        dark && styles.btnDark,
        (disabled || loading) && styles.btnOff,
        pressed && { opacity: 0.85 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={dark ? '#FFFFFF' : colors.text} />
      ) : (
        <>
          <View style={styles.mark}>{mark}</View>
          <Text style={[styles.label, dark && styles.labelDark]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/** Google's four-colour G, drawn with plain views so no asset is needed. */
function GoogleMark() {
  return (
    <View style={styles.gWrap}>
      <View style={[styles.gQuarter, { backgroundColor: '#EA4335', top: 0, left: 0 }]} />
      <View style={[styles.gQuarter, { backgroundColor: '#FBBC05', top: 0, right: 0 }]} />
      <View style={[styles.gQuarter, { backgroundColor: '#34A853', bottom: 0, left: 0 }]} />
      <View style={[styles.gQuarter, { backgroundColor: '#4285F4', bottom: 0, right: 0 }]} />
      <View style={styles.gHole} />
      <Text style={styles.gLetter}>G</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.lg },
  rule: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.line },
  ruleText: {
    marginHorizontal: spacing.sm,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1,
    color: colors.muted,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: 48,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    ...shadow,
  },
  btnDark: { backgroundColor: '#000000', borderColor: '#000000' },
  btnOff: { opacity: 0.55 },
  mark: { width: 18, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  labelDark: { color: '#FFFFFF' },
  appleMark: { color: '#FFFFFF', fontSize: 17, lineHeight: 20 },
  note: {
    fontSize: 11,
    color: colors.muted,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 16,
  },
  gWrap: { width: 18, height: 18, borderRadius: 9, overflow: 'hidden' },
  gQuarter: { position: 'absolute', width: 9, height: 9 },
  gHole: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  gLetter: {
    position: 'absolute',
    width: 18,
    textAlign: 'center',
    top: 1,
    fontSize: 13,
    fontWeight: '800',
    color: '#4285F4',
  },
});
