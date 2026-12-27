import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Card, Meta, Pill, Skills } from './UI';
import { statusOf } from '../utils/candidate';
import { timeAgo } from '../utils/format';
import { colors, spacing } from '../theme';

/** A candidate in any employer list. Takes the shape made by toCandidate(). */
export default function CandidateCard({ candidate: c, onPress, showJob = false }) {
  const status = c.applicationId ? statusOf(c.status) : null;
  return (
    <Card onPress={onPress} style={{ gap: spacing.sm }}>
      <View style={styles.head}>
        <Avatar name={c.name} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={1}>
            {c.name}
          </Text>
          {showJob && (
            <Text style={styles.job} numberOfLines={1}>
              {c.jobTitle}
            </Text>
          )}
        </View>
        {status ? (
          <Pill label={status.employer} tone={status.tone} />
        ) : (
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        )}
      </View>
      {!!c.summary && (
        <Text style={styles.summary} numberOfLines={2}>
          {c.summary}
        </Text>
      )}
      <Skills items={c.skills} max={3} />
      <View style={styles.meta}>
        <Meta icon="location-outline" text={c.location} />
        <Meta icon="time-outline" text={c.appliedAt && `Applied ${timeAgo(c.appliedAt).toLowerCase()}`} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { fontSize: 16.5, fontWeight: '700', color: colors.textStrong },
  job: { fontSize: 14, color: colors.dim, marginTop: 1 },
  summary: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
});
