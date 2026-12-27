import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import api, { apiError } from '../../api/client';
import useDiscardGuard from '../../hooks/useDiscardGuard';
import { useSession } from '../../session/SessionContext';
import CategoryPicker from '../../components/CategoryPicker';
import { Banner, Button, Field, Section } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { allowanceText, buyListingCredit, mustPay, toAllowance } from '../../utils/listings';
import { notify } from '../../utils/dialog';
import { colors, layout, spacing } from '../../theme';

const REQUIRED = [
  ['title', 'Add a job title.'],
  ['description', 'Add a role description.'],
  ['location', 'Add a location.'],
  ['contact_email', 'Add a contact email.'],
];

export default function PostJobScreen({ navigation }) {
  const { user } = useSession();
  const [categoryId, setCategoryId] = useState(null);
  const [allowance, setAllowance] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    title: '',
    description: '',
    location: '',
    salary_range: '',
    contact_email: user?.email || '',
    contact_phone: '',
  });

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const dirty = ['title', 'description', 'location', 'salary_range', 'contact_phone'].some((k) => form[k].trim());
  const leave = useDiscardGuard(navigation, dirty, 'this role');

  const loadAllowance = useCallback(async () => {
    const { data } = await api.get('/employer/jobs');
    const next = toAllowance(data);
    setAllowance(next);
    return next;
  }, []);

  useEffect(() => {
    loadAllowance().catch(() => {});
  }, [loadAllowance]);

  async function submit() {
    setError('');
    const missing = REQUIRED.find(([key]) => !form[key].trim());
    if (missing) return setError(missing[1]);

    setBusy(true);
    try {
      // Read the allowance again rather than trusting the screen: a credit
      // bought on an earlier failed attempt must not be charged for twice.
      const current = await loadAllowance();
      if (mustPay(current) && !(await buyListingCredit())) {
        return setError('Payment was cancelled, so your role was not published.');
      }

      const values = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || undefined]));
      await api.post('/jobs', { ...values, category_id: categoryId || undefined });
      await notify('Role published', `Candidates can see it now. It stays live for ${current.days} days.`);
      leave();
    } catch (err) {
      setError(apiError(err, 'Could not publish the role.'));
      loadAllowance().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenBackground>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={layout.content} keyboardShouldPersistTaps="handled">
          <Section title="The role">
            <Field label="Job title" value={form.title} onChangeText={set('title')} placeholder="Delivery Driver" />
            <View>
              <Text style={styles.label}>Category (optional)</Text>
              <CategoryPicker value={categoryId} onChange={setCategoryId} emptyLabel="General" />
            </View>
            <Field
              label="Description"
              value={form.description}
              onChangeText={set('description')}
              placeholder="Duties, hours, requirements and how to stand out."
              multiline
            />
          </Section>

          <Section title="Location and pay">
            <Field label="Location" value={form.location} onChangeText={set('location')} placeholder="Birmingham, UK" />
            <Field
              label="Salary (optional)"
              value={form.salary_range}
              onChangeText={set('salary_range')}
              placeholder="£24,000 – £28,000"
            />
          </Section>

          <Section title="How candidates reach you">
            <Field
              label="Email"
              value={form.contact_email}
              onChangeText={set('contact_email')}
              placeholder="hiring@acme.co.uk"
              keyboardType="email-address"
              autoCapitalize="none"
            />
            <Field
              label="Phone (optional)"
              value={form.contact_phone}
              onChangeText={set('contact_phone')}
              placeholder="0121 496 0000"
              keyboardType="phone-pad"
            />
          </Section>

          <Banner text={error} tone="danger" />
          <View style={{ gap: spacing.sm }}>
            <Button
              title={mustPay(allowance) ? `Pay £${allowance.price} and publish` : 'Publish role'}
              onPress={submit}
              loading={busy}
            />
            {!!allowance && <Text style={styles.note}>{allowanceText(allowance)}</Text>}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13.5, fontWeight: '600', color: colors.dim, marginBottom: 6 },
  note: { fontSize: 13.5, color: colors.muted, textAlign: 'center', lineHeight: 20 },
});
