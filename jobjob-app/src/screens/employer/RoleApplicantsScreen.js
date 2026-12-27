import React, { useCallback } from 'react';
import { View, Text, FlatList, RefreshControl, StyleSheet } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import CandidateCard from '../../components/CandidateCard';
import { Banner, Empty, ListCount, Loading } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { toCandidate } from '../../utils/candidate';
import { recall, remember } from '../../utils/recordCache';
import { plural } from '../../utils/format';
import { colors, layout } from '../../theme';

export default function RoleApplicantsScreen({ route, navigation }) {
  const { jobId } = route.params;

  const fetchApplicants = useCallback(async () => {
    const known = recall('job', jobId);
    const [job, applicants] = await Promise.all([
      known || api.get(`/jobs/${jobId}`).then((r) => r.data),
      api.get(`/employer/jobs/${jobId}/applications`),
    ]);
    return {
      title: job.title,
      rows: applicants.data.map((row) => ({ ...toCandidate(row), jobTitle: job.title })),
    };
  }, [jobId]);
  const { data, loading, refreshing, error, refresh } = useRemoteList(fetchApplicants, {
    errorText: 'Could not load applicants.',
  });

  const title = data?.title || recall('job', jobId)?.title;

  const open = (c) => {
    remember('applicant', c.applicationId, c);
    navigation.navigate('Applicant', { applicationId: c.applicationId });
  };

  return (
    <ScreenBackground>
      <FlatList
        data={data?.rows || []}
        keyExtractor={(c) => c.applicationId}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={
          <View style={{ gap: 4 }}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Banner text={error} tone="danger" />
            {!!data && <ListCount text={plural(data.rows.length, 'applicant')} />}
          </View>
        }
        renderItem={({ item }) => <CandidateCard candidate={item} onPress={() => open(item)} />}
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error ? null : (
            <Empty
              icon="people-outline"
              title="No applicants yet"
              body="Candidates who apply for this role appear here with their CV."
            />
          )
        }
        contentContainerStyle={layout.content}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', color: colors.textStrong },
});
