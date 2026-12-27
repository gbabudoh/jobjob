import React, { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import RootNavigator from './src/navigation/RootNavigator';
import { SessionProvider, useSession } from './src/session/SessionContext';
import { BadgesProvider } from './src/session/BadgesContext';
import { PushProvider } from './src/session/PushContext';
import { ScreenBackground, Wordmark } from './src/components/Brand';
import DialogHost from './src/components/DialogHost';
import { colors } from './src/theme';

function Main() {
  const { ready } = useSession();
  const [navReady, setNavReady] = useState(false);
  const onReady = useCallback(() => setNavReady(true), []);
  if (ready) {
    return (
      <PushProvider navReady={navReady}>
        <RootNavigator onReady={onReady} />
      </PushProvider>
    );
  }
  return (
    <ScreenBackground variant="brand" style={styles.boot}>
      <Wordmark size={44} />
      <ActivityIndicator color={colors.brand} />
    </ScreenBackground>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <SessionProvider>
        <BadgesProvider>
          <Main />
        </BadgesProvider>
      </SessionProvider>
      <DialogHost />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  boot: { alignItems: 'center', justifyContent: 'center', gap: 24 },
});
