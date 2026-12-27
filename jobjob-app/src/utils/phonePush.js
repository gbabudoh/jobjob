/**
 * Phone notifications do not exist in the browser build. The phone version is
 * phonePush.native.js, which must export the same names.
 */
export const supported = false;
export const permission = async () => 'blocked';
export const askPermission = async () => 'blocked';
export const getPushToken = async () => null;
export const useTap = () => null;
export const forgetTap = () => {};
export const onArrival = () => () => {};
export const hideWhen = () => {};
