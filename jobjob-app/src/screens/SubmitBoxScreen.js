import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  StyleSheet,
  Linking,
  RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import api, { apiError } from '../api/client';
import SponsorBanner from '../components/SponsorBanner';
import { Empty, Banner } from '../components/UI';
import { ScreenBackground } from '../components/Brand';
import exportCVPdf from '../utils/exportCVPdf';
import { notify } from '../utils/dialog';
import { colors, layout, radius, shadow, spacing } from '../theme';

const asArray = (v) => {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string') {
    try {
      const p = JSON.parse(v);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return [];
};

export default function SubmitBoxScreen({ navigation }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const { data } = await api.get('/employer/submit-box');
      setRows(data);
    } catch (err) {
      setError(apiError(err, 'Could not load your applicants.'));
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

  async function exportPdf(row) {
    try {
      await exportCVPdf(row);
    } catch {
      await notify('Export failed', 'Could not generate the PDF on this device.', {
        tone: 'danger',
      });
    }
  }

  const renderItem = ({ item }) => {
    const open = openId === item.application_id;
    const experience = asArray(item.experience);
    const education = asArray(item.education);
    const skills = asArray(item.skills);

    return (
      <View style={styles.card}>
        <Pressable onPress={() => setOpenId(open ? null : item.application_id)}>
          <View style={styles.cardHead}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(item.candidate_name || '?').trim().charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.candidate_name}</Text>
              <Text style={styles.role} numberOfLines={1}>
                Applied for {item.job_title}
              </Text>
              <Text style={styles.sub}>
                {[item.location, new Date(item.applied_at).toLocaleDateString()]
                  .filter(Boolean)
                  .join(' • ')}
              </Text>
            </View>
            <Text style={styles.chevron}>{open ? '▾' : '▸'}</Text>
          </View>
        </Pressable>

        {open && (
          <View style={styles.detail}>
            {!!item.summary && (
              <Block title="Summary">
                <Text style={styles.body}>{item.summary}</Text>
              </Block>
            )}

            {experience.length > 0 && (
              <Block title="Experience">
                {experience.map((e, i) => (
                  <Text key={`e${i}`} style={styles.body}>
                    • {[e.role, e.company].filter(Boolean).join(' — ')}
                    {e.start || e.end ? ` (${[e.start, e.end].filter(Boolean).join(' – ')})` : ''}
                  </Text>
                ))}
              </Block>
            )}

            {education.length > 0 && (
              <Block title="Education">
                {education.map((e, i) => (
                  <Text key={`d${i}`} style={styles.body}>
                    • {[e.qualification, e.institution].filter(Boolean).join(' — ')}
                  </Text>
                ))}
              </Block>
            )}

            {skills.length > 0 && (
              <Block title="Skills">
                <View style={styles.skillWrap}>
                  {skills.map((s, i) => (
                    <View key={`s${i}`} style={styles.skill}>
                      <Text style={styles.skillText}>{s}</Text>
                    </View>
                  ))}
                </View>
              </Block>
            )}

            <View style={styles.actions}>
              {!!item.phone && (
                <Action label="Call" onPress={() => Linking.openURL(`tel:${item.phone}`)} />
              )}
              <Action
                label="Email"
                onPress={() => Linking.openURL(`mailto:${item.candidate_email}`)}
              />
              <Action label="Export PDF" onPress={() => exportPdf(item)} primary />
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <ScreenBackground>
      <FlatList
        data={loading ? [] : rows}
        keyExtractor={(item) => item.application_id}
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
          <View>
            <SponsorBanner audience="employer" />
            <Banner text={error} tone="error" />
            <View style={styles.quickRow}>
              <Quick label="Advertise a role" onPress={() => navigation.navigate('PostJob')} />
              <Quick label="Manage roles" onPress={() => navigation.navigate('ManageJobs')} />
            </View>
            {!loading && (
              <Text style={styles.count}>
                {rows.length} {rows.length === 1 ? 'application' : 'applications'}
              </Text>
            )}
          </View>
        }
        renderItem={renderItem}
        ListEmptyComponent={
          loading ? null : (
            <Empty
              title="No applications yet"
              body="Advertise a role and candidates who apply will appear here with their full CV."
            />
          )
        }
        contentContainerStyle={[layout.centered, { paddingBottom: spacing.xl }]}
      />
    </ScreenBackground>
  );
}

const Block = ({ title, children }) => (
  <View style={{ marginBottom: spacing.sm }}>
    <Text style={styles.blockTitle}>{title}</Text>
    {children}
  </View>
);

const Action = ({ label, onPress, primary }) => (
  <Pressable onPress={onPress} style={[styles.action, primary && styles.actionPrimary]}>
    <Text style={[styles.actionText, primary && styles.actionTextPrimary]}>{label}</Text>
  </Pressable>
);

const Quick = ({ label, onPress }) => (
  <Pressable onPress={onPress} style={styles.quick}>
    <Text style={styles.quickText}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  quickRow: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, paddingBottom: 0 },
  quick: {
    flex: 1,
    backgroundColor: colors.navy,
    ...shadow,
    borderRadius: radius.sm,
    paddingVertical: 13,
    alignItems: 'center',
  },
  quickText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13.5 },
  count: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.md,
    ...shadow,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: colors.gold, fontWeight: '800', fontSize: 17 },
  name: { fontSize: 15.5, fontWeight: '700', color: colors.text },
  role: { fontSize: 12.5, color: colors.accent, fontWeight: '600', marginTop: 1 },
  sub: { fontSize: 11.5, color: colors.muted, marginTop: 1 },
  chevron: { color: colors.muted, fontSize: 15, paddingHorizontal: 4 },
  detail: { marginTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: spacing.md },
  blockTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 4,
  },
  body: { fontSize: 13, color: colors.text, lineHeight: 19 },
  skillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  skill: { backgroundColor: '#EFF6FF', borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 3 },
  skillText: { color: colors.accent, fontSize: 11.5, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  action: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  actionPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  actionText: { fontSize: 12.5, fontWeight: '700', color: colors.muted },
  actionTextPrimary: { color: '#FFFFFF' },
});
