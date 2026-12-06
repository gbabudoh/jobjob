import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import api from './src/api/client';
import { getUser, saveUser, clearSession } from './src/utils/session';
import { ScreenBackground, LogoPlate } from './src/components/Brand';
import DialogHost from './src/components/DialogHost';
import { colors } from './src/theme';

import AuthScreen from './src/screens/AuthScreen';
import CandidateFeedScreen from './src/screens/CandidateFeedScreen';
import JobDetailScreen from './src/screens/JobDetailScreen';
import CVBuilderScreen from './src/screens/CVBuilderScreen';
import SubmitBoxScreen from './src/screens/SubmitBoxScreen';
import PostJobScreen from './src/screens/PostJobScreen';
import ManageJobsScreen from './src/screens/ManageJobsScreen';
import AccountScreen from './src/screens/AccountScreen';
import ApplicantsScreen from './src/screens/ApplicantsScreen';
import CandidateSearchScreen from './src/screens/CandidateSearchScreen';
import AppliedScreen from './src/screens/AppliedScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const tabScreenOptions = ({ route }) => ({
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.textStrong,
  headerTitleStyle: { fontWeight: '800', color: colors.textStrong, fontSize: 17 },
  headerTitleAlign: 'center',
  headerShadowVisible: false,
  tabBarActiveTintColor: colors.accent,
  tabBarInactiveTintColor: colors.muted,
  tabBarStyle: {
    backgroundColor: colors.surface,
    borderTopColor: colors.line,
    height: 76,
    paddingBottom: 12,
    paddingTop: 6,
  },
  tabBarItemStyle: {
    paddingVertical: 2,
  },
  tabBarLabel: ({ color, children }) => (
    <Text
      style={{
        color,
        fontSize: 11,
        lineHeight: 16,
        fontWeight: '700',
        paddingBottom: 3,
      }}
      numberOfLines={1}
    >
      {children}
    </Text>
  ),
  tabBarIcon: ({ color, size }) => {
    const icons = {
      Jobs: 'briefcase-outline',
      Applied: 'checkmark-done-outline',
      'My CV': 'document-text-outline',
      'My Roles': 'list-outline',
      SubmitBox: 'file-tray-full-outline',
      'Post Role': 'add-circle-outline',
      Candidates: 'people-outline',
      Account: 'person-outline',
    };
    return <Ionicons name={icons[route.name] || 'ellipse-outline'} size={size} color={color} />;
  },
});

function CandidateTabs({ user, signOut }) {
  return (
    <Tab.Navigator screenOptions={tabScreenOptions}>
      <Tab.Screen
        name="Jobs"
        component={CandidateFeedScreen}
        options={{ headerTitle: () => <LogoPlate size="sm" />, tabBarLabel: 'Jobs' }}
      />
      <Tab.Screen
        name="Applied"
        component={AppliedScreen}
        options={{ title: 'My Applications', tabBarLabel: 'Applied' }}
      />
      <Tab.Screen name="My CV" options={{ title: 'My JOBJOB CV', tabBarLabel: 'My CV' }}>
        {(props) => <CVBuilderScreen {...props} user={user} />}
      </Tab.Screen>
      <Tab.Screen name="Account" options={{ title: 'Account', tabBarLabel: 'Account' }}>
        {(props) => <AccountScreen {...props} user={user} onSignOut={signOut} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

function EmployerTabs({ user, signOut }) {
  return (
    <Tab.Navigator screenOptions={tabScreenOptions}>
      <Tab.Screen
        name="My Roles"
        component={ManageJobsScreen}
        options={{ headerTitle: () => <LogoPlate size="sm" />, tabBarLabel: 'My Roles' }}
      />
      {/*
        Every applicant across every role. The per-role list lives on the
        "Applicants" stack screen, reached from a role in My Roles; this is the
        cross-role inbox the candidate is promised when they apply ("the
        employer can now see your CV in their Submit Box").
        Registered as "SubmitBox", not "Applicants": a tab sharing a name with
        the stack screen would swallow navigate('Applicants', { job }) from
        My Roles, because the nested navigator is searched first.
      */}
      <Tab.Screen
        name="SubmitBox"
        component={SubmitBoxScreen}
        options={{ title: 'Submit Box', tabBarLabel: 'Applicants' }}
      />
      <Tab.Screen name="Post Role" options={{ title: 'Advertise a role', tabBarLabel: 'Post Role' }}>
        {(props) => <PostJobScreen {...props} user={user} />}
      </Tab.Screen>
      <Tab.Screen
        name="Candidates"
        component={CandidateSearchScreen}
        options={{ title: 'Search Candidates', tabBarLabel: 'Candidates' }}
      />
      <Tab.Screen name="Account" options={{ title: 'Account', tabBarLabel: 'Account' }}>
        {(props) => <AccountScreen {...props} user={user} onSignOut={signOut} />}
      </Tab.Screen>
    </Tab.Navigator>
  );
}

const headerStyles = {
  headerStyle: { backgroundColor: colors.surface },
  headerTintColor: colors.textStrong,
  headerTitleStyle: { fontWeight: '800', color: colors.textStrong, fontSize: 17 },
  headerTitleAlign: 'center',
  headerShadowVisible: false,
  headerBackTitleVisible: false,
  contentStyle: { backgroundColor: colors.bg },
};

/**
 * Header shortcut. Rendered as a padded pill so it never sits flush against
 * the screen edge or crowds the centred title on a narrow window.
 */
const HeaderLink = ({ label, icon, onPress }) => (
  <Pressable
    onPress={onPress}
    hitSlop={8}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.6 }]}
  >
    {icon && <Ionicons name={icon} size={16} color={colors.accent} style={{ marginRight: 4 }} />}
    <Text style={styles.headerLink} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  // Boot: restore the cached session, then refresh it against the API so a
  // deleted or changed account cannot keep a stale screen alive.
  useEffect(() => {
    let alive = true;

    (async () => {
      const cached = await getUser();
      if (alive && cached) setUser(cached);

      if (cached) {
        try {
          const { data } = await api.get('/auth/me');
          if (alive) {
            setUser(data.user);
            await saveUser(data.user);
          }
        } catch (err) {
          // 401/404 means the session is gone for good; network errors stay offline-tolerant.
          if ([401, 404].includes(err?.response?.status)) {
            await clearSession();
            if (alive) setUser(null);
          }
        }
      }
      if (alive) setReady(true);
    })();

    return () => {
      alive = false;
    };
  }, []);

  const signOut = useCallback(() => setUser(null), []);

  if (!ready) {
    return (
      <ScreenBackground variant="hero" style={styles.boot}>
        <LogoPlate size="lg" />
        <ActivityIndicator color={colors.accent} style={{ marginTop: 22 }} />
      </ScreenBackground>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <NavigationContainer>
        <Stack.Navigator screenOptions={headerStyles}>
          {!user ? (
            <Stack.Screen name="Auth" options={{ headerShown: false }}>
              {(props) => <AuthScreen {...props} onAuthSuccess={setUser} />}
            </Stack.Screen>
          ) : user.role === 'candidate' ? (
            <>
              <Stack.Screen name="CandidateHome" options={{ headerShown: false }}>
                {() => <CandidateTabs user={user} signOut={signOut} />}
              </Stack.Screen>
              <Stack.Screen
                name="JobDetail"
                component={JobDetailScreen}
                options={{ title: 'Role details' }}
              />
              <Stack.Screen name="CVBuilder" options={{ title: 'My JOBJOB CV' }}>
                {(props) => <CVBuilderScreen {...props} user={user} />}
              </Stack.Screen>
            </>
          ) : (
            <>
              <Stack.Screen name="EmployerHome" options={{ headerShown: false }}>
                {() => <EmployerTabs user={user} signOut={signOut} />}
              </Stack.Screen>
              <Stack.Screen
                name="Applicants"
                component={ApplicantsScreen}
                options={{ title: 'Applicants' }}
              />
              <Stack.Screen name="PostJob" options={{ title: 'Advertise a role' }}>
                {(props) => <PostJobScreen {...props} user={user} />}
              </Stack.Screen>
              <Stack.Screen
                name="ManageJobs"
                component={ManageJobsScreen}
                options={{ title: 'Manage roles' }}
              />
            </>
          )}
        </Stack.Navigator>
      </NavigationContainer>
      <DialogHost />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  boot: { alignItems: 'center', justifyContent: 'center' },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#EEF4FF',
  },
  headerLink: { color: colors.accent, fontWeight: '700', fontSize: 13 },
});
