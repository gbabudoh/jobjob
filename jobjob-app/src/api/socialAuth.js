import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';
import * as AppleAuthentication from 'expo-apple-authentication';

import api, { apiError } from './client';
import { saveSession } from '../session/storage';

// Required so the Google popup closes cleanly and hands control back.
WebBrowser.maybeCompleteAuthSession();

const extra = Constants.expoConfig?.extra || {};

/**
 * Asks the API which social buttons to show. A provider with no client IDs
 * configured on the server is hidden rather than failing when tapped.
 */
export function useSocialProviders() {
  const [providers, setProviders] = useState({ google: false, apple: false });

  useEffect(() => {
    let alive = true;
    api
      .get('/auth/providers')
      .then((res) => {
        if (alive) setProviders(res.data);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  return providers;
}

/** Exchanges a verified provider token for a JOBJOB session. */
async function exchange(path, payload) {
  const { data } = await api.post(path, payload);
  await saveSession(data.token, data.user);
  return data.user;
}

/**
 * Google sign-in. Returns [promptAsync, busy] — call promptAsync() from a
 * button; onSuccess fires with the signed-in user.
 */
export function useGoogleSignIn({ onSuccess, onError }) {
  const [busy, setBusy] = useState(false);

  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: extra.googleIosClientId,
    androidClientId: extra.googleAndroidClientId,
    webClientId: extra.googleWebClientId,
  });

  useEffect(() => {
    if (!response) return;

    if (response.type === 'error') {
      onError(response.error?.message || 'Google sign-in failed.');
      return;
    }
    if (response.type !== 'success') return; // dismissed or cancelled

    const idToken = response.params?.id_token || response.authentication?.idToken;
    if (!idToken) {
      onError('Google did not return an identity token.');
      return;
    }

    setBusy(true);
    exchange('/auth/google', { id_token: idToken })
      .then(onSuccess)
      .catch((err) => onError(apiError(err, 'Could not sign you in with Google.')))
      .finally(() => setBusy(false));
  }, [response]);

  return {
    available: Boolean(request),
    busy,
    signIn: () => promptAsync(),
  };
}

/**
 * Apple sign-in. Only offered on iOS, and only where the device supports it.
 * Apple sends the name once, on first authorisation, so it is forwarded.
 */
export function useAppleSignIn({ onSuccess, onError }) {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (Platform.OS !== 'ios') return undefined;
    AppleAuthentication.isAvailableAsync()
      .then((ok) => alive && setAvailable(ok))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const signIn = useCallback(async () => {
    setBusy(true);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        throw new Error('Apple did not return an identity token.');
      }

      const name = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(' ');

      const user = await exchange('/auth/apple', {
        id_token: credential.identityToken,
        full_name: name || undefined,
      });
      onSuccess(user);
    } catch (err) {
      // The user simply backing out is not an error worth showing.
      if (err?.code === 'ERR_REQUEST_CANCELED') return;
      onError(apiError(err, err?.message || 'Could not sign you in with Apple.'));
    } finally {
      setBusy(false);
    }
  }, [onSuccess, onError]);

  return { available, busy, signIn };
}
