import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Banner, Button, Card, Empty, Loading, Meta, Section } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { recall } from '../../utils/recordCache';
import { statusOf } from '../../utils/candidate';
import { formatDate } from '../../utils/format';
import { notify, confirm } from '../../utils/dialog';
import { colors, layout, spacing } from '../../theme';

const isOpen = (job) =>
  (job.status || 'active') === 'active' &&
  (!job.expires_at || new Date(job.expires_at).getTime() > Date.now());

export default function JobDetailScreen({ route, navigation }) {
  const { jobId } = route.params;
  const { bottom } = useSafeAreaInsets();
  const [applying, setApplying] = useState(false);

  const fetchAll = useCallback(async () => {
    const [job, applications] = await Promise.all([
      api.get(`/jobs/${jobId}`),
      api.get('/cv/applications').catch(() => ({ data: [] })),
    ]);
    return { job: job.data, application: applications.data.find((a) => a.job_id === jobId) || null };
  }, [jobId]);
  const { data, loading, error, reload } = useRemoteList(fetchAll, { errorText: 'Could not load this role.' });

  const job = data?.job || recall('job', jobId);
  const application = data?.application;

  async function apply() {
    setApplying(true);
    try {
      await api.post(`/jobs/${jobId}/apply`);
      await reload();
      await notify('Application sent', `${job.company_name || 'The employer'} can now see your CV. Track it under Applied.`);
    } catch (err) {
      if (err?.response?.data?.code === 'NO_CV') {
        const build = await confirm({
          title: 'Add your CV first',
          message: 'You only build it once. It takes about two minutes, then you come straight back here.',
          confirmLabel: 'Build my CV',
          cancelLabel: 'Not now',
        });
        if (build) navigation.navigate('CVBuilder');
      } else if (err?.response?.status === 409) {
        await reload();
      } else {
        await notify('Could not apply', apiError(err), { tone: 'danger' });
      }
    } finally {
      setApplying(false);
    }
  }

  if (!job) {
    return (
      <ScreenBackground>
        <View style={layout.content}>
          {loading ? (
            <Loading />
          ) : (
            <Empty
              icon="alert-circle-outline"
              title="Role unavailable"
              body={error}
              action={<Button title="Back" variant="ghost" onPress={() => navigation.goBack()} />}
            />
          )}
        </View>
      </ScreenBackground>
    );
  }

  const status = application && statusOf(application.status);

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={layout.content}>
        <Banner text={error} tone="danger" />
        <Card style={{ gap: spacing.sm }}>
          <View>
            <Text style={styles.title} accessibilityRole="header">
              {job.title}
            </Text>
            <Text style={styles.company}>{job.company_name || 'Employer'}</Text>
          </View>
          {!!job.salary_range && <Text style={styles.salary}>{job.salary_range}</Text>}
          <View style={{ gap: 6 }}>
            <Meta icon="location-outline" text={job.location} />
            <Meta icon="pricetag-outline" text={job.category_name} />
            <Meta icon="time-outline" text={`Posted ${formatDate(job.reposted_at || job.listed_at || job.created_at)}`} />
          </View>
        </Card>

        <Section title="About the role">
          <Text style={styles.body}>{job.description}</Text>
        </Section>

        <Section title="Contact the employer">
          <View style={styles.contact}>
            <Button
              title="Email"
              icon="mail-outline"
              variant="ghost"
              style={{ flex: 1 }}
              onPress={() => Linking.openURL(`mailto:${job.contact_email}`)}
            />
            {!!job.contact_phone && (
              <Button
                title="Call"
                icon="call-outline"
                variant="ghost"
                style={{ flex: 1 }}
                onPress={() => Linking.openURL(`tel:${job.contact_phone}`)}
              />
            )}
          </View>
        </Section>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: bottom + 12 }]}>
        <View style={[layout.centered, { gap: 8 }]}>
          {status ? (
            <>
              <Banner
                tone={status.tone === 'danger' ? 'neutral' : status.tone}
                text={`Applied ${formatDate(application.applied_at)}. Status: ${status.candidate}.`}
              />
              <Button
                title="Message the employer"
                icon="chatbubble-outline"
                onPress={() => navigation.navigate('Chat', { applicationId: application.id })}
              />
            </>
          ) : !isOpen(job) ? (
            <Banner tone="neutral" text="This role has closed and is not taking applications." />
          ) : (
            <>
              <Button title="Apply with my CV" onPress={apply} loading={applying} disabled={loading} />
              <Text style={styles.note}>The employer will see your CV and contact details.</Text>
            </>
          )}
        </View>
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '800', color: colors.textStrong, lineHeight: 30 },
  company: { color: colors.dim, fontSize: 16, marginTop: 2 },
  salary: { color: colors.success, fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15.5, color: colors.text, lineHeight: 24 },
  contact: { flexDirection: 'row', gap: spacing.sm },
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
  },
  note: { color: colors.muted, fontSize: 13, textAlign: 'center' },
});
