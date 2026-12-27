import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import api, { apiError } from '../../api/client';
import { Avatar, Button, Card, Pill, Section } from '../../components/UI';
import BlockedPeople from '../../components/BlockedPeople';
import NotificationSettings from '../../components/NotificationSettings';
import { ScreenBackground } from '../../components/Brand';
import { useSession } from '../../session/SessionContext';
import { notify, confirm } from '../../utils/dialog';
import { colors, layout, spacing } from '../../theme';

export default function AccountScreen() {
  const { user, signOut } = useSession();
  const [busy, setBusy] = useState(false);
  const isEmployer = user?.role === 'employer';

  async function confirmDelete() {
    const sure = await confirm({
      title: 'Delete your account?',
      message: isEmployer
        ? 'This permanently erases your profile, your roles and every application to them. It cannot be undone.'
        : 'This permanently erases your profile, CV and applications. It cannot be undone.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!sure) return;

    setBusy(true);
    try {
      await api.delete('/auth/account');
      await signOut();
    } catch (err) {
      setBusy(false);
      await notify('Could not delete account', apiError(err), { tone: 'danger' });
    }
  }

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={layout.content}>
        <Card style={styles.profile}>
          <Avatar name={user?.full_name} size={56} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={styles.name} numberOfLines={1}>
              {user?.full_name}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {user?.email}
            </Text>
            <Pill
              label={isEmployer ? user?.company_name || 'Employer' : 'Candidate'}
              icon={isEmployer ? 'business-outline' : 'person-outline'}
            />
          </View>
        </Card>

        <NotificationSettings />
        <BlockedPeople />

        <Section title="What it costs">
          <Text style={styles.body}>
            {isEmployer
              ? `Your first ${user?.job_listing_cap ?? 2} listings are free. After that each one is £4.99. Every listing runs for 30 days, and receiving applications is always free.`
              : 'Nothing. Build one CV and apply to as many roles as you like. Sponsors and employers fund JOBJOB.'}
          </Text>
        </Section>

        <Button title="Sign out" icon="log-out-outline" onPress={signOut} variant="ghost" />

        <Section title="Delete account" style={{ marginTop: spacing.lg }}>
          <Text style={styles.body}>
            {isEmployer
              ? 'Removes your profile, roles and the applications to them straight away.'
              : 'Removes your profile, CV and applications straight away.'}
          </Text>
          <Button title="Delete my account" onPress={confirmDelete} loading={busy} variant="danger" />
        </Section>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { fontSize: 19, fontWeight: '700', color: colors.textStrong },
  email: { fontSize: 14, color: colors.muted },
  body: { fontSize: 14.5, color: colors.dim, lineHeight: 22 },
});
