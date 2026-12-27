import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, FlatList, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Banner, Button, Empty, IconButton, Loading } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { useBadges } from '../../session/BadgesContext';
import { recall } from '../../utils/recordCache';
import { formatDate } from '../../utils/format';
import { colors, layout, radius, spacing } from '../../theme';

const POLL_MS = 5000;

const when = (iso) => {
  const d = new Date(iso);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === new Date().toDateString() ? time : `${formatDate(iso)}, ${time}`;
};

/** One conversation. Checks for replies every few seconds while it is open. */
export default function ChatScreen({ route, navigation }) {
  const { applicationId } = route.params;
  const { bottom } = useSafeAreaInsets();
  const { refresh: refreshBadges } = useBadges();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  const fetchThread = useCallback(async () => (await api.get(`/messages/${applicationId}`)).data, [applicationId]);
  const { data, loading, error, reload } = useRemoteList(fetchThread, {
    errorText: 'Could not load this conversation.',
  });

  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(reload, POLL_MS);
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

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setSendError('');
    try {
      await api.post(`/messages/${applicationId}`, { body });
      setText('');
      await reload();
    } catch (err) {
      setSendError(apiError(err, 'Could not send your message.'));
    } finally {
      setSending(false);
    }
  }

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
        </View>

        {data.messages.length === 0 ? (
          <View style={[layout.content, { flex: 1 }]}>
            <Empty
              icon="chatbubble-ellipses-outline"
              title={`Message ${data.with_name}`}
              body="They will see it in their JOBJOB inbox and can reply there."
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
            renderItem={({ item: m }) => (
              <View style={[styles.bubble, m.mine ? styles.mine : styles.theirs]}>
                <Text style={[styles.body, m.mine && { color: colors.onNavy }]} selectable>
                  {m.body}
                </Text>
                <Text style={[styles.time, m.mine && { color: colors.onNavyMuted }]}>{when(m.created_at)}</Text>
              </View>
            )}
          />
        )}

        <View style={[styles.bar, { paddingBottom: bottom + spacing.sm }]}>
          <View style={[layout.centered, { gap: spacing.sm }]}>
            <Banner text={sendError || error} tone="danger" />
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
          </View>
        </View>
      </KeyboardAvoidingView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  about: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  aboutText: { fontSize: 14, color: colors.dim, textAlign: 'center' },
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
  body: { fontSize: 15.5, lineHeight: 22, color: colors.text },
  time: { fontSize: 12, color: colors.muted, alignSelf: 'flex-end' },
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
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
