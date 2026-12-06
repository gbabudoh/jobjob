import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api, { apiError } from '../api/client';
import { Empty, Banner, Button } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { notify, confirm } from '../utils/dialog';
import { colors, layout, radius, spacing } from '../theme';

export default function ManageJobsScreen({ navigation }) {
  const [jobs, setJobs] = useState([]);
  const [cap, setCap] = useState({ cap: 2, used: 0, days: 30 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/employer/jobs');
      setJobs(data.jobs);
      setCap({
        cap: data.job_listing_cap ?? 2,
        used: data.free_listings_used ?? data.active_count ?? 0,
        days: data.listing_days || 30,
      });
    } catch (err) {
      setError(apiError(err, 'Could not load your roles.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  async function toggle(job) {
    const next = job.status === 'active' ? 'closed' : 'active';
    setBusyId(job.id);
    try {
      await api.patch(`/employer/jobs/${job.id}/status`, { status: next });
      await load();
    } catch (err) {
      await notify(next === 'active' ? 'Cannot re-open' : 'Cannot close', apiError(err), {
        tone: 'danger',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function repost(job) {
    setBusyId(job.id);
    try {
      const { data } = await api.post(`/employer/jobs/${job.id}/repost`);
      await load();
      await notify(
        'Role reposted',
        `"${job.title}" is live again for another ${data.listing_days || cap.days} days.`
      );
    } catch (err) {
      await notify('Could not repost', apiError(err), { tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(job) {
    const sure = await confirm({
      title: 'Delete role?',
      message: `"${job.title}" and its ${job.application_count} application(s) will be permanently removed.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!sure) return;

    setBusyId(job.id);
    try {
      await api.delete(`/employer/jobs/${job.id}`);
      await load();
    } catch (err) {
      await notify('Could not delete', apiError(err), { tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : jobs}
        keyExtractor={(j) => j.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View>
            <Banner text={error} tone="error" />
            <Banner
              text={`${cap.used} of ${cap.cap} free listings used. New accounts get ${cap.cap} free listings total; additional listings are £4.99 each.`}
              tone="info"
            />
            <View style={{ padding: spacing.md }}>
              <Button
                title="Advertise another role"
                onPress={() => navigation.navigate('PostJob')}
                variant="ghost"
              />
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const state = item.lifecycle || (item.status === 'active' ? 'live' : 'closed');
          const live = state === 'live';
          const expired = state === 'expired';
          const daysLeft = Number(item.days_left ?? 0);
          const ending = live && daysLeft <= 7;
          const busy = busyId === item.id;

          return (
            <View style={[styles.card, expired && styles.cardExpired]}>
              <View style={styles.head}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <View
                  style={[
                    styles.pill,
                    live && styles.pillLive,
                    expired && styles.pillExpired,
                    !live && !expired && styles.pillOff,
                  ]}
                >
                  <Text
                    style={[
                      styles.pillText,
                      live && styles.pillTextLive,
                      expired && styles.pillTextExpired,
                    ]}
                  >
                    {live ? 'LIVE' : expired ? 'EXPIRED' : 'CLOSED'}
                  </Text>
                </View>
              </View>

              <Text style={styles.meta}>
                {item.location}
                {item.category_name ? ` • ${item.category_name}` : ''}
              </Text>
              <Pressable
                onPress={() => navigation.navigate('Applicants', { job: item })}
                hitSlop={6}
                style={({ pressed }) => [pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.applicants}>
                  {item.application_count} {item.application_count === 1 ? 'applicant' : 'applicants'} (View CVs →)
                  {' • '}posted {new Date(item.created_at).toLocaleDateString()}
                </Text>
              </Pressable>

              <Text
                style={[
                  styles.expiry,
                  ending && styles.expiryWarn,
                  expired && styles.expiryGone,
                ]}
              >
                {live
                  ? daysLeft === 0
                    ? 'Expires today — repost to keep it live'
                    : `Expires in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}`
                  : expired
                    ? `Expired on ${new Date(item.expires_at).toLocaleDateString()} — candidates can no longer see it`
                    : 'Closed by you — not visible to candidates'}
              </Text>

              <View style={styles.row}>
                {(expired || ending || !live) && (
                  <Pressable
                    onPress={() => repost(item)}
                    disabled={busy}
                    style={[styles.btn, styles.btnPrimary, busy && { opacity: 0.5 }]}
                  >
                    <Text style={[styles.btnText, styles.btnTextPrimary]}>
                      {expired || !live ? 'Repost' : 'Extend'}
                    </Text>
                  </Pressable>
                )}
                {!expired && (
                  <Pressable
                    onPress={() => toggle(item)}
                    disabled={busy}
                    style={[styles.btn, busy && { opacity: 0.5 }]}
                  >
                    <Text style={styles.btnText}>{live ? 'Close role' : 'Re-open role'}</Text>
                  </Pressable>
                )}
                <Pressable
                  onPress={() => remove(item)}
                  disabled={busy}
                  style={[styles.btn, styles.btnDanger]}
                >
                  <Text style={[styles.btnText, { color: colors.danger }]}>Delete</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
        ListEmptyComponent={
          loading ? null : (
            <Empty
              title="You have not advertised any roles yet"
              body={`New accounts get ${cap.cap || 2} free listings (${cap.days} days each). Additional listings are £4.99.`}
            />
          )
        }
        contentContainerStyle={[layout.centered, { paddingBottom: spacing.xl }]}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
  },
  cardExpired: { borderColor: '#FDE68A', backgroundColor: '#FFFDF5' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { flex: 1, fontSize: 15.5, fontWeight: '700', color: colors.text },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  pillLive: { backgroundColor: '#ECFDF5' },
  pillExpired: { backgroundColor: '#FEF3C7' },
  pillOff: { backgroundColor: '#F1F5F9' },
  pillText: { fontSize: 10, fontWeight: '800', color: colors.muted, letterSpacing: 0.5 },
  pillTextLive: { color: colors.success },
  pillTextExpired: { color: colors.warn },
  expiry: { fontSize: 11.5, color: colors.muted, marginTop: 6, fontWeight: '600' },
  expiryWarn: { color: colors.warn },
  expiryGone: { color: colors.warn },
  meta: { color: colors.muted, fontSize: 12.5, marginTop: 3 },
  applicants: { color: colors.accent, fontSize: 12, fontWeight: '600', marginTop: 3 },
  row: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.md },
  btn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  btnDanger: { flex: 0, paddingHorizontal: spacing.md },
  btnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  btnText: { fontSize: 12.5, fontWeight: '700', color: colors.text },
  btnTextPrimary: { color: '#FFFFFF' },
});
