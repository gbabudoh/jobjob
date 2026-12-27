import React, { useEffect, useState } from 'react';
import { View, FlatList, RefreshControl } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import SponsorBanner from '../../components/SponsorBanner';
import CandidateCard from '../../components/CandidateCard';
import { Banner, Button, ChoiceChips, Empty, Loading } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { STATUSES, toCandidate } from '../../utils/candidate';
import { useBadges } from '../../session/BadgesContext';
import { remember } from '../../utils/recordCache';
import { colors, layout, spacing } from '../../theme';

const fetchBox = async () => (await api.get('/employer/submit-box')).data.map(toCandidate);

/** Every applicant across every role, filtered by where they are up to. */
export default function SubmitBoxScreen({ navigation }) {
  const { data, loading, refreshing, error, refresh } = useRemoteList(fetchBox, {
    errorText: 'Could not load your applicants.',
  });
  const { refresh: refreshBadges } = useBadges();
  useEffect(refreshBadges, [data, refreshBadges]);
  const [filter, setFilter] = useState('all');

  const all = data || [];
  const rows = filter === 'all' ? all : all.filter((c) => c.status === filter);
  const count = (id) => all.filter((c) => c.status === id).length;
  const options = [
    { id: 'all', label: `All ${all.length}` },
    ...STATUSES.map((s) => ({ id: s.id, label: `${s.employer} ${count(s.id)}` })),
  ];

  const open = (c) => {
    remember('applicant', c.applicationId, c);
    navigation.navigate('Applicant', { applicationId: c.applicationId });
  };

  return (
    <ScreenBackground>
      <FlatList
        data={rows}
        keyExtractor={(c) => c.applicationId}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <SponsorBanner audience="employer" />
            <Banner text={error} tone="danger" />
            {all.length > 0 && <ChoiceChips scroll options={options} value={filter} onChange={setFilter} />}
          </View>
        }
        renderItem={({ item }) => <CandidateCard candidate={item} showJob onPress={() => open(item)} />}
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error ? null : all.length ? (
            <Empty icon="funnel-outline" title="Nobody at this stage" />
          ) : (
            <Empty
              icon="file-tray-outline"
              title="No applications yet"
              body="Everyone who applies to your roles lands here with their full CV."
              action={<Button title="Post a role" icon="add" onPress={() => navigation.navigate('PostJob')} />}
            />
          )
        }
        contentContainerStyle={layout.content}
      />
    </ScreenBackground>
  );
}
