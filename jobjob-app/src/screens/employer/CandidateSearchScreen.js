import React, { useCallback, useState } from 'react';
import { View, FlatList, RefreshControl } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import CandidateCard from '../../components/CandidateCard';
import { Banner, Empty, ListCount, Loading, SearchBox } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { toCandidate } from '../../utils/candidate';
import { remember } from '../../utils/recordCache';
import { plural } from '../../utils/format';
import { colors, layout, spacing } from '../../theme';

export default function CandidateSearchScreen({ navigation }) {
  const [search, setSearch] = useState('');
  const [location, setLocation] = useState('');
  const term = search.trim();
  const town = location.trim();

  const fetchCandidates = useCallback(
    async () =>
      (
        await api.get('/employer/candidates', {
          params: { search: term || undefined, location: town || undefined },
        })
      ).data.map(toCandidate),
    [term, town]
  );
  const { data, loading, refreshing, error, refresh } = useRemoteList(fetchCandidates, {
    errorText: 'Could not search candidates.',
    delay: term || town ? 350 : 0,
  });

  const open = (c) => {
    remember('candidate', c.candidateId, c);
    navigation.navigate('Candidate', { candidateId: c.candidateId });
  };

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : data || []}
        keyExtractor={(c) => String(c.candidateId)}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <SearchBox value={search} onChangeText={setSearch} placeholder="Skill, job title or name" />
            <SearchBox icon="location-outline" value={location} onChangeText={setLocation} placeholder="Town or city" />
            <Banner text={error} tone="danger" />
            {!loading && !!data && <ListCount text={plural(data.length, 'candidate')} />}
          </View>
        }
        renderItem={({ item }) => <CandidateCard candidate={item} onPress={() => open(item)} />}
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error ? null : (
            <Empty
              icon="search-outline"
              title="No candidates found"
              body={
                term || town
                  ? 'Try another skill, job title or town.'
                  : 'Candidates appear here once they choose to let employers find their CV.'
              }
            />
          )
        }
        contentContainerStyle={layout.content}
      />
    </ScreenBackground>
  );
}
