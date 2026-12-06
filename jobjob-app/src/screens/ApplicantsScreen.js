import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import { Empty, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { colors, layout, radius, shadow, spacing } from '../theme';

export default function ApplicantsScreen({ route }) {
  const { job } = route.params;
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get(`/employer/jobs/${job.id}/applications`);
      setApps(data);
    } catch (err) {
      setError(apiError(err, 'Could not load applicants.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [job.id]);

  useEffect(() => {
    load();
  }, [load]);

  const asArray = (v) => (Array.isArray(v) ? v : []);

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : apps}
        keyExtractor={(item) => String(item.id)}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.jobTitle} numberOfLines={2}>
              {job.title}
            </Text>
            <Text style={styles.count}>
              {apps.length} {apps.length === 1 ? 'applicant' : 'applicants'}
            </Text>
            <Banner text={error} tone="error" />
          </View>
        }
        renderItem={({ item }) => {
          const initials = (item.candidate_name || item.full_name || 'C')
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0].toUpperCase())
            .join('');
          const skills = asArray(item.cv?.skills || item.skills);

          return (
            <Pressable
              onPress={() => setSelected(item)}
              style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
            >
              <View style={styles.cardTop}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.candidate_name || item.full_name}</Text>
                  <Text style={styles.email}>{item.candidate_email || item.email}</Text>
                  {!!(item.cv?.location || item.location) && (
                    <View style={styles.metaRow}>
                      <Ionicons name="location-outline" size={12} color={colors.dim} />
                      <Text style={styles.metaText}>{item.cv?.location || item.location}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.viewBtn}>
                  <Text style={styles.viewBtnText}>View CV</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.accent} />
                </View>
              </View>

              {!!item.cover_note && (
                <Text style={styles.note} numberOfLines={2}>
                  “{item.cover_note}”
                </Text>
              )}

              {skills.length > 0 && (
                <View style={styles.skillsRow}>
                  {skills.slice(0, 4).map((s, i) => (
                    <View key={i} style={styles.skillPill}>
                      <Text style={styles.skillText}>{s}</Text>
                    </View>
                  ))}
                  {skills.length > 4 && (
                    <Text style={styles.moreSkills}>+{skills.length - 4}</Text>
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          ) : (
            <Empty
              icon="people-outline"
              title="No applications yet"
              body="When candidates apply for this role, their profile and CV will appear here."
            />
          )
        }
        contentContainerStyle={[layout.centered, { paddingBottom: spacing.xl }]}
      />

      <Modal
        visible={!!selected}
        animationType="slide"
        transparent
        onRequestClose={() => setSelected(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelected(null)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {selected?.candidate_name || selected?.full_name || 'Candidate CV'}
                </Text>
                <Text style={styles.modalSub}>
                  {selected?.candidate_email || selected?.email}
                </Text>
              </View>
              <Pressable onPress={() => setSelected(null)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.dim} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
              {!!selected?.cover_note && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Cover Note</Text>
                  <Text style={styles.cvBody}>{selected.cover_note}</Text>
                </View>
              )}

              {!!(selected?.cv?.location || selected?.cv?.phone) && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Contact</Text>
                  {!!selected?.cv?.location && (
                    <Text style={styles.cvBody}>Location: {selected.cv.location}</Text>
                  )}
                  {!!selected?.cv?.phone && (
                    <Text style={styles.cvBody}>Phone: {selected.cv.phone}</Text>
                  )}
                </View>
              )}

              {!!selected?.cv?.summary && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Professional Summary</Text>
                  <Text style={styles.cvBody}>{selected.cv.summary}</Text>
                </View>
              )}

              {asArray(selected?.cv?.experience).length > 0 && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Work Experience</Text>
                  {asArray(selected.cv.experience).map((exp, idx) => (
                    <View key={idx} style={styles.cvItem}>
                      <Text style={styles.cvItemTitle}>{exp.role}</Text>
                      <Text style={styles.cvItemSub}>
                        {exp.company} {(exp.start || exp.end) ? `• ${exp.start || ''} – ${exp.end || ''}` : ''}
                      </Text>
                      {!!exp.detail && <Text style={styles.cvBody}>{exp.detail}</Text>}
                    </View>
                  ))}
                </View>
              )}

              {asArray(selected?.cv?.education).length > 0 && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Education</Text>
                  {asArray(selected.cv.education).map((edu, idx) => (
                    <View key={idx} style={styles.cvItem}>
                      <Text style={styles.cvItemTitle}>{edu.qualification}</Text>
                      <Text style={styles.cvItemSub}>
                        {edu.institution} {(edu.start || edu.end) ? `• ${edu.start || ''} – ${edu.end || ''}` : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {asArray(selected?.cv?.skills).length > 0 && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Skills</Text>
                  <View style={styles.skillsRow}>
                    {asArray(selected.cv.skills).map((s, idx) => (
                      <View key={idx} style={styles.skillPill}>
                        <Text style={styles.skillText}>{s}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xs },
  jobTitle: { fontSize: 18, fontWeight: '800', color: colors.textStrong },
  count: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 4,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    ...shadow,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.gold, fontSize: 15, fontWeight: '800' },
  name: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  email: { fontSize: 12.5, color: colors.muted, marginTop: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 3 },
  metaText: { fontSize: 12, color: colors.dim },
  viewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  viewBtnText: { fontSize: 12, fontWeight: '700', color: colors.accent },
  note: {
    fontSize: 13,
    color: colors.dim,
    fontStyle: 'italic',
    marginTop: spacing.sm,
    lineHeight: 18,
  },
  skillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm, alignItems: 'center' },
  skillPill: {
    backgroundColor: '#EEF2F9',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  skillText: { fontSize: 11.5, fontWeight: '600', color: colors.dim },
  moreSkills: { fontSize: 11.5, fontWeight: '700', color: colors.muted },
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
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.lineSoft,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.textStrong },
  modalSub: { fontSize: 13, color: colors.muted, marginTop: 2 },
  cvSection: { marginBottom: spacing.md },
  cvLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 4,
  },
  cvBody: { fontSize: 13.5, color: colors.text, lineHeight: 20 },
  cvItem: {
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginTop: 6,
  },
  cvItemTitle: { fontSize: 14, fontWeight: '700', color: colors.textStrong },
  cvItemSub: { fontSize: 12, color: colors.accent, fontWeight: '600', marginTop: 2, marginBottom: 4 },
});
