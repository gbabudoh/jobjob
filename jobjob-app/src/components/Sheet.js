import React from 'react';
import { View, Text, Modal, Pressable, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './UI';
import { colors, layout, radius, spacing, TOUCH } from '../theme';

/**
 * Bottom sheet. Closes from its back arrow, the backdrop or Android back. A sheet
 * with levels passes `onBack`, which the arrow and Android back use instead.
 */
export default function Sheet({ visible, title, onClose, onBack = onClose, footer, children }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onBack}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: bottom + spacing.md }]}>
          <View style={styles.head}>
            <IconButton icon="arrow-back" label="Go back" color={colors.textStrong} onPress={onBack} />
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <View style={{ width: TOUCH }} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            {children}
          </ScrollView>
          {!!footer && <View style={styles.footer}>{footer}</View>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.scrim },
  sheet: {
    ...layout.centered,
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  head: { flexDirection: 'row', alignItems: 'center', padding: 6 },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '700', color: colors.textStrong },
  body: { paddingHorizontal: spacing.md, paddingBottom: spacing.sm, gap: spacing.md },
  footer: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
});
