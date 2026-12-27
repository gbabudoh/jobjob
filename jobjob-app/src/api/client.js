import axios from 'axios';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getToken } from '../session/storage';

/**
 * The API's address: app.json -> expo.extra.apiBaseUrl, else production.
 *
 * While developing, app.json says localhost. On a phone that would mean the
 * phone itself, so it is swapped for the computer that served the app. Change
 * extra.apiBaseUrl to your live API before any release build.
 */
const configured =
  Constants.expoConfig?.extra?.apiBaseUrl?.replace(/\/+$/, '') || 'https://api.jobjob.co.uk';
const devHost = __DEV__ && Platform.OS !== 'web' && Constants.expoConfig?.hostUri?.split(':')[0];
const baseURL = devHost ? configured.replace('//localhost', `//${devHost}`) : configured;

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
