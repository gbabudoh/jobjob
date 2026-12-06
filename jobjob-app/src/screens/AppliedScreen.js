import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import api, { apiError } from '../api/client';
import { Empty, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import { colors, layout, radius, shadow, spacing } from '../theme';

export default function AppliedScreen({ navigation }) {
  const [apps, setApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/cv/applications');
      setApps(data);
    } catch (err) {
      setError(apiError(err, 'Could not load your applications.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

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
            <Banner text={error} tone="error" />
            {!loading && (
              <Text style={styles.count}>
                {apps.length} {apps.length === 1 ? 'application' : 'applications'} sent
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              navigation.navigate('JobDetail', {
                job: {
                  id: item.job_id,
                  title: item.title,
                  company_name: item.company_name,
                  location: item.location,
                  salary_range: item.salary_range,
                  category_name: item.category_name,
                },
              })
            }
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}
          >
            <View style={styles.topRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.company}>{item.company_name || 'Employer'}</Text>
              </View>
              <View style={styles.statusPill}>
                <Ionicons name="checkmark-circle" size={13} color={colors.success} />
                <Text style={styles.statusText}>
                  {item.status === 'pending' || !item.status
                    ? 'Applied'
                    : item.status.charAt(0).toUpperCase() + item.status.slice(1)}
                </Text>
              </View>
            </View>

            <View style={styles.metaRow}>
              {!!item.location && (
                <View style={styles.metaItem}>
                  <Ionicons name="location-outline" size={13} color={colors.dim} />
                  <Text style={styles.meta}>{item.location}</Text>
                </View>
              )}
              {!!item.salary_range && (
                <View style={styles.metaItem}>
                  <Ionicons name="cash-outline" size={13} color={colors.success} />
                  <Text style={[styles.meta, { color: colors.success, fontWeight: '600' }]}>
                    {item.salary_range}
                  </Text>
                </View>
              )}
            </View>

            {!!item.cover_note && (
              <Text style={styles.note} numberOfLines={2}>
                “{item.cover_note}”
              </Text>
            )}

            <Text style={styles.date}>
              Applied {new Date(item.applied_at).toLocaleDateString()}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          ) : (
            <Empty
              icon="checkmark-done-outline"
              title="No applications yet"
              body="Roles you apply for will appear here so you can track your applications."
            />
          )
        }
        contentContainerStyle={[layout.centered, { paddingBottom: spacing.xl }]}
      />
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: 2 },
  count: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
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
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  title: { fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  company: { fontSize: 13, fontWeight: '600', color: colors.accent, marginTop: 2 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  statusText: { fontSize: 11, fontWeight: '700', color: colors.success },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: spacing.sm },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { fontSize: 12.5, color: colors.dim },
  note: {
    fontSize: 12.5,
    color: colors.dim,
    fontStyle: 'italic',
    marginTop: spacing.xs,
    lineHeight: 18,
  },
  date: { fontSize: 11.5, color: colors.muted, marginTop: spacing.sm },
});
