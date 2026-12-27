import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from '../components/AppHeader';
import { useBadges } from '../session/BadgesContext';
import { colors, radius } from '../theme';

import FeedScreen from '../screens/candidate/CandidateFeedScreen';
import AppliedScreen from '../screens/candidate/AppliedScreen';
import CVBuilderScreen from '../screens/candidate/CVBuilderScreen';
import ManageJobsScreen from '../screens/employer/ManageJobsScreen';
import SubmitBoxScreen from '../screens/employer/SubmitBoxScreen';
import CandidateSearchScreen from '../screens/employer/CandidateSearchScreen';
import InboxScreen from '../screens/shared/InboxScreen';
import AccountScreen from '../screens/shared/AccountScreen';

const Tab = createBottomTabNavigator();

const icon = (name) => ({ color, focused }) => (
  <View style={[styles.icon, focused && styles.iconOn]}>
    <Ionicons name={focused ? name : `${name}-outline`} size={21} color={color} />
  </View>
);

/** Back from any tab goes to the first one; back from there leaves the app. */
function Tabs({ children }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tab.Navigator
      backBehavior="firstRoute"
      screenOptions={{
        header: (props) => <AppHeader {...props} />,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelPosition: 'below-icon',
        tabBarLabelStyle: styles.label,
        tabBarBadgeStyle: styles.badge,
        tabBarStyle: [styles.bar, { height: 68 + bottom, paddingBottom: bottom + 6 }],
      }}
    >
      {children}
    </Tab.Navigator>
  );
}

/** Hidden at zero. */
const badge = (n) => (n > 0 ? (n > 99 ? '99+' : n) : undefined);

const homeHeader = (props) => <AppHeader {...props} isHome />;

export function CandidateTabs() {
  const { unread } = useBadges();
  return (
    <Tabs>
      <Tab.Screen
        name="Jobs"
        component={FeedScreen}
        options={{ title: 'Jobs', header: homeHeader, tabBarIcon: icon('briefcase') }}
      />
      <Tab.Screen
        name="Applied"
        component={AppliedScreen}
        options={{ title: 'My applications', tabBarLabel: 'Applied', tabBarIcon: icon('paper-plane') }}
      />
      <Tab.Screen
        name="Inbox"
        component={InboxScreen}
        options={{ title: 'Inbox', tabBarBadge: badge(unread), tabBarIcon: icon('chatbubbles') }}
      />
      <Tab.Screen
        name="MyCV"
        component={CVBuilderScreen}
        options={{ title: 'My CV', tabBarIcon: icon('document-text') }}
      />
      <Tab.Screen
        name="Account"
        component={AccountScreen}
        options={{ title: 'Account', tabBarIcon: icon('person') }}
      />
    </Tabs>
  );
}

export function EmployerTabs() {
  const { unread, new_applicants: newApplicants } = useBadges();
  return (
    <Tabs>
      <Tab.Screen
        name="Roles"
        component={ManageJobsScreen}
        options={{ title: 'My roles', header: homeHeader, tabBarIcon: icon('briefcase') }}
      />
      <Tab.Screen
        name="SubmitBox"
        component={SubmitBoxScreen}
        options={{
          title: 'Submit Box',
          tabBarLabel: 'Applicants',
          tabBarBadge: badge(newApplicants),
          tabBarIcon: icon('file-tray-full'),
        }}
      />
      <Tab.Screen
        name="Inbox"
        component={InboxScreen}
        options={{ title: 'Inbox', tabBarBadge: badge(unread), tabBarIcon: icon('chatbubbles') }}
      />
      <Tab.Screen
        name="Candidates"
        component={CandidateSearchScreen}
        options={{ title: 'Find candidates', tabBarLabel: 'Candidates', tabBarIcon: icon('people') }}
      />
      <Tab.Screen
        name="Account"
        component={AccountScreen}
        options={{ title: 'Account', tabBarIcon: icon('person') }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: colors.surface, borderTopColor: colors.line, paddingTop: 6 },
  label: { fontSize: 11.5, lineHeight: 17, fontWeight: '600' },
  badge: { backgroundColor: colors.accent, color: '#FFFFFF', fontWeight: '700' },
  icon: { width: 52, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  iconOn: { backgroundColor: colors.brand },
});
