import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import api from '../api/client';
import { useSession } from './SessionContext';

const EVERY_MS = 30000;
const NONE = { unread: 0, new_applicants: 0 };
const BadgesContext = createContext({ ...NONE, refresh: () => {} });

/** `{ unread, new_applicants, refresh() }` for the numbers on the tabs. */
export const useBadges = () => useContext(BadgesContext);

/** Checks every 30 seconds, and straight away when the app is reopened. */
export function BadgesProvider({ children }) {
  const { user } = useSession();
  const userId = user?.id;
  const [counts, setCounts] = useState(NONE);

  // A missed check is harmless: keep the last numbers and try again later.
  const refresh = useCallback(() => {
    if (!userId) return;
    api
      .get('/messages/badges')
      .then(({ data }) => setCounts(data))
      .catch(() => {});
  }, [userId]);

  useEffect(() => {
    setCounts(NONE);
    if (!userId) return undefined;
    refresh();
    const timer = setInterval(() => AppState.currentState === 'active' && refresh(), EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [userId, refresh]);

  const value = useMemo(() => ({ ...counts, refresh }), [counts, refresh]);
  return <BadgesContext.Provider value={value}>{children}</BadgesContext.Provider>;
}
