import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../theme';

/** Full-screen backdrop: `page` behind content, `brand` for sign-in and boot. */
export function ScreenBackground({ variant = 'page', style, children }) {
  return (
    <View style={[styles.fill, variant === 'brand' && styles.brand, style]}>{children}</View>
  );
}

/** The JOBJOB wordmark. Only legible on navy, which is where it always sits. */
export function Wordmark({ size = 20 }) {
  return (
    <Text style={[styles.word, { fontSize: size }]} accessibilityRole="header" accessibilityLabel="JOBJOB">
      JOB<Text style={styles.wordAccent}>JOB</Text>
    </Text>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  brand: { backgroundColor: colors.navy },
  word: { color: colors.onNavy, fontWeight: '900', letterSpacing: 0.4 },
  wordAccent: { color: colors.brand },
});
