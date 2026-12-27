import { useEffect, useState } from 'react';
import { usePreventRemove } from '@react-navigation/native';
import { confirm } from '../utils/dialog';

/**
 * Asks before going back would throw away unsaved work. Covers the header
 * arrow, the iOS swipe and the Android back button alike.
 * Returns `leave()`: call it after a successful save to go back unprompted.
 */
export default function useDiscardGuard(navigation, dirty, what) {
  const [leaving, setLeaving] = useState(false);

  usePreventRemove(dirty && !leaving, async ({ data }) => {
    const discard = await confirm({
      title: 'Discard your changes?',
      message: `Going back now will lose what you have entered in ${what}.`,
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      destructive: true,
    });
    if (discard) navigation.dispatch(data.action);
  });

  // Runs after the guard above has been switched off for this render.
  useEffect(() => {
    if (leaving) navigation.goBack();
  }, [leaving, navigation]);

  return () => setLeaving(true);
}
