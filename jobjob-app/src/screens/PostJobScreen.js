import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import api, { apiError } from '../api/client';
import { Field, Button, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { notify, confirm } from '../utils/dialog';
import { colors, layout, radius, shadow, spacing } from '../theme';

const getCategoryIcon = (name = '') => {
  const n = name.toLowerCase();
  if (n.includes('admin') || n.includes('customer')) return 'headset-outline';
  if (n.includes('construction') || n.includes('trade')) return 'construct-outline';
  if (n.includes('educat') || n.includes('teach')) return 'school-outline';
  if (n.includes('tech') || n.includes('it') || n.includes('software')) return 'laptop-outline';
  if (n.includes('health') || n.includes('medical') || n.includes('care')) return 'medkit-outline';
  if (n.includes('retail') || n.includes('sales')) return 'cart-outline';
  if (n.includes('hospitality') || n.includes('food')) return 'restaurant-outline';
  if (n.includes('transport') || n.includes('driv')) return 'car-outline';
  if (n.includes('finance') || n.includes('account')) return 'cash-outline';
  return 'briefcase-outline';
};

export default function PostJobScreen({ navigation, user }) {
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [cap, setCap] = useState(null);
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

  useEffect(() => {
    api.get('/categories').then((res) => setCategories(res.data)).catch(() => {});
    api
      .get('/employer/jobs')
      .then(({ data }) =>
        setCap({
          cap: data.job_listing_cap ?? 2,
          used: data.free_listings_used ?? data.active_count ?? 0,
          freeRemaining:
            data.free_remaining ??
            Math.max(0, (data.job_listing_cap ?? 2) - (data.free_listings_used ?? 0)),
          paidCredits: data.paid_listing_credits ?? 0,
          price: data.listing_price_gbp ?? 4.99,
          days: data.listing_days || 30,
        })
      )
      .catch(() => {});
  }, []);

  const needsPayment = cap && cap.freeRemaining <= 0 && cap.paidCredits <= 0;

  async function submit() {
    setError('');
    if (!form.title.trim()) return setError('Add a job title.');
    if (!form.description.trim()) return setError('Add a role description.');
    if (!form.location.trim()) return setError('Add a location.');
    if (!form.contact_email.trim()) return setError('Add a contact email.');

    setBusy(true);
    try {
      if (needsPayment) {
        const returnUrl = Linking.createURL('stripe-return');
        const { data: checkout } = await api.post('/employer/credits/checkout', {
          return_url: returnUrl,
        });
        const result = await WebBrowser.openAuthSessionAsync(checkout.url, returnUrl);
        if (result.type !== 'success' || !result.url?.includes('stripe_status=success')) {
          setError('Payment was cancelled. Your role was not published.');
          setBusy(false);
          return;
        }
        await api.post('/employer/credits/verify', { session_id: checkout.sessionId });
      }
      await api.post('/jobs', {
        ...form,
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        salary_range: form.salary_range.trim() || undefined,
        contact_email: form.contact_email.trim(),
        contact_phone: form.contact_phone.trim() || undefined,
        category_id: categoryId || undefined,
      });
      await notify(
        'Role published',
        `Candidates can see your role in the feed right away. It stays live for ${cap?.days || 30} days.`
      );
      navigation.goBack();
    } catch (err) {
      if (err?.response?.status === 402 || err?.response?.status === 403) {
        const go = await confirm({
          title: 'Paid listing required',
          message: apiError(err),
          confirmLabel: 'Manage roles',
          cancelLabel: 'Cancel',
        });
        if (go) navigation.navigate('ManageJobs');
      } else {
        setError(apiError(err, 'Could not publish the role.'));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScreenBackground>
      <KeyboardAvoidingView
        style={styles.wrap}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={[
          layout.centered,
          { padding: spacing.md, paddingBottom: spacing.xl * 2 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        {!!cap && (
          <Banner
            text={
              cap.freeRemaining > 0
                ? `${cap.freeRemaining} of ${cap.cap} free lifetime listings remaining.`
                : cap.paidCredits > 0
                  ? `You have ${cap.paidCredits} paid listing credit${cap.paidCredits === 1 ? '' : 's'} available.`
                  : `Free listings used (${cap.used}/${cap.cap}). Additional listings are £${Number(cap.price).toFixed(2)} each.`
            }
            tone="info"
          />
        )}

        <Banner text={error} tone="error" />

        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <View style={styles.sectionIcon}>
              <Ionicons name="briefcase-outline" size={15} color={colors.accent} />
            </View>
            <Text style={styles.sectionTitle}>Role details</Text>
          </View>

          <Text style={styles.label}>Category</Text>
          <Pressable
            onPress={() => setCategoryOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Select category"
            style={({ pressed }) => [
              styles.dropdown,
              categoryId != null && styles.dropdownActive,
              pressed && { opacity: 0.88 },
            ]}
          >
            <View style={styles.dropdownLeft}>
              <Ionicons
                name={
                  categoryId != null
                    ? getCategoryIcon(categories.find((c) => c.id === categoryId)?.name || '')
                    : 'apps-outline'
                }
                size={17}
                color={categoryId != null ? colors.accent : colors.dim}
              />
              <Text
                style={[styles.dropdownText, categoryId != null && styles.dropdownTextActive]}
                numberOfLines={1}
              >
                {categoryId != null
                  ? categories.find((c) => c.id === categoryId)?.name || 'Category'
                  : 'Select a category (optional)'}
              </Text>
            </View>
            <Ionicons
              name="chevron-down"
              size={18}
              color={categoryId != null ? colors.accent : colors.muted}
            />
          </Pressable>

          <Field
            label="Job title"
            value={form.title}
            onChangeText={set('title')}
            placeholder="Delivery Driver"
          />
          <Field
            label="Role description"
            value={form.description}
            onChangeText={set('description')}
            placeholder="Duties, hours, requirements and how to stand out."
            multiline
            style={{ marginBottom: 0 }}
          />
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <View style={styles.sectionIcon}>
              <Ionicons name="location-outline" size={15} color={colors.accent} />
            </View>
            <Text style={styles.sectionTitle}>Location & pay</Text>
          </View>

          <Field
            label="Location"
            value={form.location}
            onChangeText={set('location')}
            placeholder="Birmingham, UK"
          />
          <Field
            label="Salary range"
            value={form.salary_range}
            onChangeText={set('salary_range')}
            placeholder="£24,000 – £28,000"
            hint="Optional, but listings with pay get far more applications."
            style={{ marginBottom: 0 }}
          />
        </View>

        <View style={styles.card}>
          <View style={styles.sectionHead}>
            <View style={styles.sectionIcon}>
              <Ionicons name="mail-outline" size={15} color={colors.accent} />
            </View>
            <Text style={styles.sectionTitle}>Contact details</Text>
          </View>

          <Field
            label="Contact email"
            value={form.contact_email}
            onChangeText={set('contact_email')}
            placeholder="hiring@acme.co.uk"
            keyboardType="email-address"
            autoCapitalize="none"
          />
          <Field
            label="Contact phone"
            value={form.contact_phone}
            onChangeText={set('contact_phone')}
            placeholder="0121 496 0000"
            keyboardType="phone-pad"
            style={{ marginBottom: 0 }}
          />
        </View>

        <Button
          title={
            needsPayment
              ? `Pay £${Number(cap.price).toFixed(2)} & publish role`
              : cap?.paidCredits > 0 && cap?.freeRemaining <= 0
                ? 'Publish role (1 credit)'
                : 'Publish role for free'
          }
          onPress={submit}
          loading={busy}
        />
      </ScrollView>

      <Modal
        visible={categoryOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setCategoryOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setCategoryOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Category</Text>
              <Pressable onPress={() => setCategoryOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.dim} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
              <Pressable
                onPress={() => {
                  setCategoryId(null);
                  setCategoryOpen(false);
                }}
                style={[styles.catOption, categoryId == null && styles.catOptionActive]}
              >
                <View style={styles.catOptionLeft}>
                  <Ionicons
                    name="apps-outline"
                    size={18}
                    color={categoryId == null ? colors.accent : colors.dim}
                  />
                  <Text style={[styles.catOptionText, categoryId == null && styles.catOptionTextActive]}>
                    None / General
                  </Text>
                </View>
                {categoryId == null && (
                  <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                )}
              </Pressable>

              {categories.map((cat) => {
                const active = categoryId === cat.id;
                return (
                  <Pressable
                    key={String(cat.id)}
                    onPress={() => {
                      setCategoryId(cat.id);
                      setCategoryOpen(false);
                    }}
                    style={[styles.catOption, active && styles.catOptionActive]}
                  >
                    <View style={styles.catOptionLeft}>
                      <Ionicons
                        name={getCategoryIcon(cat.name)}
                        size={18}
                        color={active ? colors.accent : colors.dim}
                      />
                      <Text style={[styles.catOptionText, active && styles.catOptionTextActive]}>
                        {cat.name}
                      </Text>
                    </View>
                    {active && (
                      <Ionicons name="checkmark-circle" size={20} color={colors.accent} />
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
      </KeyboardAvoidingView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  card: {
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
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.md,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.lineSoft,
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
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
    marginBottom: spacing.md,
  },
  dropdownActive: {
    borderColor: colors.accent,
    backgroundColor: '#F5F9FF',
  },
  dropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    paddingRight: spacing.sm,
  },
  dropdownText: { fontSize: 14, fontWeight: '600', color: colors.muted },
  dropdownTextActive: { color: colors.accent, fontWeight: '700' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.line,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.textStrong },
  catOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    marginBottom: 4,
  },
  catOptionActive: { backgroundColor: '#EFF6FF' },
  catOptionLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  catOptionText: { fontSize: 15, fontWeight: '500', color: colors.text },
  catOptionTextActive: { color: colors.accent, fontWeight: '700' },
});
