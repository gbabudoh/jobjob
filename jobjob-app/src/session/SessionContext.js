import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import api from '../api/client';
import { getPushToken, supported as pushSupported } from '../utils/phonePush';
import { forgetAll } from '../utils/recordCache';
import { clearSession, getPushChoice, getUser, saveUser } from './storage';

const SessionContext = createContext(null);

/** Stops this phone's notifications for whoever is leaving. Never holds up sign-out. */
async function quietPhone() {
  if (!pushSupported || (await getPushChoice()) !== 'on') return;
  await api.delete('/push-tokens', { data: { token: await getPushToken() } });
}

/** `{ user, ready, signIn(user), signOut() }` for any screen. */
export const useSession = () => useContext(SessionContext);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const signOut = useCallback(async () => {
    quietPhone().catch(() => {});
    await clearSession();
    forgetAll();
    // The next person to sign in should start at home, not on this page.
    if (Platform.OS === 'web') window.history.replaceState(null, '', '/');
    setUser(null);
  }, []);

  // Boot: restore the cached session, then refresh it against the API so a
  // deleted or changed account cannot keep a stale screen alive.
  useEffect(() => {
    let alive = true;

    (async () => {
      const cached = await getUser();
      if (cached) {
        if (alive) setUser(cached);
        try {
          const { data } = await api.get('/auth/me');
          if (alive) {
            setUser(data.user);
            await saveUser(data.user);
          }
        } catch (err) {
          // 401/404 means the session is gone for good; network errors stay offline-tolerant.
          if (alive && [401, 404].includes(err?.response?.status)) await signOut();
        }
      }
      if (alive) setReady(true);
    })();

    return () => {
      alive = false;
    };
  }, [signOut]);

  const value = useMemo(() => ({ user, ready, signIn: setUser, signOut }), [user, ready, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
