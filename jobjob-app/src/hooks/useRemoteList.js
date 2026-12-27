import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { apiError } from '../api/client';

/**
 * Loads a list whenever its screen gains focus or `fetcher` changes, plus on
 * pull-to-refresh. Wrap `fetcher` in useCallback. `delay` debounces typing.
 *
 * A reload on focus keeps the old rows on screen. Replies that arrive after a
 * newer request has started are dropped, so slow searches cannot overwrite
 * fresh ones.
 */
export default function useRemoteList(fetcher, { errorText, delay = 0 } = {}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(0);
  const lastFetcher = useRef(null);

  const reload = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const next = await fetcher();
      if (ticket !== latest.current) return;
      setData(next);
      setError('');
    } catch (err) {
      if (ticket !== latest.current) return;
      setError(apiError(err, errorText));
    }
    setLoading(false);
    setRefreshing(false);
  }, [fetcher, errorText]);

  useFocusEffect(
    useCallback(() => {
      if (lastFetcher.current !== fetcher) setLoading(true);
      lastFetcher.current = fetcher;
      const timer = setTimeout(reload, delay);
      return () => clearTimeout(timer);
    }, [fetcher, reload, delay])
  );

  const refresh = useCallback(() => {
    setRefreshing(true);
    reload();
  }, [reload]);

  return { data, loading, refreshing, error, reload, refresh };
}
