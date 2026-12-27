import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { IconButton } from './UI';
import { colors, radius, spacing } from '../theme';
import { formatDay, formatMonth, formatTime } from '../utils/format';

const DAYS_AHEAD = 364; // the API takes up to a year
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Half-hour slots, as [first, last] half hours of the day. */
const PARTS = [
  { label: 'Morning', from: 14, to: 23 },
  { label: 'Afternoon', from: 24, to: 33 },
  { label: 'Evening', from: 34, to: 41 },
];
const LAST_SLOT = 41;

const slotAt = (day, half) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(half / 2), (half % 2) * 30);
const isPast = (date) => date.getTime() <= Date.now();
const sameDay = (a, b) => Boolean(a && b) && a.toDateString() === b.toDateString();

/** Weeks of a month, Monday first, with null for the blanks around it. */
function weeksOf(month) {
  const y = month.getFullYear();
  const m = month.getMonth();
  const cells = Array((new Date(y, m, 1).getDay() + 6) % 7).fill(null);
  for (let d = 1; d <= new Date(y, m + 1, 0).getDate(); d++) cells.push(new Date(y, m, d));
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

/** A row that shows what was picked and opens to change it. */
function PickRow({ icon, label, value, placeholder, open, onPress, disabled }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value || placeholder}`}
      accessibilityState={{ expanded: open, disabled: Boolean(disabled) }}
      style={[styles.row, open && styles.rowOpen, disabled && styles.rowOff]}
    >
      <Ionicons name={icon} size={20} color={colors.accent} />
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={[styles.rowValue, !value && styles.rowEmpty]} numberOfLines={1}>
        {value || placeholder}
      </Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
    </Pressable>
  );
}

function Calendar({ value, onPick }) {
  const today = new Date();
  const [month, setMonth] = useState(() => value || today);
  const last = new Date(today.getFullYear(), today.getMonth(), today.getDate() + DAYS_AHEAD);
  const index = (d) => d.getFullYear() * 12 + d.getMonth();
  const move = (by) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));

  return (
    <View style={styles.panel}>
      <View style={styles.monthHead}>
        <IconButton
          icon="chevron-back"
          label="Previous month"
          onPress={() => move(-1)}
          disabled={index(month) <= index(today)}
        />
        <Text style={styles.month}>{formatMonth(month)}</Text>
        <IconButton
          icon="chevron-forward"
          label="Next month"
          onPress={() => move(1)}
          disabled={index(month) >= index(last)}
        />
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((d) => (
          <Text key={d} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>
      {weeksOf(month).map((week, i) => (
        <View key={i} style={styles.week}>
          {week.map((day, j) => {
            if (!day) return <View key={j} style={styles.cell} />;
            const off = day > last || isPast(slotAt(day, LAST_SLOT));
            const on = sameDay(day, value);
            return (
              <Pressable
                key={j}
                onPress={() => onPick(day)}
                disabled={off}
                accessibilityRole="button"
                accessibilityLabel={formatDay(day)}
                accessibilityState={{ selected: on, disabled: off }}
                style={styles.cell}
              >
                <View style={[styles.day, sameDay(day, today) && styles.today, on && styles.picked]}>
                  <Text style={[styles.dayText, off && styles.dayOff, on && styles.pickedText]}>{day.getDate()}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Times({ day, value, onPick }) {
  return (
    <View style={[styles.panel, { gap: spacing.md }]}>
      {PARTS.map((part) => {
        const slots = [];
        for (let half = part.from; half <= part.to; half++) {
          const at = slotAt(day, half);
          if (!isPast(at)) slots.push(at);
        }
        if (!slots.length) return null;
        return (
          <View key={part.label} style={{ gap: 6 }}>
            <Text style={styles.part}>{part.label}</Text>
            <View style={styles.slots}>
              {slots.map((at) => {
                const on = value?.getTime() === at.getTime();
                return (
                  <View key={at.getTime()} style={styles.slotCell}>
                    <Pressable
                      onPress={() => onPick(at)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={[styles.slot, on && styles.picked]}
                    >
                      <Text style={[styles.slotText, on && styles.pickedText]}>{formatTime(at)}</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * A day, then a start time. Each part folds away once it is picked.
 * `day` is a Date or null; `time` is the full Date chosen, or null.
 */
export default function DateTimePicker({ day, time, onChange }) {
  const [open, setOpen] = useState('day');
  const toggle = (part) => setOpen(open === part ? null : part);

  function pickDay(next) {
    // Keep the time when only the day changes, unless it has already passed.
    const moved = time && slotAt(next, time.getHours() * 2 + time.getMinutes() / 30);
    const kept = moved && !isPast(moved) ? moved : null;
    onChange(next, kept);
    setOpen(kept ? null : 'time');
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <PickRow
        icon="calendar-outline"
        label="Date"
        value={day && formatDay(day)}
        placeholder="Choose a day"
        open={open === 'day'}
        onPress={() => toggle('day')}
      />
      {open === 'day' && <Calendar value={day} onPick={pickDay} />}
      <PickRow
        icon="time-outline"
        label="Time"
        value={time && formatTime(time)}
        placeholder={day ? 'Choose a time' : 'Pick a day first'}
        open={open === 'time'}
        onPress={() => toggle('time')}
        disabled={!day}
      />
      {open === 'time' && !!day && (
        <Times
          day={day}
          value={time}
          onPick={(at) => {
            onChange(day, at);
            setOpen(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 50,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  rowOpen: { borderColor: colors.accent },
  rowOff: { opacity: 0.55 },
  rowLabel: { fontSize: 15, color: colors.dim, fontWeight: '600' },
  rowValue: { flex: 1, textAlign: 'right', fontSize: 15.5, fontWeight: '700', color: colors.textStrong },
  rowEmpty: { fontWeight: '400', color: colors.muted },

  panel: { padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.raised },
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  month: { fontSize: 16, fontWeight: '700', color: colors.textStrong },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', color: colors.muted, paddingVertical: 6 },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  today: { borderColor: colors.accent },
  dayText: { fontSize: 15.5, fontWeight: '600', color: colors.text },
  dayOff: { color: colors.muted, fontWeight: '400', opacity: 0.55 },
  picked: { backgroundColor: colors.navy, borderColor: colors.navy },
  pickedText: { color: colors.onNavy },

  part: { fontSize: 13, fontWeight: '600', color: colors.dim, paddingHorizontal: 3 },
  slots: { flexDirection: 'row', flexWrap: 'wrap' },
  slotCell: { width: '25%', padding: 3 },
  slot: {
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotText: { fontSize: 15, fontWeight: '600', color: colors.text },
});
