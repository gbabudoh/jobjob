import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '../theme';

/** The closed state of a location picker: looks like a field, opens a sheet. */
export function PlaceTrigger({ label, text, on, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${text}`}
      style={({ pressed }) => [styles.trigger, on && styles.triggerOn, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="location-outline" size={18} color={on ? colors.accent : colors.muted} />
      <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>
        {text}
      </Text>
      <Ionicons name="chevron-down" size={18} color={colors.muted} />
    </Pressable>
  );
}

/** One line in a location sheet. `more` shows an arrow: it opens another level. */
export function PlaceRow({ icon, title, sub, count, on, more, disabled, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(on), disabled: Boolean(disabled) }}
      style={({ pressed }) => [styles.row, (on || pressed) && styles.rowOn, disabled && { opacity: 0.5 }]}
    >
      {!!icon && <Ionicons name={icon} size={20} color={on ? colors.accent : colors.muted} />}
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, on && styles.textOn]}>{title}</Text>
        {!!sub && <Text style={styles.sub}>{sub}</Text>}
      </View>
      {count !== undefined && <Text style={styles.count}>{count}</Text>}
      {(on || more) && (
        <Ionicons name={on ? 'checkmark' : 'chevron-forward'} size={18} color={on ? colors.accent : colors.muted} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
  },
  triggerOn: { borderColor: colors.accent },
  text: { flex: 1, fontSize: 15.5, color: colors.text },
  textOn: { color: colors.accent, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  rowOn: { backgroundColor: colors.accentSoft },
  title: { fontSize: 15.5, color: colors.text },
  sub: { fontSize: 13, color: colors.muted, marginTop: 1 },
  count: { fontSize: 14, fontWeight: '600', color: colors.muted },
});
