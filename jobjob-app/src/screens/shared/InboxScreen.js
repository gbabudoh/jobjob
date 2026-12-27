import React from 'react';
import { View, Text, FlatList, RefreshControl, StyleSheet } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Avatar, Banner, Button, Card, Empty, Loading } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { useSession } from '../../session/SessionContext';
import { timeAgo } from '../../utils/format';
import { remember } from '../../utils/recordCache';
import { colors, layout, spacing } from '../../theme';

const fetchThreads = async () => (await api.get('/messages')).data;

export default function InboxScreen({ navigation }) {
  const isEmployer = useSession().user?.role === 'employer';
  const { data, loading, refreshing, error, refresh } = useRemoteList(fetchThreads, {
    errorText: 'Could not load your messages.',
  });

  const open = (thread) => {
    remember('thread', thread.application_id, thread);
    navigation.navigate('Chat', { applicationId: thread.application_id });
  };

  return (
    <ScreenBackground>
      <FlatList
        data={data || []}
        keyExtractor={(t) => t.application_id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={error ? <Banner text={error} tone="danger" /> : null}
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
          ) : error ? null : (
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
  name: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.textStrong },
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
