import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import api, { apiError } from '../api/client';
import useRemoteList from '../hooks/useRemoteList';
import { Button, Section } from './UI';
import { notify } from '../utils/dialog';
import { colors, spacing } from '../theme';

const fetchBlocked = async () => (await api.get('/blocks')).data;

/** Everyone the user has blocked, with a way back. Shows nothing if there is nobody. */
export default function BlockedPeople() {
  const { data, reload } = useRemoteList(fetchBlocked);
  const [busy, setBusy] = useState(null);

  async function unblock(id) {
    setBusy(id);
    try {
      await api.delete(`/blocks/${id}`);
      await reload();
    } catch (err) {
      await notify('Could not unblock them', apiError(err), { tone: 'danger' });
    }
    setBusy(null);
  }

  if (!data?.length) return null;
  return (
    <Section title="Blocked">
      {data.map((p) => (
        <View key={p.id} style={styles.row}>
          <Text style={styles.name} numberOfLines={1}>
            {p.name}
          </Text>
          <Button
            title="Unblock"
            variant="ghost"
            onPress={() => unblock(p.id)}
            loading={busy === p.id}
            disabled={busy !== null}
            style={styles.btn}
          />
        </View>
      ))}
    </Section>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { flex: 1, fontSize: 15.5, color: colors.text },
  btn: { minHeight: 44 },
});
