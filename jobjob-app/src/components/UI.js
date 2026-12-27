import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, shadow, spacing, TOUCH } from '../theme';
import { initials } from '../utils/format';

const TONES = {
  info: { bg: colors.accentSoft, fg: colors.accent },
  neutral: { bg: colors.lineSoft, fg: colors.dim },
  success: { bg: colors.successSoft, fg: colors.success },
  warn: { bg: colors.warnSoft, fg: colors.warn },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
};

// ---------- actions ----------

/** `primary` (yellow) is for a screen's single main action; `dark` for the main one inside a card. */
export function Button({ title, icon, onPress, loading, variant = 'primary', disabled, style }) {
  const fg = { primary: colors.navy, ghost: colors.accent, dark: colors.onNavy, danger: '#FFFFFF' }[variant];
  const off = disabled || loading;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(off), busy: Boolean(loading) }}
      style={({ pressed }) => [
        styles.btn,
        variant === 'ghost' && styles.btnGhost,
        variant === 'dark' && styles.btnDark,
        variant === 'danger' && styles.btnDanger,
        pressed && (variant === 'primary' ? styles.btnPressed : styles.dimmed),
        off && styles.btnOff,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {!!icon && <Ionicons name={icon} size={18} color={fg} />}
          <Text style={[styles.btnText, { color: fg }]} numberOfLines={1}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, color = colors.dim, disabled, style }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.iconBtn, (pressed || disabled) && styles.dimmed, style]}
    >
      <Ionicons name={icon} size={22} color={color} />
    </Pressable>
  );
}

/** Row of single-choice pills. `scroll` keeps them on one swipeable line. */
export function ChoiceChips({ options, value, onChange, scroll = false }) {
  const chips = options.map((o) => {
    const on = o.id === value;
    return (
      <Pressable
        key={o.id}
        onPress={() => onChange(o.id)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        style={[styles.chip, on && styles.chipOn]}
      >
        <Text style={[styles.chipText, on && styles.chipTextOn]}>{o.label}</Text>
      </Pressable>
    );
  });
  if (!scroll) return <View style={styles.chipWrap}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipLine}>
      {chips}
    </ScrollView>
  );
}

// ---------- inputs ----------

export function Field({ label, hint, style, secureTextEntry, multiline, ...props }) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={style}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.inputWrap, focused && styles.inputFocused]}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          multiline={multiline}
          secureTextEntry={secureTextEntry && hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, multiline && styles.inputMulti]}
          {...props}
        />
        {!!secureTextEntry && (
          <IconButton
            icon={hidden ? 'eye-outline' : 'eye-off-outline'}
            label={hidden ? 'Show password' : 'Hide password'}
            onPress={() => setHidden((h) => !h)}
          />
        )}
      </View>
      {!!hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

export function SearchBox({ icon = 'search-outline', value, onChangeText, placeholder, style, autoFocus }) {
  return (
    <View style={[styles.inputWrap, styles.search, style]}>
      <Ionicons name={icon} size={18} color={colors.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor={colors.muted}
        style={[styles.input, { paddingHorizontal: spacing.xs }]}
        autoFocus={autoFocus}
        returnKeyType="search"
        autoCorrect={false}
      />
      {!!value && (
        <IconButton icon="close-circle" label="Clear" color={colors.muted} onPress={() => onChangeText('')} />
      )}
    </View>
  );
}

// ---------- surfaces ----------

export function Card({ onPress, style, children, ...props }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, style, pressed && styles.cardPressed]}
      {...props}
    >
      {children}
    </Pressable>
  );
}

/** A card with a heading and an optional link-style action beside it. */
export function Section({ title, action, children, style }) {
  return (
    <Card style={[{ gap: spacing.md }, style]}>
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </Text>
        {!!action && (
          <Pressable onPress={action.onPress} hitSlop={12} accessibilityRole="button">
            <Text style={styles.link}>{action.label}</Text>
          </Pressable>
        )}
      </View>
      {children}
    </Card>
  );
}

// ---------- small display pieces ----------

export function Avatar({ name, size = 44 }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarText, { fontSize: size * 0.34 }]}>{initials(name)}</Text>
    </View>
  );
}

export function Pill({ label, tone = 'neutral', icon }) {
  const t = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      {!!icon && <Ionicons name={icon} size={12} color={t.fg} />}
      <Text style={[styles.pillText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Meta({ icon, text }) {
  if (!text) return null;
  return (
    <View style={styles.meta}>
      <Ionicons name={icon} size={14} color={colors.muted} />
      <Text style={styles.metaText}>{text}</Text>
    </View>
  );
}

export function Skills({ items, max = items.length }) {
  if (!items.length) return null;
  return (
    <View style={styles.skills}>
      {items.slice(0, max).map((s, i) => (
        <Pill key={`${s}-${i}`} label={s} />
      ))}
      {items.length > max && <Text style={styles.metaText}>+{items.length - max}</Text>}
    </View>
  );
}

/** Line above a list: how many results, and optionally a way to reset them. */
export function ListCount({ text, action }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.metaText}>{text}</Text>
      {!!action && (
        <Pressable onPress={action.onPress} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>{action.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

// ---------- feedback ----------

export function Banner({ text, tone = 'info' }) {
  if (!text) return null;
  const t = TONES[tone];
  return (
    <View
      style={[styles.notice, { backgroundColor: t.bg }]}
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
    >
      <Text style={{ color: t.fg, fontSize: 14, lineHeight: 20, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function Loading({ text }) {
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.navy} />
      {!!text && <Text style={styles.metaText}>{text}</Text>}
    </View>
  );
}

export function Empty({ title, body, icon, action }) {
  return (
    <Card style={styles.empty}>
      <Ionicons name={icon} size={32} color={colors.muted} />
      <Text style={styles.emptyTitle}>{title}</Text>
      {!!body && <Text style={styles.emptyBody}>{body}</Text>}
      {!!action && <View style={styles.emptyAction}>{action}</View>}
    </Card>
  );
}

const styles = StyleSheet.create({
  dimmed: { opacity: 0.6 },
  btn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.brand,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
  },
  btnPressed: { backgroundColor: colors.brandPressed },
  btnGhost: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  btnDark: { backgroundColor: colors.navy },
  btnDanger: { backgroundColor: colors.danger },
  btnOff: { opacity: 0.55 },
  btnText: { fontWeight: '700', fontSize: 15.5, flexShrink: 1 },
  iconBtn: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },

  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipLine: { gap: 8 },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 13.5, color: colors.dim, fontWeight: '600' },
  chipTextOn: { color: colors.onNavy },

  label: { fontSize: 13.5, fontWeight: '600', color: colors.dim, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    minHeight: 48,
  },
  inputFocused: { borderColor: colors.accent },
  search: { paddingLeft: 14 },
  input: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
    ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }),
  },
  inputMulti: { minHeight: 104, textAlignVertical: 'top' },
  hint: { color: colors.muted, fontSize: 13, marginTop: 6 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    ...shadow,
  },
  cardPressed: { backgroundColor: colors.raised },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.textStrong, flexShrink: 1 },
  link: { color: colors.accent, fontSize: 14, fontWeight: '700' },

  avatar: { backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.onNavy, fontWeight: '700' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillText: { fontSize: 12.5, fontWeight: '600' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  metaText: { color: colors.muted, fontSize: 13.5, flexShrink: 1 },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },

  notice: { padding: 12, borderRadius: radius.md },
  loading: { paddingVertical: 56, alignItems: 'center', gap: spacing.sm },
  empty: { alignItems: 'center', paddingVertical: spacing.xl, gap: 8 },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: colors.textStrong, textAlign: 'center' },
  emptyBody: { fontSize: 14, color: colors.muted, textAlign: 'center', lineHeight: 21, maxWidth: 320 },
  emptyAction: { marginTop: spacing.sm, width: '100%', maxWidth: 260 },
});
