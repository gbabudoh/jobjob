import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, Modal, Pressable, StyleSheet } from 'react-native';
import { registerDialogHandler } from '../utils/dialog';
import { colors, radius, spacing } from '../theme';

/**
 * Renders the dialogs raised by `notify()` and `confirm()`. Mount it once,
 * at the root. Requests queue, so two dialogs cannot stack on top of each
 * other.
 */
export default function DialogHost() {
  const [current, setCurrent] = useState(null);
  const queue = useRef([]);
  const resolver = useRef(null);
  // True for the moment between one dialog closing and the next opening. A
  // request made in that gap waits its turn; opening it straight away would
  // let the pending next() below wipe it and leave its promise unresolved.
  const closing = useRef(false);

  const next = useCallback(() => {
    const item = queue.current.shift();
    if (!item) {
      setCurrent(null);
      resolver.current = null;
      return;
    }
    resolver.current = item.resolve;
    setCurrent(item.spec);
  }, []);

  useEffect(
    () =>
      registerDialogHandler((spec, resolve) => {
        queue.current.push({ spec, resolve });
        if (!resolver.current && !closing.current) next();
      }),
    [next]
  );

  const answer = useCallback(
    (value) => {
      const done = resolver.current;
      resolver.current = null;
      setCurrent(null);
      if (!done) return;
      closing.current = true;
      done(value);
      // Let the sheet close before the next one opens.
      setTimeout(() => {
        closing.current = false;
        next();
      }, 120);
    },
    [next]
  );

  if (!current) return null;

  const { title, message, tone, buttons } = current;
  const dismissValue = buttons.length > 1 ? false : true;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => answer(dismissValue)}
    >
      <Pressable style={styles.backdrop} onPress={() => answer(dismissValue)}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={[styles.mark, tone === 'danger' && styles.markDanger]}>
            <Text style={[styles.markGlyph, tone === 'danger' && styles.markGlyphDanger]}>
              {tone === 'danger' ? '!' : 'i'}
            </Text>
          </View>

          <Text style={styles.title}>{title}</Text>
          {!!message && <Text style={styles.message}>{message}</Text>}

          <View style={[styles.actions, buttons.length === 1 && styles.actionsSingle]}>
            {buttons.map((b) => (
              <Pressable
                key={b.text}
                onPress={() => answer(b.value)}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.btn,
                  b.variant === 'ghost' && styles.btnGhost,
                  b.variant === 'danger' && styles.btnDanger,
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={[styles.btnText, b.variant === 'ghost' && styles.btnTextGhost, b.variant === 'danger' && styles.btnTextDanger]}>
                  {b.text}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
    alignItems: 'center',
  },
  mark: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  markDanger: { backgroundColor: colors.dangerSoft },
  markGlyph: { fontSize: 20, fontWeight: '800', color: colors.accent },
  markGlyphDanger: { color: colors.danger },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.textStrong,
    textAlign: 'center',
  },
  message: {
    fontSize: 14.5,
    color: colors.dim,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: spacing.xs,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
    alignSelf: 'stretch',
  },
  actionsSingle: { justifyContent: 'center' },
  btn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    backgroundColor: colors.brand,
  },
  btnGhost: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  btnDanger: { backgroundColor: colors.danger },
  btnText: { textAlign: 'center', color: colors.navy, fontWeight: '700', fontSize: 14.5 },
  btnTextGhost: { color: colors.dim },
  btnTextDanger: { color: '#FFFFFF' },
});
