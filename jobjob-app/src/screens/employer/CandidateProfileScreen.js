import React, { useCallback, useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, Linking } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Avatar, Banner, Button, Card, Empty, Loading, Meta, Section, Skills } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import ApplicationSteps from '../../components/ApplicationSteps';
import InviteButton from '../../components/InviteButton';
import exportCVPdf from '../../utils/exportCVPdf';
import { useBadges } from '../../session/BadgesContext';
import { toCandidate } from '../../utils/candidate';
import { recall, remember } from '../../utils/recordCache';
import { notify } from '../../utils/dialog';
import { colors, layout, spacing } from '../../theme';

/**
 * A candidate's full CV. Opened as `Applicant` (from an application, where it
 * also runs the application's next steps) or `Candidate` (from search).
 */
export default function CandidateProfileScreen({ route, navigation }) {
  const { applicationId, candidateId } = route.params;
  const kind = applicationId ? 'applicant' : 'candidate';
  const id = applicationId || candidateId;

  // The list hands its row over, so the CV shows at once. It is still fetched:
  // that marks an application reviewed, and says which roles suit an invite.
  const fetchCandidate = useCallback(async () => {
    if (!applicationId) {
      const { data: row } = await api.get(`/employer/candidates/${candidateId}`);
      return { ...toCandidate(row), roles: row.roles };
    }
    const applicant = toCandidate((await api.get(`/employer/applications/${applicationId}`)).data);
    remember('applicant', applicationId, applicant);
    return applicant;
  }, [applicationId, candidateId]);
  const { data, loading, error, reload } = useRemoteList(fetchCandidate, {
    errorText: 'Could not load this candidate.',
  });
  const { refresh: refreshBadges } = useBadges();
  useEffect(() => {
    if (data) refreshBadges();
  }, [data, refreshBadges]);

  const c = data || recall(kind, id);

  async function exportPdf() {
    try {
      await exportCVPdf({ ...c, candidate_name: c.name, candidate_email: c.email, job_title: c.jobTitle });
    } catch {
      await notify('Export failed', 'This device could not create the PDF.', { tone: 'danger' });
    }
  }

  if (!c) {
    return (
      <ScreenBackground>
        <View style={layout.content}>
          {loading ? (
            <Loading />
          ) : (
            <Empty
              icon="person-outline"
              title="Candidate unavailable"
              body={error || 'They may have deleted their account.'}
              action={<Button title="Back" variant="ghost" onPress={() => navigation.goBack()} />}
            />
          )}
        </View>
      </ScreenBackground>
    );
  }

  const noCv = !c.summary && !c.experience.length && !c.education.length && !c.skills.length;

  return (
    <ScreenBackground>
      <ScrollView contentContainerStyle={layout.content}>
        <Banner text={error} tone="danger" />
        <Card style={{ gap: spacing.md }}>
          <View style={styles.head}>
            <Avatar name={c.name} size={56} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={styles.name} accessibilityRole="header">
                {c.name}
              </Text>
              <Meta icon="location-outline" text={c.location} />
              <Meta icon="mail-outline" text={c.email} />
              <Meta icon="call-outline" text={c.phone} />
            </View>
          </View>
          {!!applicationId && (
            <Button
              title={c.blocked ? 'See conversation' : 'Message'}
              icon="chatbubble-outline"
              onPress={() => navigation.navigate('Chat', { applicationId })}
            />
          )}
          {applicationId ? (
            Boolean(c.email || c.phone) && (
              <View style={{ gap: 8 }}>
                <View style={styles.row}>
                  {!!c.email && (
                    <Button
                      title="Email"
                      icon="mail-outline"
                      variant="ghost"
                      onPress={() => Linking.openURL(`mailto:${c.email}`)}
                      style={styles.small}
                    />
                  )}
                  {!!c.phone && (
                    <Button
                      title="Call"
                      icon="call-outline"
                      variant="ghost"
                      onPress={() => Linking.openURL(`tel:${c.phone}`)}
                      style={styles.small}
                    />
                  )}
                </View>
                <Text style={styles.hint}>Calls and emails use your own phone and email, not JOBJOB.</Text>
              </View>
            )
          ) : (
            <InviteButton candidate={c} onInvited={reload} onPostRole={() => navigation.navigate('PostJob')} />
          )}
          {!!applicationId && !c.phone && !c.blocked && ['reviewed', 'shortlisted', 'interview'].includes(c.status) && (
            <Text style={styles.hint}>
              You get their phone number when they accept a phone interview, and their email too if you hire them.
            </Text>
          )}
        </Card>

        {!!applicationId && <ApplicationSteps candidate={c} onChanged={reload} />}

        {!!c.summary && (
          <Section title="Summary">
            <Text style={styles.body}>{c.summary}</Text>
          </Section>
        )}

        {c.experience.length > 0 && (
          <Section title="Work experience">
            {c.experience.map((e, i) => (
              <Entry key={i} title={e.role} place={e.company} entry={e} />
            ))}
          </Section>
        )}

        {c.education.length > 0 && (
          <Section title="Education and training">
            {c.education.map((e, i) => (
              <Entry key={i} title={e.qualification} place={e.institution} entry={e} />
            ))}
          </Section>
        )}

        {c.skills.length > 0 && (
          <Section title="Skills">
            <Skills items={c.skills} />
          </Section>
        )}

        {noCv ? (
          <Empty icon="document-outline" title="No CV details" body="This candidate has not filled in their CV yet." />
        ) : (
          <Button title="Export as PDF" icon="download-outline" variant="ghost" onPress={exportPdf} />
        )}
      </ScrollView>
    </ScreenBackground>
  );
}

function Entry({ title, place, entry }) {
  const dates = [entry.start, entry.end].filter(Boolean).join(' – ');
  return (
    <View>
      <Text style={styles.entryTitle}>{title || place}</Text>
      <Text style={styles.entrySub}>{[title && place, dates].filter(Boolean).join(', ')}</Text>
      {!!entry.detail && <Text style={[styles.body, { marginTop: 4 }]}>{entry.detail}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, lineHeight: 19, color: colors.muted, textAlign: 'center' },
  head: { flexDirection: 'row', gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  small: { flex: 1, minHeight: 44 },
  name: { fontSize: 21, fontWeight: '800', color: colors.textStrong },
  body: { fontSize: 15, color: colors.text, lineHeight: 23 },
  entryTitle: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  entrySub: { fontSize: 14, color: colors.muted, marginTop: 1 },
});
