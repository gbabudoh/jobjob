import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Linking } from 'react-native';
import api, { apiError } from '../api/client';
import { Button } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { notify, confirm } from '../utils/dialog';
import { colors, layout, radius, spacing } from '../theme';

export default function JobDetailScreen({ route, navigation }) {
  const { job } = route.params;
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);

  async function apply() {
    setApplying(true);
    try {
      await api.post(`/jobs/${job.id}/apply`);
      setApplied(true);
      await notify(
        'Application sent',
        `${job.company_name || 'The employer'} can now see your CV in their Submit Box.`
      );
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === 'NO_CV') {
        const build = await confirm({
          title: 'CV required',
          message: 'Build your CV first — it takes about two minutes.',
          confirmLabel: 'Build my CV',
          cancelLabel: 'Not now',
        });
        if (build) navigation.navigate('CVBuilder');
      } else if (err?.response?.status === 409) {
        setApplied(true);
        await notify('Already applied', 'You have already applied to this role.');
      } else {
        await notify('Could not apply', apiError(err), { tone: 'danger' });
      }
    } finally {
      setApplying(false);
    }
  }

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={[layout.centered, { padding: spacing.md, paddingBottom: spacing.xl }]}>
        <View style={styles.card}>
          <Text style={styles.title}>{job.title}</Text>
          <Text style={styles.company}>{job.company_name || 'Employer'}</Text>

          <View style={styles.facts}>
            <Fact label="Location" value={job.location} />
            {!!job.salary_range && <Fact label="Salary" value={job.salary_range} />}
            {!!job.category_name && <Fact label="Category" value={job.category_name} />}
            <Fact label="Posted" value={new Date(job.created_at).toLocaleDateString()} />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.h2}>Role description</Text>
          <Text style={styles.body}>{job.description}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.h2}>Employer contact</Text>
          <Text style={styles.link} onPress={() => Linking.openURL(`mailto:${job.contact_email}`)}>
            {job.contact_email}
          </Text>
          {!!job.contact_phone && (
            <Text style={styles.link} onPress={() => Linking.openURL(`tel:${job.contact_phone}`)}>
              {job.contact_phone}
            </Text>
          )}
        </View>

        <Button
          title={applied ? 'Application sent' : 'Apply with my JOBJOB CV'}
          onPress={apply}
          loading={applying}
          disabled={applied}
          style={{ marginTop: spacing.sm }}
        />
        <Text style={styles.note}>
          Applying shares your saved CV and contact details with this employer.
        </Text>
      </ScrollView>
    </ScreenBackground>
  );
}

function Fact({ label, value }) {
  return (
    <View style={styles.fact}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  company: { color: colors.accent, fontWeight: '700', marginTop: 2 },
  facts: { marginTop: spacing.md, gap: spacing.xs },
  fact: { flexDirection: 'row', justifyContent: 'space-between' },
  factLabel: { color: colors.muted, fontSize: 12.5 },
  factValue: { color: colors.text, fontSize: 12.5, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  h2: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: spacing.xs,
  },
  body: { fontSize: 14, color: colors.text, lineHeight: 21 },
  link: { color: colors.accent, fontSize: 14, fontWeight: '600', paddingVertical: 3 },
  note: { color: colors.muted, fontSize: 11.5, textAlign: 'center', marginTop: spacing.sm },
});
