import React from 'react';
import { FlatList, RefreshControl } from 'react-native';
import api from '../../api/client';
import useRemoteList from '../../hooks/useRemoteList';
import JobCard from '../../components/JobCard';
import { Banner, Button, Empty, Loading, Pill } from '../../components/UI';
import { ScreenBackground } from '../../components/Brand';
import { statusOf } from '../../utils/candidate';
import { formatDate, formatDay, formatTime } from '../../utils/format';
import { colors, layout } from '../../theme';

/** The interview if one is on, otherwise when they applied. */
function footOf({ status, interview, applied_at: appliedAt }) {
  if (status !== 'interview' || !['invited', 'accepted'].includes(interview?.state)) return `Applied ${formatDate(appliedAt)}`;
  const at = new Date(interview.starts_at);
  return `Interview ${formatDay(at)}, ${formatTime(at)}`;
}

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
              foot={footOf(item)}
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
