import React from 'react';
import { FlatList, RefreshControl } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import JobCard from '../../components/JobCard';
import { Banner, Button, Empty, Loading, Pill } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { statusOf } from '../../utils/candidate';
import { formatDate } from '../../utils/format';
import { colors, layout } from '../../theme';

const fetchApplications = async () => (await api.get('/cv/applications')).data;

export default function AppliedScreen({ navigation }) {
  const { data, loading, refreshing, error, refresh } = useRemoteList(fetchApplications, {
    errorText: 'Could not load your applications.',
  });

  return (
    <ScreenBackground>
      <FlatList
        data={data || []}
        keyExtractor={(item) => String(item.id)}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.navy} />}
        ListHeaderComponent={error ? <Banner text={error} tone="danger" /> : null}
        renderItem={({ item }) => {
          const status = statusOf(item.status);
          return (
            <JobCard
              job={item}
              pill={<Pill label={status.candidate} tone={status.tone} />}
              foot={`Applied ${formatDate(item.applied_at)}`}
              onPress={() => navigation.navigate('JobDetail', { jobId: item.job_id })}
            />
          );
        }}
        ListEmptyComponent={
          loading ? (
            <Loading />
          ) : error ? null : (
            <Empty
              icon="paper-plane-outline"
              title="No applications yet"
              body="When you apply for a role, you can follow its progress here."
              action={<Button title="Browse jobs" onPress={() => navigation.navigate('Jobs')} />}
            />
          )
        }
        contentContainerStyle={layout.content}
      />
    </ScreenBackground>
  );
}
