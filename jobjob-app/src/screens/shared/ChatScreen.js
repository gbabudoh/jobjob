import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, FlatList, StyleSheet, KeyboardAvoidingView, Platform, AppState } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Banner, Button, Empty, IconButton, Loading, Pill } from '../../components/UI';
import InterviewCard from '../../components/InterviewCard';
import SafetySheet from '../../components/SafetySheet';
import { ScreenBackground } from '../../components/Brand';
import { useSession } from '../../session/SessionContext';
import { useBadges } from '../../session/BadgesContext';
import { recall } from '../../utils/recordCache';
import { statusOf } from '../../utils/candidate';
import { formatDate, formatTime } from '../../utils/format';
import { colors, layout, radius, spacing } from '../../theme';

const POLL_MS = 5000;

const when = (iso) => {
  const d = new Date(iso);
  const time = formatTime(d);
  return d.toDateString() === new Date().toDateString() ? time : `${formatDate(iso)}, ${time}`;
};

/** "10:30", plus whether the other person has seen it if it is yours. */
const stamp = (m) => [when(m.created_at), m.mine && (m.read_at ? 'Read' : 'Sent')].filter(Boolean).join(' · ');

/** A step in the application, sent automatically when the employer takes it. */
function Update({ message: m, thread, onChanged }) {
  const status = statusOf(m.kind);
  return (
    <View style={styles.update}>
      <View style={styles.updateHead}>
        <Ionicons name={status.icon} size={18} color={colors.accent} />
        <Text style={styles.updateTitle}>{status.update}</Text>
      </View>
      <Text style={styles.body}>{m.body}</Text>
      {!!m.interview && (
        <InterviewCard
          interview={m.interview}
          applicationId={thread.application_id}
          live={thread.application_status === 'interview' && !thread.blocked}
          onChanged={onChanged}
        />
      )}
      <Text style={styles.time}>{stamp(m)}</Text>
    </View>
  );
}

/** One conversation. Checks for replies every few seconds while it is open. */
export default function ChatScreen({ route, navigation }) {
  const { applicationId } = route.params;
  const { bottom } = useSafeAreaInsets();
  const { refresh: refreshBadges } = useBadges();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [options, setOptions] = useState(false);

  const fetchThread = useCallback(async () => (await api.get(`/messages/${applicationId}`)).data, [applicationId]);
  const { data, loading, error, reload } = useRemoteList(fetchThread, {
    errorText: 'Could not load this conversation.',
  });

  useFocusEffect(
    useCallback(() => {
      // Loading marks messages read, so do not do it behind a hidden app or tab.
      const timer = setInterval(() => AppState.currentState === 'active' && reload(), POLL_MS);
      return () => clearInterval(timer);
    }, [reload])
  );

  // Opening a conversation marks it read, so the tab's number is now stale.
  const newest = data?.messages[0]?.id;
  useEffect(() => {
    if (newest) refreshBadges();
  }, [newest, refreshBadges]);

  const thread = data || recall('thread', applicationId);
  useEffect(() => {
    if (thread?.with_name) navigation.setOptions({ title: thread.with_name });
  }, [thread?.with_name, navigation]);

  const loaded = Boolean(data);
  useEffect(() => {
    if (!loaded) return;
    navigation.setOptions({
      headerRight: () => (
        <IconButton
          icon="ellipsis-vertical"
          label="Report or block"
          color={colors.onNavy}
          onPress={() => setOptions(true)}
        />
      ),
    });
  }, [loaded, navigation]);

  async function run(request, errorText) {
    if (sending) return;
    setSending(true);
    setSendError('');
    try {
      await request();
      await reload();
    } catch (err) {
      setSendError(apiError(err, errorText));
    } finally {
      setSending(false);
    }
  }

  async function send() {
    const body = text.trim();
    if (!body) return;
    await run(async () => {
      await api.post(`/messages/${applicationId}`, { body });
      setText('');
    }, 'Could not send your message.');
  }

  const unblock = () => run(() => api.delete(`/blocks/${data.with_id}`), 'Could not unblock them.');

  const isEmployer = useSession().user?.role === 'employer';
  const status = statusOf(data?.application_status);

  if (!data) {
    return (
      <ScreenBackground>
        <View style={layout.content}>
          {loading ? (
            <Loading />
          ) : (
            <Empty
              icon="chatbubble-outline"
              title="Conversation unavailable"
              body={error}
              action={<Button title="Try again" variant="ghost" onPress={reload} />}
            />
          )}
        </View>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={90}
      >
        <View style={styles.about}>
          <Text style={styles.aboutText} numberOfLines={1}>
            About: {data.job_title}
          </Text>
          <Pill label={status[isEmployer ? 'employer' : 'candidate']} tone={status.tone} />
        </View>

        {data.messages.length === 0 ? (
          <View style={[layout.content, { flex: 1 }]}>
            <Empty
              icon="chatbubble-ellipses-outline"
              title={data.blocked ? data.with_name : `Message ${data.with_name}`}
              body={data.blocked ? 'There are no messages here.' : 'They will see it in their JOBJOB inbox and can reply there.'}
            />
          </View>
        ) : (
          <FlatList
            inverted
            style={{ flex: 1 }}
            data={data.messages}
            keyExtractor={(m) => m.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[layout.centered, styles.list]}
            renderItem={({ item: m }) =>
              m.kind !== 'text' ? (
                <Update message={m} thread={data} onChanged={reload} />
              ) : (
                <View style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
                  <Text style={[styles.body, m.mine && { color: colors.onNavy }]} selectable>
                    {m.body}
                  </Text>
                  <Text style={[styles.time, m.mine && { color: colors.onNavyMuted }]}>{stamp(m)}</Text>
                </View>
              )
            }
          />
        )}

        <View style={[styles.bar, { paddingBottom: bottom + spacing.sm }]}>
          <View style={[layout.centered, { gap: spacing.sm }]}>
            <Banner text={sendError || error} tone="danger" />
            {data.blocked ? (
              <View style={styles.blocked}>
                <Text style={styles.blockedText}>
                  {data.blocked === 'mine'
                    ? `You blocked ${data.with_name}. You cannot message each other.`
                    : 'You cannot send messages in this conversation.'}
                </Text>
                {data.blocked === 'mine' && (
                  <Button title="Unblock" variant="ghost" onPress={unblock} loading={sending} />
                )}
              </View>
            ) : (
              <View style={styles.compose}>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder="Write a message"
                  accessibilityLabel="Write a message"
                  placeholderTextColor={colors.muted}
                  multiline
                  {...(Platform.OS === 'web' && { rows: 1 })}
                  maxLength={4000}
                  style={styles.input}
                />
                <IconButton
                  icon="send"
                  label="Send message"
                  color={colors.navy}
                  onPress={send}
                  disabled={!text.trim() || sending}
                  style={styles.send}
                />
              </View>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
      {options && <SafetySheet thread={data} onClose={() => setOptions(false)} onChanged={reload} />}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  about: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  aboutText: { flexShrink: 1, fontSize: 14, color: colors.dim, textAlign: 'center' },
  list: { padding: spacing.md, gap: 8 },
  bubble: { maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.lg, gap: 3 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.navy, borderBottomRightRadius: 4 },
  theirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderBottomLeftRadius: 4,
  },
  update: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 480,
    gap: 8,
    padding: 14,
    marginVertical: 4,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  updateHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  updateTitle: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  body: { fontSize: 15.5, lineHeight: 22, color: colors.text },
  time: { fontSize: 12, color: colors.muted, alignSelf: 'flex-end' },
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  blocked: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  blockedText: { flex: 1, fontSize: 14.5, lineHeight: 21, color: colors.dim },
  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    maxHeight: 130,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  send: { width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.brand },
});
