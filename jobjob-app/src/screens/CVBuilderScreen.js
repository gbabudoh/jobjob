import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import { Field, Button, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import exportCVPdf from '../utils/exportCVPdf';
import { notify } from '../utils/dialog';
import { colors, layout, radius, shadow, spacing } from '../theme';

const blankExperience = () => ({ role: '', company: '', start: '', end: '', detail: '' });
const blankEducation = () => ({ qualification: '', institution: '', start: '', end: '', detail: '' });

const asArray = (v) => (Array.isArray(v) ? v : []);

export default function CVBuilderScreen({ navigation, user }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const [cv, setCv] = useState({
    phone: '',
    location: '',
    summary: '',
    experience: [blankExperience()],
    education: [blankEducation()],
    skillsText: '',
  });

  useEffect(() => {
    api
      .get('/cv')
      .then(({ data }) => {
        if (!data) return;
        setCv({
          phone: data.phone || '',
          location: data.location || '',
          summary: data.summary || '',
          experience: asArray(data.experience).length
            ? asArray(data.experience)
            : [blankExperience()],
          education: asArray(data.education).length
            ? asArray(data.education)
            : [blankEducation()],
          skillsText: asArray(data.skills).join(', '),
        });
      })
      .catch((err) => setError(apiError(err, 'Could not load your CV.')))
      .finally(() => setLoading(false));
  }, []);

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
    setCv((c) => ({
      ...c,
      [listKey]: c[listKey].length === 1 ? c[listKey] : c[listKey].filter((_, i) => i !== index),
    }));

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
  });

  async function save() {
    setError('');
    setSaved('');
    if (!cv.location.trim()) return setError('Add your location — employers filter by it.');

    setSaving(true);
    try {
      await api.post('/cv', payload());
      setSaved('CV saved. You can now apply to any role.');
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
      await notify('Export failed', 'Could not generate the PDF on this device.', {
        tone: 'danger',
      });
    }
  }

  if (loading) {
    return (
      <ScreenBackground style={styles.center}>
        <ActivityIndicator color={colors.accent} />
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      <KeyboardAvoidingView
        style={styles.wrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={[layout.centered, { padding: spacing.md, paddingBottom: spacing.xl }]}
        keyboardShouldPersistTaps="handled"
      >
        <Banner text={error} tone="error" />
        <Banner text={saved} tone="success" />

        <Section title="Contact details" icon="call-outline">
          <Field
            label="Location"
            value={cv.location}
            onChangeText={setField('location')}
            placeholder="Manchester, UK"
          />
          <Field
            label="Phone"
            value={cv.phone}
            onChangeText={setField('phone')}
            placeholder="07700 900000"
            keyboardType="phone-pad"
          />
        </Section>

        <Section title="Professional summary" icon="document-text-outline">
          <Field
            label="About you"
            value={cv.summary}
            onChangeText={setField('summary')}
            placeholder="Two or three lines on what you do and what you are looking for."
            multiline
          />
        </Section>

        <Section
          title="Work experience"
          icon="briefcase-outline"
          action={{ label: 'Add role', onPress: addEntry('experience', blankExperience) }}
        >
          {cv.experience.map((e, i) => (
            <EntryCard key={`exp-${i}`} index={i} onRemove={removeEntry('experience', i)}>
              <Field label="Job title" value={e.role} onChangeText={setEntry('experience', i, 'role')} placeholder="Warehouse Operative" />
              <Field label="Company" value={e.company} onChangeText={setEntry('experience', i, 'company')} placeholder="Acme Ltd" />
              <View style={styles.row}>
                <Field label="From" value={e.start} onChangeText={setEntry('experience', i, 'start')} placeholder="Jan 2022" style={styles.half} />
                <Field label="To" value={e.end} onChangeText={setEntry('experience', i, 'end')} placeholder="Present" style={styles.half} />
              </View>
              <Field label="What you did" value={e.detail} onChangeText={setEntry('experience', i, 'detail')} placeholder="Key duties and achievements" multiline />
            </EntryCard>
          ))}
        </Section>

        <Section
          title="Education & training"
          icon="school-outline"
          action={{ label: 'Add', onPress: addEntry('education', blankEducation) }}
        >
          {cv.education.map((e, i) => (
            <EntryCard key={`edu-${i}`} index={i} onRemove={removeEntry('education', i)}>
              <Field label="Qualification" value={e.qualification} onChangeText={setEntry('education', i, 'qualification')} placeholder="BSc Computer Science" />
              <Field label="Institution" value={e.institution} onChangeText={setEntry('education', i, 'institution')} placeholder="University of Leeds" />
              <View style={styles.row}>
                <Field label="From" value={e.start} onChangeText={setEntry('education', i, 'start')} placeholder="2018" style={styles.half} />
                <Field label="To" value={e.end} onChangeText={setEntry('education', i, 'end')} placeholder="2021" style={styles.half} />
              </View>
            </EntryCard>
          ))}
        </Section>

        <Section title="Skills" icon="pricetag-outline">
          <Field
            label="Skills"
            value={cv.skillsText}
            onChangeText={setField('skillsText')}
            placeholder="Forklift licence, Customer service, Excel"
            hint="Separate each skill with a comma."
            multiline
          />
        </Section>

        <Button title="Save CV" onPress={save} loading={saving} />
        <Button
          title="Preview / export as PDF"
          onPress={preview}
          variant="ghost"
          style={{ marginTop: spacing.sm }}
        />
      </ScrollView>
      </KeyboardAvoidingView>
    </ScreenBackground>
  );
}

function Section({ title, icon, action, children }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={styles.sectionTitleWrap}>
          {icon && (
            <View style={styles.sectionIcon}>
              <Ionicons name={icon} size={15} color={colors.accent} />
            </View>
          )}
          <Text style={styles.sectionTitle}>{title}</Text>
        </View>
        {!!action && (
          <Pressable
            onPress={action.onPress}
            hitSlop={8}
            style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.75 }]}
          >
            <Ionicons name="add-circle-outline" size={15} color={colors.accent} />
            <Text style={styles.actionText}>{action.label}</Text>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}

function EntryCard({ index, onRemove, children }) {
  return (
    <View style={styles.entry}>
      <View style={styles.entryHead}>
        <View style={styles.entryBadge}>
          <Text style={styles.entryNum}>#{index + 1}</Text>
        </View>
        <Pressable
          onPress={onRemove}
          hitSlop={8}
          style={({ pressed }) => [styles.removeBtn, pressed && { opacity: 0.7 }]}
        >
          <Ionicons name="trash-outline" size={13} color={colors.danger} />
          <Text style={styles.removeText}>Remove</Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  section: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadow,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.lineSoft,
  },
  sectionTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
  },
  sectionIcon: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.textStrong },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  actionText: { color: colors.accent, fontWeight: '700', fontSize: 12.5 },
  entry: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  entryHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  entryBadge: {
    backgroundColor: colors.raised,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  entryNum: { fontSize: 11, fontWeight: '800', color: colors.dim },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  removeText: { fontSize: 11.5, color: colors.danger, fontWeight: '700' },
  row: { flexDirection: 'row', gap: spacing.sm },
  half: { flex: 1, minWidth: 0 },
});
