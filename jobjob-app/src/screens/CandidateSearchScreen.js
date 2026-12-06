import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Modal,
  ScrollView,
  RefreshControl,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import { Empty, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { colors, layout, radius, shadow, spacing } from '../theme';

export default function CandidateSearchScreen() {
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/employer/candidates', {
        params: {
          search: search.trim() || undefined,
          location: location.trim() || undefined,
        },
      });
      setCandidates(data);
    } catch (err) {
      setError(apiError(err, 'Could not search candidates.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, location]);

  useEffect(() => {
    setLoading(true);
    const t = setTimeout(load, search || location ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, search, location]);

  const asArray = (v) => (Array.isArray(v) ? v : []);

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : candidates}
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
          <View style={styles.searchWrap}>
            <View style={styles.searchBox}>
              <Ionicons name="search-outline" size={18} color={colors.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search skills, job titles or name"
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                autoCorrect={false}
              />
              {!!search && (
                <Pressable onPress={() => setSearch('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Pressable>
              )}
            </View>

            <View style={[styles.searchBox, { marginTop: spacing.xs }]}>
              <Ionicons name="location-outline" size={18} color={colors.muted} />
              <TextInput
                value={location}
                onChangeText={setLocation}
                placeholder="Filter by town or city (optional)"
                placeholderTextColor={colors.muted}
                style={styles.searchInput}
                autoCorrect={false}
              />
              {!!location && (
                <Pressable onPress={() => setLocation('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.muted} />
                </Pressable>
              )}
            </View>

            <Banner text={error} tone="error" />

            {!loading && (
              <Text style={styles.count}>
                {candidates.length} {candidates.length === 1 ? 'candidate' : 'candidates'} found
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => {
          const initials = (item.full_name || 'C')
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0].toUpperCase())
            .join('');
          const skills = asArray(item.skills);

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
                  <Text style={styles.name}>{item.full_name}</Text>
                  {!!item.location && (
                    <View style={styles.metaRow}>
                      <Ionicons name="location-outline" size={12} color={colors.dim} />
                      <Text style={styles.metaText}>{item.location}</Text>
                    </View>
                  )}
                </View>
                <View style={styles.viewBtn}>
                  <Text style={styles.viewBtnText}>View CV</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.accent} />
                </View>
              </View>

              {!!item.summary && (
                <Text style={styles.summary} numberOfLines={2}>
                  {item.summary}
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
              icon="search-outline"
              title="No matching candidates"
              body="Try searching a different skill, keyword, or town."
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
                <Text style={styles.modalTitle}>{selected?.full_name || 'Candidate CV'}</Text>
                <Text style={styles.modalSub}>{selected?.email}</Text>
              </View>
              <Pressable onPress={() => setSelected(null)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.dim} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 500 }}>
              {!!(selected?.location || selected?.phone) && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Contact</Text>
                  {!!selected?.location && (
                    <Text style={styles.cvBody}>Location: {selected.location}</Text>
                  )}
                  {!!selected?.phone && <Text style={styles.cvBody}>Phone: {selected.phone}</Text>}
                </View>
              )}

              {!!selected?.summary && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Professional Summary</Text>
                  <Text style={styles.cvBody}>{selected.summary}</Text>
                </View>
              )}

              {asArray(selected?.experience).length > 0 && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Work Experience</Text>
                  {asArray(selected.experience).map((exp, idx) => (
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

              {asArray(selected?.education).length > 0 && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Education</Text>
                  {asArray(selected.education).map((edu, idx) => (
                    <View key={idx} style={styles.cvItem}>
                      <Text style={styles.cvItemTitle}>{edu.qualification}</Text>
                      <Text style={styles.cvItemSub}>
                        {edu.institution} {(edu.start || edu.end) ? `• ${edu.start || ''} – ${edu.end || ''}` : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {asArray(selected?.skills).length > 0 && (
                <View style={styles.cvSection}>
                  <Text style={styles.cvLabel}>Skills</Text>
                  <View style={styles.skillsRow}>
                    {asArray(selected.skills).map((s, idx) => (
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
  searchWrap: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    ...shadow,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.text,
    ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }),
  },
  count: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: spacing.sm,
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
  summary: { fontSize: 13, color: colors.dim, marginTop: spacing.sm, lineHeight: 18 },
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
