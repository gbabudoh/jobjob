import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { StackActions } from '@react-navigation/native';
import api from '../api/client';
import { navigationRef } from '../navigation/ref';
import { confirm } from '../utils/dialog';
import * as phone from '../utils/phonePush';
import { useBadges } from './BadgesContext';
import { useSession } from './SessionContext';
import { getPushChoice, savePushChoice } from './storage';

const PushContext = createContext(null);

/**
 * `{ state, turnOn(), turnOff(), offer(message) }`. `state` is 'unavailable'
 * (browser), 'off', 'on', or 'blocked' in the phone's settings.
 */
export const usePush = () => useContext(PushContext);

const viewing = (applicationId) => {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : null;
  return route?.name === 'Chat' && route.params?.applicationId === applicationId;
};
phone.hideWhen(({ open, applicationId }) => open === 'chat' && viewing(applicationId));

function openTap({ open, applicationId }, role) {
  if (open === 'chat' && applicationId) {
    // Pushed, not swapped: a half-written message must not land in another chat.
    if (!viewing(applicationId)) navigationRef.dispatch(StackActions.push('Chat', { applicationId }));
  } else if (open === 'applicant' && applicationId && role === 'employer') {
    navigationRef.dispatch(StackActions.push('Applicant', { applicationId }));
  } else {
    navigationRef.navigate('Home', { screen: 'Inbox' });
  }
}

export function PushProvider({ navReady, children }) {
  const { user } = useSession();
  const { refresh: refreshBadges } = useBadges();
  const [state, setState] = useState(phone.supported ? 'off' : 'unavailable');
  const userId = user?.id;

  const register = useCallback(async () => {
    await api.post('/push-tokens', { token: await phone.getPushToken() });
  }, []);

  // On sign-in, and on return from the phone's settings.
  const check = useCallback(async () => {
    if (!phone.supported || !userId) return;
    try {
      const [allowed, choice] = await Promise.all([phone.permission(), getPushChoice()]);
      if (allowed === 'blocked') return setState('blocked');
      if (allowed !== 'granted' || choice !== 'on') return setState('off');
      setState('on');
      await register();
    } catch {
      // Offline, most likely. The next time the app opens tries again.
    }
  }, [userId, register]);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, [check]);

  useEffect(() => phone.onArrival(refreshBadges), [refreshBadges]);

  const tap = phone.useTap();
  const handled = useRef(null);
  useEffect(() => {
    if (!tap || !navReady || !user || handled.current === tap.id) return;
    handled.current = tap.id;
    openTap(tap, user.role);
    phone.forgetTap();
  }, [tap, navReady, user]);

  /** Resolves true once this phone will be notified. Throws if the server cannot be reached. */
  const turnOn = useCallback(async () => {
    const allowed = await phone.askPermission();
    if (allowed !== 'granted') {
      setState(allowed === 'blocked' ? 'blocked' : 'off');
      return false;
    }
    await register();
    await savePushChoice('on');
    setState('on');
    return true;
  }, [register]);

  const turnOff = useCallback(async () => {
    await api.delete('/push-tokens', { data: { token: await phone.getPushToken() } });
    await savePushChoice('off');
    setState('off');
  }, []);

  /** Asks once per phone, at a moment when the reason is obvious. */
  const offer = useCallback(
    async (message) => {
      if (state !== 'off' || (await getPushChoice())) return;
      const yes = await confirm({ title: 'Turn on notifications?', message, confirmLabel: 'Turn on', cancelLabel: 'Not now' });
      await savePushChoice('off');
      if (yes) await turnOn().catch(() => {});
    },
    [state, turnOn]
  );

  const value = useMemo(
    () => ({ state, turnOn, turnOff, offer, openSettings: () => Linking.openSettings() }),
    [state, turnOn, turnOff, offer]
  );
  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
}
