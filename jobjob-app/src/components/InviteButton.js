import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import api, { apiError } from '../api/client';
import Sheet from './Sheet';
import { Banner, Button, Pill } from './UI';
import { colors, radius } from '../theme';

const STATE = {
  invited: { label: 'Invited', tone: 'success' },
  applied: { label: 'Applied', tone: 'info' },
};

/**
 * Invites a candidate found in search to one of the employer's live roles.
 * `candidate.roles` lists those roles and whether they are already invited.
 */
export default function InviteButton({ candidate, onInvited, onPostRole }) {
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const roles = candidate.roles;

  const show = (next) => {
    setOpen(next);
    setError('');
  };

  async function invite(role) {
    setError('');
    setBusyId(role.id);
    try {
      await api.post(`/employer/candidates/${candidate.candidateId}/invites`, { job_id: role.id });
    } catch (err) {
      setError(apiError(err, 'Could not send the invite.'));
    }
    await onInvited();
    setBusyId(null);
  }

  return (
    <View style={{ gap: 8 }}>
      <Button title="Invite to apply" icon="paper-plane-outline" onPress={() => show(true)} disabled={!roles} />
      <Text style={styles.note}>You will see their email and phone if they apply.</Text>

      <Sheet visible={open} title="Invite to which role?" onClose={() => show(false)}>
        <Banner text={error} tone="danger" />
        {roles?.length === 0 && (
          <>
            <Text style={styles.empty}>You have no live roles. Post one, then come back to invite them.</Text>
            <Button
              title="Post a role"
              icon="add"
              onPress={() => {
                show(false);
                onPostRole();
              }}
            />
          </>
        )}
        {roles?.map((role) => {
          const state = STATE[role.state];
          return (
            <Pressable
              key={role.id}
              onPress={() => invite(role)}
              disabled={Boolean(state) || busyId !== null}
              accessibilityRole="button"
              accessibilityLabel={state ? `${role.title}, ${state.label}` : `Invite to ${role.title}`}
              style={({ pressed }) => [styles.role, (pressed || busyId === role.id) && { opacity: 0.5 }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={2}>
                  {role.title}
                </Text>
                <Text style={styles.place}>{role.location}</Text>
              </View>
              {state ? <Pill label={state.label} tone={state.tone} /> : <Text style={styles.action}>Invite</Text>}
            </Pressable>
          );
        })}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 13, color: colors.muted, textAlign: 'center' },
  empty: { fontSize: 15, lineHeight: 22, color: colors.dim },
  role: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
  },
  title: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  place: { fontSize: 13.5, color: colors.muted },
  action: { fontSize: 15, fontWeight: '700', color: colors.accent },
});
