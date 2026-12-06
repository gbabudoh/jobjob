import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import { Button } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { clearSession } from '../utils/session';
import { notify, confirm } from '../utils/dialog';
import { colors, layout, radius, shadow, spacing } from '../theme';

export default function AccountScreen({ user, onSignOut }) {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    await clearSession();
    onSignOut();
  }

  async function confirmDelete() {
    const sure = await confirm({
      title: 'Delete your account?',
      message:
        'This permanently erases your profile, CV, job listings and applications. It cannot be undone.',
      confirmLabel: 'Delete everything',
      destructive: true,
    });
    if (!sure) return;

    setBusy(true);
    try {
      await api.delete('/auth/account');
      await clearSession();
      onSignOut();
    } catch (err) {
      await notify('Could not delete account', apiError(err), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  const initials = (user?.full_name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={[layout.centered, { padding: spacing.md, paddingBottom: spacing.xl }]}>
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {user?.full_name || 'User'}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {user?.email}
            </Text>
            <View style={styles.pill}>
              <Ionicons
                name={user?.role === 'employer' ? 'business-outline' : 'person-outline'}
                size={11}
                color={colors.gold}
                style={{ marginRight: 4 }}
              />
              <Text style={styles.pillText}>
                {user?.role === 'employer' ? `EMPLOYER • ${user?.company_name || ''}` : 'CANDIDATE'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.iconBadge}>
              <Ionicons name="sparkles-outline" size={16} color={colors.accent} />
            </View>
            <Text style={styles.cardTitle}>Your Plan</Text>
            <View style={styles.freeBadge}>
              <Text style={styles.freeBadgeText}>FREE</Text>
            </View>
          </View>
          <Text style={styles.body}>
            JOBJOB is free.{' '}
            {user?.role === 'employer'
              ? `You can keep ${user?.job_listing_cap ?? 2} roles active at a time at no cost.`
              : 'Build one CV and apply to as many roles as you like.'}{' '}
            Sponsored banners fund the platform — you are never charged.
          </Text>
        </View>

        <Pressable
          onPress={signOut}
          accessibilityRole="button"
          style={({ pressed }) => [styles.signOutBtn, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="log-out-outline" size={18} color={colors.accent} />
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>

        <View style={[styles.card, styles.dangerCard]}>
          <View style={styles.cardHeader}>
            <View style={[styles.iconBadge, styles.dangerIconBadge]}>
              <Ionicons name="warning-outline" size={16} color={colors.danger} />
            </View>
            <Text style={[styles.cardTitle, { color: colors.danger }]}>Danger Zone</Text>
          </View>
          <Text style={styles.body}>
            Removes every trace of your data from JOBJOB immediately, including your CV and any
            applications or listings.
          </Text>
          <Button
            title="Delete my account"
            onPress={confirmDelete}
            loading={busy}
            variant="danger"
            style={{ marginTop: spacing.md }}
          />
        </View>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.gold,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerIconBadge: {
    backgroundColor: '#FEF2F2',
  },
  cardTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: colors.textStrong,
  },
  freeBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  freeBadgeText: {
    color: colors.success,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dangerCard: { borderColor: '#FECACA', marginTop: spacing.xs },
  name: { fontSize: 17, fontWeight: '800', color: colors.textStrong },
  email: { fontSize: 13, color: colors.muted, marginTop: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.navy,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: spacing.xs,
  },
  pillText: { color: colors.gold, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  body: { fontSize: 13.5, color: colors.dim, lineHeight: 20 },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 13,
    marginBottom: spacing.md,
    ...shadow,
  },
  signOutText: {
    color: colors.accent,
    fontSize: 15,
    fontWeight: '700',
  },
});
