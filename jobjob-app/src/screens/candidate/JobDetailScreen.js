import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Banner, Button, Card, Empty, Loading, Meta, Section } from '../../components/UI';
import InterviewCard from '../../components/InterviewCard';
import Journey from '../../components/Journey';
import SafetySheet from '../../components/SafetySheet';
import { ScreenBackground } from '../../components/Brand';
import { usePush } from '../../session/PushContext';
import { recall } from '../../utils/recordCache';
import { formatDate } from '../../utils/format';
import { notify, confirm } from '../../utils/dialog';
import { colors, layout, spacing, TOUCH } from '../../theme';

const isOpen = (job) =>
  (job.status || 'active') === 'active' &&
  (!job.expires_at || new Date(job.expires_at).getTime() > Date.now());

/** What to say under the progress line. An interview has its own card instead. */
const PROGRESS = {
  pending: 'You will see it here when the employer opens your application.',
  reviewed: 'The employer has looked at your CV.',
  shortlisted: 'Good news, you are on the shortlist.',
  hired: 'Congratulations, you got the role! The employer can now see your email and phone.',
  rejected: 'The employer is not taking this application further.',
};

export default function JobDetailScreen({ route, navigation }) {
  const { jobId } = route.params;
  const { bottom } = useSafeAreaInsets();
  const { offer } = usePush();
  const [applying, setApplying] = useState(false);
  const [reporting, setReporting] = useState(false);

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
      await offer('We can tell you when the employer replies or invites you to an interview.');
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

        {!!application && (
          <Section title="Your application">
            <Journey status={application.status} reached={application.reached} />
            {!!PROGRESS[application.status] && <Text style={styles.body}>{PROGRESS[application.status]}</Text>}
            {application.status === 'interview' && !!application.interview && (
              <InterviewCard interview={application.interview} applicationId={application.id} live onChanged={reload} />
            )}
            <Text style={styles.applied}>Applied {formatDate(application.applied_at)}</Text>
          </Section>
        )}

        <Section title="About the role">
          <Text style={styles.body}>{job.description}</Text>
        </Section>

        <Pressable
          onPress={() => setReporting(true)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.report, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="flag-outline" size={18} color={colors.dim} />
          <Text style={styles.reportText}>Report this job</Text>
        </Pressable>
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: bottom + 12 }]}>
        <View style={[layout.centered, { gap: 8 }]}>
          {application ? (
            <Button
              title="Message the employer"
              icon="chatbubble-outline"
              onPress={() => navigation.navigate('Chat', { applicationId: application.id })}
            />
          ) : !isOpen(job) ? (
            <Banner tone="neutral" text="This role has closed and is not taking applications." />
          ) : (
            <>
              <Button title="Apply with my CV" onPress={apply} loading={applying} disabled={loading} />
              <Text style={styles.note}>The employer will see your CV and can message you. Your email and phone stay hidden unless you accept a phone interview or get hired.</Text>
            </>
          )}
        </View>
      </View>
      {reporting && <SafetySheet job={job} onClose={() => setReporting(false)} />}
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '800', color: colors.textStrong, lineHeight: 30 },
  company: { color: colors.dim, fontSize: 16, marginTop: 2 },
  salary: { color: colors.success, fontSize: 18, fontWeight: '700' },
  body: { fontSize: 15.5, color: colors.text, lineHeight: 24 },
  applied: { fontSize: 13, color: colors.muted },
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: spacing.md,
    paddingTop: 12,
  },
  report: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 6, minHeight: TOUCH, paddingHorizontal: spacing.md },
  reportText: { fontSize: 14.5, fontWeight: '600', color: colors.dim },
  note: { color: colors.muted, fontSize: 13, textAlign: 'center' },
});
