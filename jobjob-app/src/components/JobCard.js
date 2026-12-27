import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Card, Meta } from './UI';
import { colors, spacing } from '../theme';

/** A role in a list. `pill` sits top right, `foot` is the last line. */
export default function JobCard({ job, onPress, pill, foot }) {
  return (
    <Card onPress={onPress} style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={2}>
            {job.title}
          </Text>
          <Text style={styles.company} numberOfLines={1}>
            {job.company_name || 'Employer'}
          </Text>
        </View>
        {pill}
      </View>

      {!!job.salary_range && <Text style={styles.salary}>{job.salary_range}</Text>}

      {!!job.description && (
        <Text style={styles.desc} numberOfLines={2}>
          {job.description.replace(/\s+/g, ' ')}
        </Text>
      )}

      <View style={styles.meta}>
        <Meta icon="location-outline" text={job.location} />
        <Meta icon="pricetag-outline" text={job.category_name} />
        <Meta icon="time-outline" text={foot} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { fontSize: 17, fontWeight: '700', color: colors.textStrong, lineHeight: 22 },
  company: { color: colors.dim, fontSize: 14, marginTop: 2 },
  salary: { color: colors.success, fontSize: 15, fontWeight: '700' },
  desc: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4 },
});
