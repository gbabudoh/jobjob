import React, { useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Banner, Button, Card, Empty, IconButton, Loading, Pill } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { allowanceText, buyListingCredit, mustPay, toAllowance } from '../../utils/listings';
import { remember } from '../../utils/recordCache';
import { formatDate, plural } from '../../utils/format';
import { notify, confirm } from '../../utils/dialog';
import { colors, layout, radius, spacing } from '../../theme';

const fetchRoles = async () => {
  const { data } = await api.get('/employer/jobs');
  return { jobs: data.jobs, allowance: toAllowance(data) };
};

/** What state a role is in, and which one action moves it on. */
function describe(job) {
  const closed = job.status !== 'active';
  const ranOut = new Date(job.expires_at).getTime() <= Date.now();
  const days = Number(job.days_left ?? 0);

  if (job.taken_down) {
    return { label: 'Removed', tone: 'danger', note: 'Removed by JOBJOB. Contact support@jobjob.co.uk.', action: null };
  }
  if (closed && !ranOut) {
    return { label: 'Closed', tone: 'neutral', note: 'Hidden from candidates. Re-opening is free.', action: 'reopen' };
  }
  if (ranOut) {
    return { label: 'Expired', tone: 'warn', note: `Ended ${formatDate(job.expires_at)}.`, action: 'repost' };
  }
  return {
    label: 'Live',
    tone: 'success',
    note: days === 0 ? 'Ends today' : `Ends in ${plural(days, 'day')}`,
    action: days <= 7 ? 'extend' : null,
    canClose: true,
  };
}

const ACTION_LABEL = { reopen: 'Re-open', repost: 'Repost', extend: 'Extend' };

export default function ManageJobsScreen({ navigation }) {
  const { data, loading, refreshing, error, reload, refresh } = useRemoteList(fetchRoles, {
    errorText: 'Could not load your roles.',
  });
  const [busyId, setBusyId] = useState(null);
  const allowance = data?.allowance;

  async function run(job, failTitle, task) {
    setBusyId(job.id);
    try {
      await task();
    } catch (err) {
      await notify(failTitle, apiError(err), { tone: 'danger' });
    } finally {
      await reload();
      setBusyId(null);
    }
  }

  const setStatus = (job, status) =>
    run(job, status === 'active' ? 'Could not re-open' : 'Could not close', () =>
      api.patch(`/employer/jobs/${job.id}/status`, { status })
    );

  const extend = (job) =>
    run(job, 'Could not extend', async () => {
      await api.post(`/employer/jobs/${job.id}/repost`);
      await notify('Role extended', `"${job.title}" is live for another ${allowance.days} days.`);
    });

  /** A repost is a new run, so it uses a listing. Say so before spending it. */
  async function repost(job) {
    const pay = mustPay(allowance);
    const go = await confirm({
      title: `Repost for ${allowance.days} days?`,
      message: pay
        ? `Your free listings are used, so this costs £${allowance.price}.`
        : allowance.freeRemaining > 0
          ? `This uses 1 of your ${plural(allowance.freeRemaining, 'remaining free listing')}.`
          : 'This uses 1 of your paid listings.',
      confirmLabel: pay ? `Pay £${allowance.price}` : 'Repost',
    });
    if (!go) return;

    await run(job, 'Could not repost', async () => {
      if (pay && !(await buyListingCredit())) return;
      await api.post(`/employer/jobs/${job.id}/repost`);
      await notify('Role reposted', `"${job.title}" is live for ${allowance.days} days.`);
    });
  }

  async function remove(job) {
    const count = job.application_count;
    const sure = await confirm({
      title: 'Delete this role?',
      message: `"${job.title}"${count ? ` and its ${plural(count, 'application')}` : ''} will be permanently removed.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (sure) await run(job, 'Could not delete', () => api.delete(`/employer/jobs/${job.id}`));
  }

  const act = {
    reopen: (job) => setStatus(job, 'active'),
    repost,
    extend,
  };

  const openApplicants = (job) => {
    remember('job', job.id, job);
    navigation.navigate('RoleApplicants', { jobId: job.id });
  };

  return (
    <ScreenBackground>
      <FlatList
        data={data?.jobs || []}
        keyExtractor={(j) => j.id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.heading} accessibilityRole="header">
              My roles
            </Text>
            <Banner text={error} tone="danger" />
            {!!data?.jobs.length && (
              <>
                <Text style={styles.allowance}>{allowanceText(allowance)}</Text>
                <Button title="Post a role" icon="add" onPress={() => navigation.navigate('PostJob')} />
              </>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const state = describe(item);
          const busy = busyId === item.id;
          return (
            <Card style={{ gap: 12 }}>
              <View style={styles.head}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.title} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.meta}>{[item.location, item.category_name].filter(Boolean).join(', ')}</Text>
                </View>
                <Pill label={state.label} tone={state.tone} />
              </View>

              <Pressable
                onPress={() => openApplicants(item)}
                accessibilityRole="button"
                style={({ pressed }) => [styles.applicants, pressed && { opacity: 0.7 }]}
              >
                <Ionicons name="people-outline" size={18} color={colors.accent} />
                <Text style={styles.applicantsText}>{plural(item.application_count, 'applicant')}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.accent} />
              </Pressable>

              <View style={styles.foot}>
                <Text style={[styles.meta, { flex: 1 }]}>{state.note}</Text>
                {!!state.action && (
                  <SmallButton
                    label={ACTION_LABEL[state.action]}
                    disabled={busy}
                    onPress={() => act[state.action](item)}
                  />
                )}
                {state.canClose && (
                  <SmallButton label="Close" disabled={busy} onPress={() => setStatus(item, 'closed')} />
                )}
                <IconButton
                  icon="trash-outline"
                  label={`Delete ${item.title}`}
                  color={colors.danger}
                  disabled={busy}
                  onPress={() => remove(item)}
                  style={{ marginRight: -10 }}
                />
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error ? null : (
            <Empty
              icon="briefcase-outline"
              title="Post your first role"
              body={`Your first ${allowance?.cap ?? 2} listings are free. Each runs for ${allowance?.days ?? 30} days.`}
              action={<Button title="Post a role" icon="add" onPress={() => navigation.navigate('PostJob')} />}
            />
          )
        }
        contentContainerStyle={layout.content}
      />
    </ScreenBackground>
  );
}

const SmallButton = ({ label, onPress, disabled }) => (
  <Button title={label} variant="ghost" onPress={onPress} disabled={disabled} style={styles.small} />
);

const styles = StyleSheet.create({
  heading: { fontSize: 24, fontWeight: '800', color: colors.textStrong },
  allowance: { fontSize: 14, color: colors.dim, lineHeight: 20 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { fontSize: 17, fontWeight: '700', color: colors.textStrong, lineHeight: 22 },
  meta: { color: colors.muted, fontSize: 14, marginTop: 2 },
  applicants: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
  },
  applicantsText: { flex: 1, color: colors.accent, fontSize: 14.5, fontWeight: '700' },
  foot: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: -6 },
  small: { minHeight: 40, paddingHorizontal: 14 },
});
