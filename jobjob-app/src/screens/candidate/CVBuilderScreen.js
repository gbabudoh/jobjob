import React, { useCallback, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Switch, KeyboardAvoidingView, Platform } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api, { apiError } from '../../api/client';
import useDiscardGuard from '../../hooks/useDiscardGuard';
import { useSession } from '../../session/SessionContext';
import { Banner, Button, Empty, Field, IconButton, Loading, Section } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import exportCVPdf from '../../utils/exportCVPdf';
import { asArray } from '../../utils/format';
import { notify } from '../../utils/dialog';
import { colors, layout, radius, spacing } from '../../theme';

const blankExperience = () => ({ role: '', company: '', start: '', end: '', detail: '' });
const blankEducation = () => ({ qualification: '', institution: '', start: '', end: '', detail: '' });

const BLANK = {
  phone: '',
  location: '',
  summary: '',
  experience: [blankExperience()],
  education: [blankEducation()],
  skillsText: '',
  searchable: false,
};

/**
 * Lives in two places: the My CV tab, and a stack screen opened from a role
 * when the candidate has no CV yet. The second returns to the role on save.
 */
export default function CVBuilderScreen({ navigation, route }) {
  const { user } = useSession();
  const inStack = route.name === 'CVBuilder';
  const [loading, setLoading] = useState(true);
  // Until the CV has loaded once, showing the form would invite saving a blank
  // CV over a real one.
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [cv, setCv] = useState(BLANK);
  const [baseline, setBaseline] = useState(BLANK);

  const dirty = JSON.stringify(cv) !== JSON.stringify(baseline);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const leave = useDiscardGuard(navigation, inStack && dirty, 'your CV');

  // The CV may have been saved from the other copy of this screen, so reload
  // on focus, but never over edits in progress.
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      if (dirtyRef.current) return undefined;
      setSaved(false);
      api
        .get('/cv')
        .then(({ data }) => {
          if (!alive || dirtyRef.current) return;
          setError('');
          setLoaded(true);
          if (!data) return;
          const experience = asArray(data.experience);
          const education = asArray(data.education);
          const next = {
            phone: data.phone || '',
            location: data.location || '',
            summary: data.summary || '',
            experience: experience.length ? experience : [blankExperience()],
            education: education.length ? education : [blankEducation()],
            skillsText: asArray(data.skills).join(', '),
            searchable: Boolean(data.is_searchable),
          };
          setCv(next);
          setBaseline(next);
        })
        .catch((err) => alive && setError(apiError(err, 'Could not load your CV.')))
        .finally(() => alive && setLoading(false));
      return () => {
        alive = false;
      };
    }, [attempt])
  );

  const setField = (key) => (value) => setCv((c) => ({ ...c, [key]: value }));

  const setEntry = (listKey, index, field) => (value) =>
    setCv((c) => {
      const list = [...c[listKey]];
      list[index] = { ...list[index], [field]: value };
      return { ...c, [listKey]: list };
    });

  const addEntry = (listKey, factory) => () =>
    setCv((c) => ({ ...c, [listKey]: [...c[listKey], factory()] }));

  const removeEntry = (listKey, index) => () =>
    setCv((c) => ({ ...c, [listKey]: c[listKey].filter((_, i) => i !== index) }));

  const payload = () => ({
    phone: cv.phone.trim() || null,
    location: cv.location.trim(),
    summary: cv.summary.trim() || null,
    experience: cv.experience.filter((e) => e.role?.trim() || e.company?.trim()),
    education: cv.education.filter((e) => e.qualification?.trim() || e.institution?.trim()),
    skills: cv.skillsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    is_searchable: cv.searchable,
  });

  async function save() {
    setError('');
    setSaved(false);
    if (!cv.location.trim()) return setError('Add your location. Employers search by it.');

    setSaving(true);
    try {
      await api.post('/cv', payload());
      setBaseline(cv);
      if (inStack) leave();
      else setSaved(true);
    } catch (err) {
      setError(apiError(err, 'Could not save your CV.'));
    } finally {
      setSaving(false);
    }
  }

  async function preview() {
    try {
      await exportCVPdf({
        ...payload(),
        candidate_name: user?.full_name,
        candidate_email: user?.email,
      });
    } catch {
      await notify('Export failed', 'This device could not create the PDF.', {
        tone: 'danger',
      });
    }
  }

  if (loading) {
    return (
      <ScreenBackground>
        <Loading />
      </ScreenBackground>
    );
  }

  if (!loaded) {
    return (
      <ScreenBackground>
        <View style={layout.content}>
          <Empty
            icon="cloud-offline-outline"
            title="Your CV did not load"
            body={error}
            action={<Button title="Try again" variant="ghost" onPress={() => setAttempt((n) => n + 1)} />}
          />
        </View>
      </ScreenBackground>
    );
  }

  const dates = (listKey, i, entry, from, to) => (
    <View style={styles.row}>
      <Field label="From" value={entry.start} onChangeText={setEntry(listKey, i, 'start')} placeholder={from} style={styles.half} />
      <Field label="To" value={entry.end} onChangeText={setEntry(listKey, i, 'end')} placeholder={to} style={styles.half} />
    </View>
  );

  return (
    <ScreenBackground>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={layout.content} keyboardShouldPersistTaps="handled">
          <Section title="Contact details">
            <Field label="Location" value={cv.location} onChangeText={setField('location')} placeholder="Manchester, UK" />
            <Field
              label="Phone (optional)"
              value={cv.phone}
              onChangeText={setField('phone')}
              placeholder="07700 900000"
              keyboardType="phone-pad"
              hint="Employers only see this if you accept a phone interview or get hired."
            />
          </Section>

          <Section title="About you">
            <Field
              label="Summary"
              value={cv.summary}
              onChangeText={setField('summary')}
              placeholder="Two or three lines on what you do and what you are looking for."
              multiline
            />
          </Section>

          <Section title="Work experience" action={{ label: 'Add job', onPress: addEntry('experience', blankExperience) }}>
            {cv.experience.length === 0 && <Text style={styles.none}>No jobs added.</Text>}
            {cv.experience.map((e, i) => (
              <Entry key={`exp-${i}`} title={`Job ${i + 1}`} onRemove={removeEntry('experience', i)}>
                <Field label="Job title" value={e.role} onChangeText={setEntry('experience', i, 'role')} placeholder="Warehouse Operative" />
                <Field label="Company" value={e.company} onChangeText={setEntry('experience', i, 'company')} placeholder="Acme Ltd" />
                {dates('experience', i, e, 'Jan 2022', 'Present')}
                <Field label="What you did" value={e.detail} onChangeText={setEntry('experience', i, 'detail')} placeholder="Key duties and achievements" multiline />
              </Entry>
            ))}
          </Section>

          <Section title="Education and training" action={{ label: 'Add course', onPress: addEntry('education', blankEducation) }}>
            {cv.education.length === 0 && <Text style={styles.none}>No courses added.</Text>}
            {cv.education.map((e, i) => (
              <Entry key={`edu-${i}`} title={`Course ${i + 1}`} onRemove={removeEntry('education', i)}>
                <Field label="Qualification" value={e.qualification} onChangeText={setEntry('education', i, 'qualification')} placeholder="BSc Computer Science" />
                <Field label="Institution" value={e.institution} onChangeText={setEntry('education', i, 'institution')} placeholder="University of Leeds" />
                {dates('education', i, e, '2018', '2021')}
              </Entry>
            ))}
          </Section>

          <Section title="Skills">
            <Field
              label="Your skills"
              value={cv.skillsText}
              onChangeText={setField('skillsText')}
              placeholder="Forklift licence, Customer service, Excel"
              hint="Separate each skill with a comma."
              multiline
            />
          </Section>

          <Section title="Who can see your CV">
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Let employers find my CV</Text>
              <Switch
                value={cv.searchable}
                onValueChange={setField('searchable')}
                accessibilityLabel="Let employers find my CV"
                trackColor={{ false: colors.line, true: colors.accent }}
                thumbColor={colors.surface}
                {...(Platform.OS === 'web' && { activeThumbColor: colors.surface })}
              />
            </View>
            <Text style={styles.none}>
              {cv.searchable
                ? 'Any employer on JOBJOB can find your name and CV and invite you to apply. They cannot see your email or phone.'
                : 'Only employers you apply to can see your CV.'}
            </Text>
          </Section>

          <Banner text={error} tone="danger" />
          {saved && !dirty && <Banner text="CV saved. You can apply to any role with it." tone="success" />}
          <Button title={inStack ? 'Save and go back to the role' : 'Save CV'} onPress={save} loading={saving} />
          <Button title="Export as PDF" icon="download-outline" onPress={preview} variant="ghost" />
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenBackground>
  );
}

function Entry({ title, onRemove, children }) {
  return (
    <View style={styles.entry}>
      <View style={styles.entryHead}>
        <Text style={styles.entryTitle}>{title}</Text>
        <IconButton icon="trash-outline" label={`Remove ${title}`} color={colors.danger} onPress={onRemove} style={{ marginRight: -10 }} />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  none: { fontSize: 14, lineHeight: 20, color: colors.muted },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  switchLabel: { flex: 1, fontSize: 15.5, fontWeight: '600', color: colors.text },
  entry: { backgroundColor: colors.raised, borderRadius: radius.md, padding: 12, paddingTop: 2, gap: 12 },
  entryHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: -8 },
  entryTitle: { fontSize: 14.5, fontWeight: '700', color: colors.dim },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1, minWidth: 0 },
});
