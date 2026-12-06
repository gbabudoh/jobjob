import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients, radius, shadowLg, spacing } from '../theme';

/**
 * Full-screen gradient backdrop. `hero` is the richer wash for the auth and
 * boot screens; `page` sits quietly behind lists and forms.
 */
export function ScreenBackground({ variant = 'page', style, children }) {
  return (
    <LinearGradient
      colors={gradients[variant] || gradients.page}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={[styles.fill, style]}
    >
      {children}
    </LinearGradient>
  );
}

/**
 * The JOBJOB wordmark on its dark plate. The plate is what keeps the brand
 * legible now that the app itself is light.
 */
export function LogoPlate({ size = 'md', style }) {
  const s = SIZES[size] || SIZES.md;

  return (
    <LinearGradient
      colors={gradients.plate}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.plate,
        { paddingVertical: s.padV, paddingHorizontal: s.padH, borderRadius: s.radius },
        size !== 'sm' && shadowLg,
        style,
      ]}
    >
      <Text style={[styles.word, { fontSize: s.font, letterSpacing: s.tracking }]}>
        JOB<Text style={styles.wordAccent}>JOB</Text>
      </Text>
    </LinearGradient>
  );
}

const SIZES = {
  sm: { font: 15, padV: 6, padH: 10, radius: radius.sm, tracking: 0.3 },
  md: { font: 24, padV: 11, padH: 18, radius: radius.md, tracking: 0.6 },
  lg: { font: 34, padV: 15, padH: 24, radius: radius.lg, tracking: 0.8 },
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  plate: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  word: { color: '#FFFFFF', fontWeight: '900' },
  wordAccent: { color: colors.goldOnDark },
});

export default { ScreenBackground, LogoPlate };
