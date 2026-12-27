import React, { useMemo } from 'react';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AppHeader from '../components/AppHeader';
import { useSession } from '../session/SessionContext';
import { linkingFor } from './linking';
import { navigationRef } from './ref';
import { CandidateTabs, EmployerTabs } from './Tabs';
import { colors } from '../theme';

import AuthScreen from '../screens/auth/AuthScreen';
import ChatScreen from '../screens/shared/ChatScreen';
import JobDetailScreen from '../screens/candidate/JobDetailScreen';
import CVBuilderScreen from '../screens/candidate/CVBuilderScreen';
import PostJobScreen from '../screens/employer/PostJobScreen';
import RoleApplicantsScreen from '../screens/employer/RoleApplicantsScreen';
import CandidateProfileScreen from '../screens/employer/CandidateProfileScreen';

const Stack = createNativeStackNavigator();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, primary: colors.accent, text: colors.text },
};

const screenOptions = {
  header: (props) => <AppHeader {...props} />,
  contentStyle: { backgroundColor: colors.bg },
};

const noHeader = { headerShown: false, title: 'JOBJOB' };

export default function RootNavigator({ onReady }) {
  const { user } = useSession();
  const role = user?.role;
  const linking = useMemo(() => linkingFor(role), [role]);

  // Keyed by role: signing in or out starts from a clean navigation history.
  return (
    <NavigationContainer ref={navigationRef} onReady={onReady} key={role || 'guest'} linking={linking} theme={theme}>
      <Stack.Navigator screenOptions={screenOptions}>
        {!user && <Stack.Screen name="Auth" component={AuthScreen} options={noHeader} />}

        {role === 'candidate' && (
          <>
            <Stack.Screen name="Home" component={CandidateTabs} options={noHeader} />
            <Stack.Screen name="JobDetail" component={JobDetailScreen} options={{ title: 'Role details' }} />
            <Stack.Screen name="CVBuilder" component={CVBuilderScreen} options={{ title: 'Build your CV' }} />
          </>
        )}

        {!!user && role !== 'candidate' && (
          <>
            <Stack.Screen name="Home" component={EmployerTabs} options={noHeader} />
            <Stack.Screen name="PostJob" component={PostJobScreen} options={{ title: 'Post a role' }} />
            <Stack.Screen name="RoleApplicants" component={RoleApplicantsScreen} options={{ title: 'Applicants' }} />
            <Stack.Screen name="Applicant" component={CandidateProfileScreen} options={{ title: 'Applicant' }} />
            <Stack.Screen name="Candidate" component={CandidateProfileScreen} options={{ title: 'Candidate' }} />
          </>
        )}

        {!!user && <Stack.Screen name="Chat" component={ChatScreen} options={{ title: 'Conversation' }} />}
      </Stack.Navigator>
    </NavigationContainer>
  );
}
