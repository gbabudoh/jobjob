import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'jobjob_token';
const USER_KEY = 'jobjob_user';
const PUSH_KEY = 'jobjob_push';

/**
 * expo-secure-store has no web implementation, so the browser build falls back
 * to localStorage. Native builds keep using the Keychain / Keystore.
 */
const isWeb = Platform.OS === 'web';

const store = {
  get(key) {
    if (isWeb) {
      try {
        return Promise.resolve(window.localStorage.getItem(key));
      } catch {
        return Promise.resolve(null);
      }
    }
    return SecureStore.getItemAsync(key);
  },
  set(key, value) {
    if (isWeb) {
      try {
        window.localStorage.setItem(key, value);
      } catch {
        /* private browsing: session simply will not persist */
      }
      return Promise.resolve();
    }
    return SecureStore.setItemAsync(key, value);
  },
  remove(key) {
    if (isWeb) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
      return Promise.resolve();
    }
    return SecureStore.deleteItemAsync(key);
  },
};

export const getToken = () => store.get(TOKEN_KEY).catch(() => null);

export async function getUser() {
  try {
    const raw = await store.get(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** This phone's notification choice: 'on', 'off', or null if never asked. Outlives sign-out. */
export const getPushChoice = () => store.get(PUSH_KEY).catch(() => null);
export const savePushChoice = (choice) => store.set(PUSH_KEY, choice).catch(() => {});

export async function saveSession(token, user) {
  await store.set(TOKEN_KEY, token);
  await store.set(USER_KEY, JSON.stringify(user));
}

export async function saveUser(user) {
  await store.set(USER_KEY, JSON.stringify(user));
}

export async function clearSession() {
  await store.remove(TOKEN_KEY).catch(() => {});
  await store.remove(USER_KEY).catch(() => {});
}
