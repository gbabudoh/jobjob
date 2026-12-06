/**
 * Cross-platform dialogs.
 *
 * React Native's `Alert` is a no-op stub on react-native-web — literally
 * `static alert() {}` — so every confirmation silently vanished in the
 * browser. Worse, dialogs used to *gate* a destructive action meant the
 * action never ran at all.
 *
 * These render through <DialogHost /> instead, so web and native behave
 * identically, and they return a promise rather than taking callbacks.
 */

let handler = null;

/** Called by <DialogHost />. Not for screens. */
export function registerDialogHandler(fn) {
  handler = fn;
  return () => {
    if (handler === fn) handler = null;
  };
}

function show(spec) {
  if (handler) return new Promise((resolve) => handler(spec, resolve));

  // The host is not mounted — only happens if a screen is rendered in
  // isolation. Fall back to the platform's own dialog where there is one.
  const g = typeof globalThis === 'undefined' ? undefined : globalThis;
  const text = spec.message ? `${spec.title}\n\n${spec.message}` : spec.title;

  if (spec.buttons.length > 1 && typeof g?.confirm === 'function') {
    return Promise.resolve(g.confirm(text));
  }
  if (typeof g?.alert === 'function') {
    g.alert(text);
    return Promise.resolve(true);
  }
  // No dialog available: never silently approve a destructive step.
  return Promise.resolve(spec.buttons.length === 1);
}

/** One-button message. Resolves once it is dismissed. */
export function notify(title, message, { okLabel = 'OK', tone = 'info' } = {}) {
  return show({ title, message, tone, buttons: [{ text: okLabel, value: true }] });
}

/**
 * Two-button question. Resolves true if the confirming button was pressed.
 * Set `destructive` for deletes — it colours the button and makes Cancel
 * the safe default.
 */
export function confirm({
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
}) {
  return show({
    title,
    message,
    tone: destructive ? 'danger' : 'info',
    buttons: [
      { text: cancelLabel, value: false, variant: 'ghost' },
      { text: confirmLabel, value: true, variant: destructive ? 'danger' : 'primary' },
    ],
  });
}

export default { notify, confirm };
