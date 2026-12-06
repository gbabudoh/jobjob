import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, shadow, spacing } from '../theme';

const ago = (iso) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
};

export default function JobCard({ job, onPress, right }) {
  const companyName = job.company_name || 'Employer';
  const initial = companyName.trim().charAt(0).toUpperCase() || 'J';

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={styles.headRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={2}>
            {job.title}
          </Text>
          <Text style={styles.company} numberOfLines={1}>
            {companyName}
          </Text>
        </View>
        {right}
      </View>

      <View style={styles.metaRow}>
        {!!job.location && (
          <View style={styles.metaItem}>
            <Ionicons name="location-outline" size={13} color={colors.dim} />
            <Text style={styles.meta}>{job.location}</Text>
          </View>
        )}
        {!!job.salary_range && (
          <View style={styles.metaItem}>
            <Ionicons name="cash-outline" size={13} color={colors.success} />
            <Text style={[styles.meta, { color: colors.success, fontWeight: '600' }]}>
              {job.salary_range}
            </Text>
          </View>
        )}
      </View>

      {!!job.description && (
        <Text style={styles.desc} numberOfLines={2}>
          {job.description}
        </Text>
      )}

      <View style={styles.footRow}>
        {!!job.category_name ? (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{job.category_name}</Text>
          </View>
        ) : (
          <View />
        )}
        <View style={styles.dateWrap}>
          <Ionicons name="time-outline" size={12} color={colors.muted} />
          <Text style={styles.date}>{ago(job.created_at)}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.line,
    ...shadow,
  },
  cardPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.995 }],
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: '#EEF4FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '800', color: colors.accent },
  title: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong, lineHeight: 20 },
  company: { color: colors.accent, fontWeight: '600', fontSize: 13, marginTop: 2 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: spacing.sm },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { color: colors.dim, fontSize: 12.5 },
  desc: { color: colors.muted, fontSize: 13, marginTop: spacing.xs, lineHeight: 18 },
  footRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.lineSoft,
  },
  tag: { backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  tagText: { color: colors.accent, fontSize: 11, fontWeight: '700' },
  dateWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  date: { color: colors.muted, fontSize: 11.5 },
});
