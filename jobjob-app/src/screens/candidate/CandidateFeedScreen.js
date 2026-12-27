import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, StyleSheet, RefreshControl } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import SponsorBanner from '../../components/SponsorBanner';
import JobCard from '../../components/JobCard';
import Sheet from '../../components/Sheet';
import CategoryPicker from '../../components/CategoryPicker';
import {
  Banner,
  Button,
  ChoiceChips,
  Empty,
  Field,
  IconButton,
  ListCount,
  Loading,
  SearchBox,
} from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { remember } from '../../utils/recordCache';
import { plural, timeAgo } from '../../utils/format';
import { colors, layout, radius, spacing } from '../../theme';

const JOB_TYPES = ['All', 'Full-time', 'Part-time', 'Contract', 'Remote'].map((t) => ({ id: t, label: t }));
const SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'title', label: 'Title A–Z' },
];
const NO_FILTERS = { location: '', type: 'All', sort: 'newest' };

const listedAt = (job) => job.listed_at || job.created_at;

export default function CandidateFeedScreen({ navigation }) {
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState(null);
  const [filters, setFilters] = useState(NO_FILTERS);
  // The sheet edits a draft, so closing it without applying changes nothing.
  const [draft, setDraft] = useState(null);

  const term = search.trim();
  const fetchJobs = useCallback(
    async () =>
      (
        await api.get('/jobs', {
          params: { category_id: categoryId || undefined, search: term || undefined, limit: 100 },
        })
      ).data,
    [categoryId, term]
  );
  const { data, loading, refreshing, error, refresh } = useRemoteList(fetchJobs, {
    errorText: 'Could not load roles.',
    delay: term ? 350 : 0,
  });

  const jobs = useMemo(() => {
    const town = filters.location.trim().toLowerCase();
    const type = filters.type === 'All' ? '' : filters.type.toLowerCase();
    const list = (data || []).filter(
      (j) =>
        (!town || (j.location || '').toLowerCase().includes(town)) &&
        // Roles have no type field, so look for it in the advert's own words.
        (!type || `${j.title} ${j.location} ${j.description}`.toLowerCase().includes(type))
    );
    return filters.sort === 'title'
      ? list.sort((a, b) => a.title.localeCompare(b.title))
      : list.sort((a, b) => new Date(listedAt(b)) - new Date(listedAt(a)));
  }, [data, filters]);

  const filterCount =
    (filters.location.trim() ? 1 : 0) + (filters.type !== 'All' ? 1 : 0) + (filters.sort !== 'newest' ? 1 : 0);
  const filtered = Boolean(categoryId || term || filterCount);

  const clearAll = () => {
    setCategoryId(null);
    setSearch('');
    setFilters(NO_FILTERS);
  };

  const openJob = (job) => {
    remember('job', job.id, job);
    navigation.navigate('JobDetail', { jobId: job.id });
  };

  const setDraftField = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : jobs}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <SponsorBanner audience="candidate" />
            <View style={styles.searchRow}>
              <SearchBox
                value={search}
                onChangeText={setSearch}
                placeholder="Job title, town or company"
                style={{ flex: 1 }}
              />
              <View>
                <IconButton
                  icon="options-outline"
                  label={filterCount ? `Filters, ${filterCount} on` : 'Filters'}
                  color={colors.textStrong}
                  onPress={() => setDraft(filters)}
                  style={styles.filterBtn}
                />
                {filterCount > 0 && (
                  <View style={styles.badge} pointerEvents="none">
                    <Text style={styles.badgeText}>{filterCount}</Text>
                  </View>
                )}
              </View>
            </View>
            <CategoryPicker value={categoryId} onChange={setCategoryId} emptyLabel="All categories" />
            <Banner text={error} tone="danger" />
            {!loading && (
              <ListCount
                text={plural(jobs.length, 'role')}
                action={filtered ? { label: 'Clear filters', onPress: clearAll } : null}
              />
            )}
          </View>
        }
        renderItem={({ item }) => (
          <JobCard job={item} foot={timeAgo(listedAt(item))} onPress={() => openJob(item)} />
        )}
        ListEmptyComponent={
          loading ? (
            <Loading text="Finding roles…" />
          ) : error ? null : filtered ? (
            <Empty
              icon="search-outline"
              title="No roles match"
              body="Try another town or a broader search."
              action={<Button title="Clear filters" onPress={clearAll} variant="ghost" />}
            />
          ) : (
            <Empty
              icon="briefcase-outline"
              title="No roles posted yet"
              body="New roles show up here as soon as an employer posts one. Pull down to refresh."
            />
          )
        }
        contentContainerStyle={layout.content}
      />

      <Sheet
        visible={Boolean(draft)}
        title="Filters"
        onClose={() => setDraft(null)}
        footer={
          <>
            <Button title="Reset" variant="ghost" onPress={() => setDraft(NO_FILTERS)} style={{ flex: 1 }} />
            <Button
              title="Show roles"
              onPress={() => {
                setFilters(draft);
                setDraft(null);
              }}
              style={{ flex: 2 }}
            />
          </>
        }
      >
        <Field
          label="Town"
          value={draft?.location}
          onChangeText={setDraftField('location')}
          placeholder="Manchester"
          autoCorrect={false}
        />
        <View>
          <Text style={styles.label}>Job type</Text>
          <ChoiceChips options={JOB_TYPES} value={draft?.type} onChange={setDraftField('type')} />
        </View>
        <View>
          <Text style={styles.label}>Sort by</Text>
          <ChoiceChips options={SORTS} value={draft?.sort} onChange={setDraftField('sort')} />
        </View>
      </Sheet>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  searchRow: { flexDirection: 'row', gap: spacing.sm },
  filterBtn: {
    width: 50,
    height: 50,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  label: { fontSize: 13.5, fontWeight: '600', color: colors.dim, marginBottom: 8 },
});
