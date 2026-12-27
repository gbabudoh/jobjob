import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Linking } from 'react-native';
import api, { apiError } from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import { Avatar, Banner, Button, Card, ChoiceChips, Empty, Loading, Meta, Section, Skills } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import InviteButton from '../../components/InviteButton';
import exportCVPdf from '../../utils/exportCVPdf';
import { useBadges } from '../../session/BadgesContext';
import { STATUSES, toCandidate } from '../../utils/candidate';
import { recall, remember } from '../../utils/recordCache';
import { formatDate } from '../../utils/format';
import { notify } from '../../utils/dialog';
import { colors, layout, spacing } from '../../theme';

const STATUS_OPTIONS = STATUSES.map((s) => ({ id: s.id, label: s.employer }));

/**
 * A candidate's full CV. Opened as `Applicant` (from an application, where it
 * also sets the application's status) or `Candidate` (from search).
 */
export default function CandidateProfileScreen({ route, navigation }) {
  const { applicationId, candidateId } = route.params;
  const kind = applicationId ? 'applicant' : 'candidate';
  const id = applicationId || candidateId;

  // The list hands its row over, so the CV shows at once. A candidate from
  // search is still fetched, to learn which roles they can be invited to.
  const fetchCandidate = useCallback(async () => {
    if (!applicationId) {
      const { data: row } = await api.get(`/employer/candidates/${candidateId}`);
      return { ...toCandidate(row), roles: row.roles };
    }
    const known = recall(kind, id);
    if (known) return known;
    const { data: box } = await api.get('/employer/submit-box');
    return box.map(toCandidate).find((row) => row.applicationId === applicationId) || null;
  }, [kind, id, applicationId, candidateId]);
  const { data, loading, error, reload } = useRemoteList(fetchCandidate, {
    errorText: 'Could not load this candidate.',
  });
  const { refresh: refreshBadges } = useBadges();
  const [saving, setSaving] = useState(false);

  const c = data || recall(kind, id);

  async function setStatus(status) {
    if (saving || status === c.status) return;
    const before = c;
    setSaving(true);
    remember(kind, id, { ...c, status });
    await reload();
    try {
      await api.patch(`/employer/applications/${applicationId}/status`, { status });
      refreshBadges();
    } catch (err) {
      remember(kind, id, before);
      await reload();
      await notify('Could not update the status', apiError(err), { tone: 'danger' });
    } finally {
      setSaving(false);
    }
  }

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
              title="Message"
              icon="chatbubble-outline"
              onPress={() => navigation.navigate('Chat', { applicationId })}
            />
          )}
          {applicationId ? (
            <View style={styles.row}>
              <Button
                title="Email"
                icon="mail-outline"
                variant="ghost"
                onPress={() => Linking.openURL(`mailto:${c.email}`)}
                style={styles.small}
              />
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
          ) : (
            <InviteButton candidate={c} onInvited={reload} onPostRole={() => navigation.navigate('PostJob')} />
          )}
        </Card>

        {!!applicationId && (
          <Section title="Application status">
            <Text style={styles.body}>
              {c.jobTitle}, applied {formatDate(c.appliedAt)}
            </Text>
            <ChoiceChips options={STATUS_OPTIONS} value={c.status} onChange={setStatus} />
            <Text style={styles.note}>The candidate sees this in their applications.</Text>
          </Section>
        )}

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
  head: { flexDirection: 'row', gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  small: { flex: 1, minHeight: 44 },
  name: { fontSize: 21, fontWeight: '800', color: colors.textStrong },
  body: { fontSize: 15, color: colors.text, lineHeight: 23 },
  note: { fontSize: 13, color: colors.muted },
  entryTitle: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  entrySub: { fontSize: 14, color: colors.muted, marginTop: 1 },
});
