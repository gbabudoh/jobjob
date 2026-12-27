import React, { useCallback, useEffect } from 'react';
import { View, Text, FlatList, RefreshControl, StyleSheet } from 'react-native';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Avatar, Banner, Button, Card, Empty, Loading } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { useBadges } from '../../session/BadgesContext';
import { useSession } from '../../session/SessionContext';
import { notify } from '../../utils/dialog';
import { timeAgo } from '../../utils/format';
import { remember } from '../../utils/recordCache';
import { colors, layout, spacing } from '../../theme';

export default function InboxScreen({ navigation }) {
  const isEmployer = useSession().user?.role === 'employer';
  const { refresh: refreshBadges } = useBadges();

  const fetchInbox = useCallback(async () => {
    // Invites are extra: if they fail, the messages still show.
    const [threads, invites] = await Promise.all([
      api.get('/messages'),
      isEmployer ? { data: [] } : api.get('/invites').catch(() => null),
    ]);
    return { threads: threads.data, invites: invites?.data || [], invitesFailed: !invites };
  }, [isEmployer]);
  const { data, loading, refreshing, error, reload, refresh } = useRemoteList(fetchInbox, {
    errorText: 'Could not load your messages.',
  });
  const invites = data?.invites || [];
  const problem = error || (data?.invitesFailed ? 'Could not load your invites. Your messages are not affected.' : '');

  // Loading the inbox marks invites as seen, so the tab's number is now stale.
  useEffect(() => {
    if (data) refreshBadges();
  }, [data, refreshBadges]);

  async function dismiss(invite) {
    try {
      await api.post(`/invites/${invite.id}/dismiss`);
    } catch (err) {
      await notify('Could not remove the invite', apiError(err), { tone: 'danger' });
    }
    await reload();
  }

  const open = (thread) => {
    remember('thread', thread.application_id, thread);
    navigation.navigate('Chat', { applicationId: thread.application_id });
  };

  return (
    <ScreenBackground>
      <FlatList
        data={data?.threads || []}
        keyExtractor={(t) => t.application_id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={
          problem || invites.length ? (
            <View style={{ gap: spacing.sm }}>
              <Banner text={problem} tone={error ? 'danger' : 'info'} />
              {invites.map((invite) => (
                <Card key={invite.id} style={{ gap: 12 }}>
                  <View style={{ gap: 2 }}>
                    <Text style={styles.job}>{invite.company_name} invited you to apply</Text>
                    <Text style={styles.name}>{invite.job_title}</Text>
                    <Text style={styles.time}>
                      {[invite.location, invite.salary_range, timeAgo(invite.created_at)].filter(Boolean).join(', ')}
                    </Text>
                  </View>
                  <View style={styles.row}>
                    <Button
                      title="Not interested"
                      variant="ghost"
                      style={styles.inviteBtn}
                      onPress={() => dismiss(invite)}
                    />
                    <Button
                      title="View role"
                      style={styles.inviteBtn}
                      onPress={() => navigation.navigate('JobDetail', { jobId: invite.job_id })}
                    />
                  </View>
                </Card>
              ))}
            </View>
          ) : null
        }
        renderItem={({ item: t }) => (
          <Card onPress={() => open(t)} style={styles.card}>
            <Avatar name={t.with_name} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.row}>
                <Text style={styles.name} numberOfLines={1}>
                  {t.with_name}
                </Text>
                <Text style={styles.time}>{timeAgo(t.last_at)}</Text>
              </View>
              <Text style={styles.job} numberOfLines={1}>
                {t.job_title}
              </Text>
              <View style={styles.row}>
                <Text style={[styles.last, t.unread > 0 && styles.lastUnread]} numberOfLines={1}>
                  {t.last_is_mine ? 'You: ' : ''}
                  {t.last_body.replace(/\s+/g, ' ')}
                </Text>
                {t.unread > 0 && (
                  <View style={styles.count} accessibilityLabel={`${t.unread} unread`}>
                    <Text style={styles.countText}>{t.unread}</Text>
                  </View>
                )}
              </View>
            </View>
          </Card>
        )}
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error || invites.length ? null : (
            <Empty
              icon="chatbubbles-outline"
              title="No messages yet"
              body={
                isEmployer
                  ? 'Open an applicant and tap Message to start a conversation.'
                  : 'Once you have applied for a role, open it and tap Message to reach the employer.'
              }
              action={
                <Button
                  title={isEmployer ? 'See applicants' : 'See my applications'}
                  variant="ghost"
                  onPress={() => navigation.navigate(isEmployer ? 'SubmitBox' : 'Applied')}
                />
              }
            />
          )
        }
        contentContainerStyle={layout.content}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inviteBtn: { flex: 1, minHeight: 46 },
  name: { flexGrow: 1, flexShrink: 1, fontSize: 16, fontWeight: '700', color: colors.textStrong },
  time: { fontSize: 13, color: colors.muted },
  job: { fontSize: 14, color: colors.dim },
  last: { flex: 1, fontSize: 14, color: colors.muted },
  lastUnread: { color: colors.textStrong, fontWeight: '700' },
  count: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
});
