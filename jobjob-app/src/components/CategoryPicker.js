import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api from '../api/client';
import Sheet from './Sheet';
import { categoryIcon } from '../utils/categories';
import { colors, radius, spacing } from '../theme';

/** Dropdown over the job categories. `emptyLabel` names the "no choice" option. */
export default function CategoryPicker({ value, onChange, emptyLabel }) {
  const [categories, setCategories] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    api
      .get('/categories')
      .then((res) => setCategories(res.data))
      .catch(() => {});
  }, []);

  const options = [{ id: null, name: emptyLabel }, ...categories];
  const current = options.find((o) => o.id === value) || options[0];
  const iconFor = (o) => (o.id == null ? 'apps-outline' : categoryIcon(o.name));

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Category: ${current.name}`}
        style={({ pressed }) => [styles.trigger, value != null && styles.triggerOn, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name={iconFor(current)} size={18} color={value != null ? colors.accent : colors.muted} />
        <Text style={[styles.text, value != null && styles.textOn]} numberOfLines={1}>
          {current.name}
        </Text>
        <Ionicons name="chevron-down" size={18} color={colors.muted} />
      </Pressable>

      <Sheet visible={open} title="Choose a category" onClose={() => setOpen(false)}>
        <View>
          {options.map((o) => {
            const on = o.id === current.id;
            return (
              <Pressable
                key={String(o.id)}
                onPress={() => {
                  onChange(o.id);
                  setOpen(false);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.option, (on || pressed) && styles.optionOn]}
              >
                <Ionicons name={iconFor(o)} size={20} color={on ? colors.accent : colors.muted} />
                <Text style={[styles.text, on && styles.textOn]}>{o.name}</Text>
                {on && <Ionicons name="checkmark" size={20} color={colors.accent} />}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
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
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  optionOn: { backgroundColor: colors.accentSoft },
});
