import React from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { colors, radius, shadow, spacing } from '../theme';
import { Ionicons } from '@expo/vector-icons';

export function Field({ label, hint, style, ...props }) {
  return (
    <View style={[{ marginBottom: spacing.md }, style]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        style={[styles.input, props.multiline && styles.inputMulti]}
        {...props}
      />
      {!!hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

export function Button({ title, onPress, loading, variant = 'primary', disabled, style }) {
  const isGhost = variant === 'ghost';
  const isDanger = variant === 'danger';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.btn,
        isGhost && styles.btnGhost,
        isDanger && styles.btnDanger,
        (disabled || loading) && styles.btnOff,
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={isGhost ? colors.accent : '#FFFFFF'} />
      ) : (
        <Text style={[styles.btnText, isGhost && styles.btnTextGhost]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Chips({
  items,
  selectedId,
  onSelect,
  keyField = 'id',
  labelField = 'name',
  allLabel = 'All',
  getIcon,
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chipRow}
    >
      {!!allLabel && (
        <Pressable
          onPress={() => onSelect(null)}
          style={[styles.chip, selectedId == null && styles.chipOn]}
        >
          <Ionicons
            name="apps-outline"
            size={14}
            color={selectedId == null ? '#FFFFFF' : colors.dim}
            style={{ marginRight: 5 }}
          />
          <Text style={[styles.chipText, selectedId == null && styles.chipTextOn]}>{allLabel}</Text>
        </Pressable>
      )}
      {items.map((item) => {
        const id = item[keyField];
        const on = selectedId === id;
        const iconName = getIcon ? getIcon(item[labelField]) : null;
        return (
          <Pressable
            key={String(id)}
            onPress={() => onSelect(on ? null : id)}
            style={[styles.chip, on && styles.chipOn]}
          >
            {iconName && (
              <Ionicons
                name={iconName}
                size={14}
                color={on ? '#FFFFFF' : colors.dim}
                style={{ marginRight: 5 }}
              />
            )}
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{item[labelField]}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Empty({ title, body, glyph = '◎', icon, action }) {
  return (
    <View style={styles.emptyWrap}>
      <View style={styles.empty}>
        <View style={styles.emptyMark}>
          {icon ? (
            <Ionicons name={icon} size={28} color={colors.accent} />
          ) : (
            <Text style={styles.emptyGlyph}>{glyph}</Text>
          )}
        </View>
        <Text style={styles.emptyTitle}>{title}</Text>
        {!!body && <Text style={styles.emptyBody}>{body}</Text>}
        {!!action && <View style={styles.emptyAction}>{action}</View>}
      </View>
    </View>
  );
}

export function Banner({ text, tone = 'info' }) {
  if (!text) return null;
  const tones = {
    info: { bg: '#EFF6FF', fg: colors.accent },
    error: { bg: '#FEF2F2', fg: colors.danger },
    success: { bg: '#ECFDF5', fg: colors.success },
  };
  const t = tones[tone] || tones.info;
  return (
    <View style={[styles.notice, { backgroundColor: t.bg }]}>
      <Text style={{ color: t.fg, fontSize: 13, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    ...shadow,
  },
  inputMulti: { minHeight: 96, textAlignVertical: 'top', paddingTop: spacing.sm },
  hint: { color: colors.muted, fontSize: 11, marginTop: 4 },
  btn: {
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    shadowColor: colors.accent,
    shadowOpacity: 0.26,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  btnGhost: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    shadowOpacity: 0,
    elevation: 0,
  },
  btnDanger: { backgroundColor: colors.danger },
  btnOff: { opacity: 0.6 },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  btnTextGhost: { color: colors.accent },
  chipRow: {
    paddingLeft: spacing.md,
    paddingRight: spacing.lg,
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  chipTextOn: { color: '#FFFFFF' },
  emptyWrap: { paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  empty: {
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
  },
  emptyMark: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#EEF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  emptyGlyph: { fontSize: 20, color: colors.accent, lineHeight: 24 },
  emptyTitle: { fontSize: 15.5, fontWeight: '700', color: colors.text, textAlign: 'center' },
  emptyBody: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 320,
  },
  emptyAction: { marginTop: spacing.md, alignSelf: 'stretch', maxWidth: 260, width: '100%' },
  notice: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.sm,
  },
});
