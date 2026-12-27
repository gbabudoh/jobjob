import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { STATUSES, statusOf } from '../utils/candidate';
import { colors } from '../theme';

const STEPS = [
  { id: 'pending', label: 'Applied' },
  { id: 'reviewed', label: 'Reviewed' },
  { id: 'shortlisted', label: 'Shortlist' },
  { id: 'interview', label: 'Interview' },
];
const rank = (id) => STATUSES.findIndex((s) => s.id === id);
const isOver = (status) => status === 'hired' || status === 'rejected';

/** After an outcome, only steps that really happened count as done. */
function isDone(step, status, reached) {
  if (!isOver(status)) return rank(step) <= rank(status);
  if (step === 'shortlisted') return reached.includes('shortlisted') || reached.includes('interview');
  return step === 'interview' ? reached.includes('interview') : true;
}

/** Applied > Reviewed > Shortlist > Interview > Outcome. Same for both sides. */
export default function Journey({ status, reached = [] }) {
  const over = isOver(status);
  const steps = [
    ...STEPS.map((s) => ({ ...s, done: isDone(s.id, status, reached), current: s.id === status })),
    { id: 'outcome', label: over ? statusOf(status).candidate : 'Outcome', done: over, current: over },
  ];
  const at = steps.findIndex((s) => s.current);

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`Progress: ${steps[at]?.label}, step ${at + 1} of ${steps.length}`}
    >
      {steps.map((s, i) => {
        const lost = s.current && status === 'rejected';
        return (
          <View key={s.id} style={styles.step}>
            {i > 0 && <View style={[styles.line, s.done && steps[i - 1].done && styles.lineDone]} />}
            <View style={[styles.dot, s.done && styles.dotDone, s.current && styles.dotNow, lost && styles.dotLost]}>
              {s.done && <Ionicons name={lost ? 'close' : 'checkmark'} size={14} color={colors.onNavy} />}
            </View>
            <Text style={[styles.label, s.done && styles.labelDone, s.current && styles.labelNow]} numberOfLines={2}>
              {s.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const DOT = 24;

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  // From the edge of the previous dot to the edge of this one.
  line: {
    position: 'absolute',
    top: DOT / 2 - 1,
    left: '-50%',
    right: '50%',
    marginHorizontal: DOT / 2,
    height: 2,
    backgroundColor: colors.line,
  },
  lineDone: { backgroundColor: colors.success },
  dot: {
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2,
    borderWidth: 2,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotDone: { backgroundColor: colors.success, borderColor: colors.success },
  dotNow: { backgroundColor: colors.accent, borderColor: colors.accent },
  dotLost: { backgroundColor: colors.muted, borderColor: colors.muted },
  label: { fontSize: 11.5, lineHeight: 15, color: colors.muted, textAlign: 'center' },
  labelDone: { color: colors.dim },
  labelNow: { color: colors.textStrong, fontWeight: '700' },
});
