import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import { colors } from '../theme';

const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;

/**
 * Off inside Expo Go, where loading expo-notifications crashes Android, and
 * until `eas init` has given the app a project ID. See README, "Phone notifications".
 */
export const supported = Boolean(projectId) && !isRunningInExpoGo();
const N = supported ? require('expo-notifications') : null;

const asState = (p) => (p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'blocked');

/** Android asks nothing until a channel exists, so it always comes first. */
async function ready() {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync('default', {
    name: 'Messages and updates',
    importance: N.AndroidImportance.HIGH,
    lightColor: colors.brand,
  });
}

/** 'granted', 'ask' or 'blocked' (only the phone's settings can change that). */
export async function permission() {
  await ready();
  return asState(await N.getPermissionsAsync());
}

export async function askPermission() {
  await ready();
  return asState(await N.requestPermissionsAsync());
}

export const getPushToken = async () => (await N.getExpoPushTokenAsync({ projectId })).data;

/** The last notification tapped, as { id, open, applicationId }, or null. */
export const useTap = supported
  ? () => {
      const response = N.useLastNotificationResponse();
      if (response?.actionIdentifier !== N.DEFAULT_ACTION_IDENTIFIER) return null;
      const { identifier, content } = response.notification.request;
      return { id: identifier, ...content.data };
    }
  : () => null;

export const forgetTap = () => N?.clearLastNotificationResponse();

/** Runs `fn` when a notification arrives while the app is open. Returns a stop function. */
export function onArrival(fn) {
  if (!N) return () => {};
  const sub = N.addNotificationReceivedListener(fn);
  return () => sub.remove();
}

/** While the app is open, notifications show unless `test(data)` says they are not needed. */
export function hideWhen(test) {
  N?.setNotificationHandler({
    handleNotification: async ({ request }) => {
      const show = !test(request.content.data || {});
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}
