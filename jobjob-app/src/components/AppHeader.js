import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './UI';
import { Wordmark } from './Brand';
import { colors, TOUCH } from '../theme';

/**
 * The one header, shared by every stack and tab screen.
 *
 * The first tab is home and shows the wordmark. Everything else shows a back
 * arrow: stack screens return to the previous screen, tabs return home. A screen
 * can put one IconButton on the right with `headerRight`.
 */
export default function AppHeader({ navigation, options, isHome = false }) {
  const { top } = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingTop: top }]}>
      <View style={styles.row}>
        <View style={styles.side}>
          {!isHome && (
            <IconButton
              icon="arrow-back"
              label="Go back"
              color={colors.onNavy}
              onPress={() => navigation.goBack()}
            />
          )}
        </View>
        {isHome ? (
          <Wordmark />
        ) : (
          <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
            {options.title}
          </Text>
        )}
        <View style={styles.side}>{options.headerRight?.()}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.navy },
  row: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 6 },
  side: { width: TOUCH },
  title: { flex: 1, textAlign: 'center', color: colors.onNavy, fontSize: 17, fontWeight: '700' },
});
