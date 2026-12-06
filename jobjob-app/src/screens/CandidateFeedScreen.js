import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  Pressable,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
  Platform,
  Modal,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import SponsorBanner from '../components/SponsorBanner';
import JobCard from '../components/JobCard';
import { Empty, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { colors, layout, radius, spacing } from '../theme';

const JOB_TYPES = ['All', 'Full-time', 'Part-time', 'Contract', 'Remote'];
const SORT_OPTIONS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'title', label: 'Title (A–Z)' },
];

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

export default function CandidateFeedScreen({ navigation }) {
  const [categories, setCategories] = useState([]);
  const [categoryId, setCategoryId] = useState(null);
  const [search, setSearch] = useState('');
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Category dropdown modal state
  const [categoryOpen, setCategoryOpen] = useState(false);

  // Advanced filter modal state
  const [filterOpen, setFilterOpen] = useState(false);
  const [locationFilter, setLocationFilter] = useState('');
  const [jobType, setJobType] = useState('All');
  const [sortBy, setSortBy] = useState('newest');

  // Draft state inside modal
  const [draftLocation, setDraftLocation] = useState('');
  const [draftJobType, setDraftJobType] = useState('All');
  const [draftSortBy, setDraftSortBy] = useState('newest');

  useEffect(() => {
    api
      .get('/categories')
      .then((res) => setCategories(res.data))
      .catch(() => {});
  }, []);

  const loadJobs = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/jobs', {
        params: {
          category_id: categoryId || undefined,
          search: search.trim() || undefined,
        },
      });
      setJobs(data);
    } catch (err) {
      setError(apiError(err, 'Could not load roles.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [categoryId, search]);

  // Debounced so typing in search does not hammer the API.
  useEffect(() => {
    setLoading(true);
    const t = setTimeout(loadJobs, search ? 350 : 0);
    return () => clearTimeout(t);
  }, [loadJobs, search]);

  const activeFilterCount =
    (locationFilter.trim() ? 1 : 0) + (jobType !== 'All' ? 1 : 0) + (sortBy !== 'newest' ? 1 : 0);

  const filtered = Boolean(categoryId) || Boolean(search.trim()) || activeFilterCount > 0;

  const visibleJobs = useMemo(() => {
    let list = [...jobs];
    if (locationFilter.trim()) {
      const q = locationFilter.trim().toLowerCase();
      list = list.filter((j) => (j.location || '').toLowerCase().includes(q));
    }
    if (jobType !== 'All') {
      const t = jobType.toLowerCase();
      list = list.filter(
        (j) =>
          (j.job_type || j.type || '').toLowerCase().includes(t) ||
          (j.description || '').toLowerCase().includes(t) ||
          (j.title || '').toLowerCase().includes(t)
      );
    }
    if (sortBy === 'title') {
      list.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else {
      list.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    }
    return list;
  }, [jobs, locationFilter, jobType, sortBy]);

  const clearFilters = () => {
    setCategoryId(null);
    setSearch('');
    setLocationFilter('');
    setJobType('All');
    setSortBy('newest');
  };

  const openFilters = () => {
    setDraftLocation(locationFilter);
    setDraftJobType(jobType);
    setDraftSortBy(sortBy);
    setFilterOpen(true);
  };

  const applyFilters = () => {
    setLocationFilter(draftLocation);
    setJobType(draftJobType);
    setSortBy(draftSortBy);
    setFilterOpen(false);
  };

  const resetDraftFilters = () => {
    setDraftLocation('');
    setDraftJobType('All');
    setDraftSortBy('newest');
  };

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : visibleJobs}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadJobs();
            }}
            tintColor={colors.accent}
          />
        }
        ListHeaderComponent={
          <View>
            <SponsorBanner audience="candidate" />

            <View style={styles.searchWrap}>
              <View style={styles.searchRow}>
                <View style={styles.searchBox}>
                  <Ionicons name="search-outline" size={18} color={colors.muted} />
                  <TextInput
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Search roles, towns or companies"
                    placeholderTextColor={colors.muted}
                    style={styles.searchInput}
                    returnKeyType="search"
                    autoCorrect={false}
                  />
                  {!!search && (
                    <Pressable
                      onPress={() => setSearch('')}
                      hitSlop={10}
                      accessibilityRole="button"
                      accessibilityLabel="Clear search"
                      style={styles.clearBtn}
                    >
                      <Ionicons name="close-circle" size={18} color={colors.muted} />
                    </Pressable>
                  )}
                </View>

                <Pressable
                  onPress={openFilters}
                  accessibilityRole="button"
                  accessibilityLabel="Open filters"
                  style={({ pressed }) => [
                    styles.filterBtn,
                    activeFilterCount > 0 && styles.filterBtnActive,
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Ionicons
                    name="options-outline"
                    size={20}
                    color={activeFilterCount > 0 ? '#FFFFFF' : colors.textStrong}
                  />
                  {activeFilterCount > 0 && (
                    <View style={styles.filterBadge}>
                      <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
                    </View>
                  )}
                </Pressable>
              </View>
            </View>

            {categories.length > 0 && (
              <View style={styles.categoryWrap}>
                <Pressable
                  onPress={() => setCategoryOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Select category"
                  style={({ pressed }) => [
                    styles.categoryDropdown,
                    categoryId != null && styles.categoryDropdownActive,
                    pressed && { opacity: 0.88 },
                  ]}
                >
                  <View style={styles.categoryDropdownLeft}>
                    <Ionicons
                      name={
                        categoryId != null
                          ? getCategoryIcon(
                              categories.find((c) => c.id === categoryId)?.name || ''
                            )
                          : 'apps-outline'
                      }
                      size={17}
                      color={categoryId != null ? colors.accent : colors.dim}
                    />
                    <Text
                      style={[
                        styles.categoryDropdownText,
                        categoryId != null && styles.categoryDropdownTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {categoryId != null
                        ? categories.find((c) => c.id === categoryId)?.name || 'Category'
                        : 'All Categories'}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-down"
                    size={18}
                    color={categoryId != null ? colors.accent : colors.muted}
                  />
                </Pressable>
              </View>
            )}

            <Banner text={error} tone="error" />

            {!loading && (
              <View style={styles.countRow}>
                <Text style={styles.count}>
                  {visibleJobs.length} {visibleJobs.length === 1 ? 'role' : 'roles'} available
                </Text>
                {filtered && (
                  <Pressable onPress={clearFilters} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.clearLink}>Clear filters</Text>
                  </Pressable>
                )}
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <JobCard job={item} onPress={() => navigation.navigate('JobDetail', { job: item })} />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.accent} />
              <Text style={styles.loadingText}>Finding roles…</Text>
            </View>
          ) : (
            <Empty
              icon="search-outline"
              title={filtered ? 'No roles match your filters' : 'No roles posted yet'}
              body={
                filtered
                  ? 'Try a different town, or clear the filters to see everything available.'
                  : 'New roles appear here the moment an employer posts one. Pull down to refresh.'
              }
              action={
                filtered ? (
                  <Pressable
                    onPress={clearFilters}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.emptyBtn, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={styles.emptyBtnText}>Clear filters</Text>
                  </Pressable>
                ) : null
              }
            />
          )
        }
        contentContainerStyle={[layout.centered, { paddingBottom: spacing.xl }]}
      />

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
                  <Text
                    style={[
                      styles.catOptionText,
                      categoryId == null && styles.catOptionTextActive,
                    ]}
                  >
                    All Categories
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

      <Modal
        visible={filterOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setFilterOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setFilterOpen(false)}>
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filter & Sort</Text>
              <Pressable onPress={() => setFilterOpen(false)} hitSlop={10}>
                <Ionicons name="close" size={22} color={colors.dim} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 400 }}>
              <Text style={styles.filterLabel}>Town or Location</Text>
              <View style={styles.modalInputWrap}>
                <Ionicons name="location-outline" size={16} color={colors.muted} />
                <TextInput
                  value={draftLocation}
                  onChangeText={setDraftLocation}
                  placeholder="e.g. London, Manchester, Remote"
                  placeholderTextColor={colors.muted}
                  style={styles.modalInput}
                  autoCorrect={false}
                />
              </View>

              <Text style={styles.filterLabel}>Job Type</Text>
              <View style={styles.pillWrap}>
                {JOB_TYPES.map((type) => {
                  const active = draftJobType === type;
                  return (
                    <Pressable
                      key={type}
                      onPress={() => setDraftJobType(type)}
                      style={[styles.modalPill, active && styles.modalPillActive]}
                    >
                      <Text style={[styles.modalPillText, active && styles.modalPillTextActive]}>
                        {type}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.filterLabel}>Sort By</Text>
              <View style={styles.pillWrap}>
                {SORT_OPTIONS.map((opt) => {
                  const active = draftSortBy === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setDraftSortBy(opt.id)}
                      style={[styles.modalPill, active && styles.modalPillActive]}
                    >
                      <Text style={[styles.modalPillText, active && styles.modalPillTextActive]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <Pressable onPress={resetDraftFilters} style={styles.resetBtn}>
                <Text style={styles.resetBtnText}>Reset</Text>
              </Pressable>
              <Pressable onPress={applyFilters} style={styles.applyBtn}>
                <Text style={styles.applyBtnText}>Apply Filters</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  searchWrap: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    minHeight: 46,
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14.5,
    color: colors.text,
    ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }),
  },
  clearBtn: {
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  filterBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  filterBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  filterBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  categoryWrap: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: 2,
  },
  categoryDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  categoryDropdownActive: {
    borderColor: colors.accent,
    backgroundColor: '#F5F9FF',
  },
  categoryDropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flex: 1,
    paddingRight: spacing.sm,
  },
  categoryDropdownText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  categoryDropdownTextActive: {
    color: colors.accent,
    fontWeight: '700',
  },
  catOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 13,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    marginBottom: 4,
  },
  catOptionActive: {
    backgroundColor: '#EFF6FF',
  },
  catOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  catOptionText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.text,
  },
  catOptionTextActive: {
    color: colors.accent,
    fontWeight: '700',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: 2,
  },
  count: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  clearLink: { fontSize: 12, fontWeight: '700', color: colors.accent },
  loading: { paddingVertical: spacing.xl * 2, alignItems: 'center', gap: spacing.sm },
  loadingText: { color: colors.muted, fontSize: 13 },
  emptyBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: 12,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  emptyBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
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
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textStrong,
  },
  filterLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.dim,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  modalInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
  },
  modalInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    paddingVertical: 10,
    ...Platform.select({ web: { outlineStyle: 'none' }, default: {} }),
  },
  pillWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  modalPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  modalPillActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy,
  },
  modalPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.dim,
  },
  modalPillTextActive: {
    color: '#FFFFFF',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  resetBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  resetBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.dim,
  },
  applyBtn: {
    flex: 2,
    paddingVertical: 13,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
  },
  applyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
