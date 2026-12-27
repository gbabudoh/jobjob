import axios from 'axios';
import Constants from 'expo-constants';
import { getToken } from '../session/storage';

/**
 * Base URL resolution order:
 *   1. app.json -> expo.extra.apiBaseUrl
 *   2. production fallback
 * NOTE: app.json currently points at http://localhost:4000 for local browser
 * testing. Change extra.apiBaseUrl to your live API before any release build.
 * On a physical phone use your machine's LAN IP, not localhost.
 */
const baseURL =
  Constants.expoConfig?.extra?.apiBaseUrl?.replace(/\/+$/, '') || 'https://api.jobjob.co.uk';

const api = axios.create({
  baseURL: `${baseURL}/api`,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Turns any axios failure into a single human-readable string. */
export function apiError(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.response?.data?.error) return err.response.data.error;
  if (err?.code === 'ECONNABORTED') return 'The server took too long to respond.';
  if (err?.isAxiosError && !err.response) return 'No connection. Check your internet and try again.';
  return fallback;
}

export { baseURL };
export default api;
