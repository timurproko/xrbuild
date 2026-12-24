import { useSyncExternalStore } from 'react';
import { readAutoclose, subscribeAutoclose, writeAutoclose } from '../../shared/progress-autoclose.js';

export type AutocloseStorage = Parameters<typeof readAutoclose>[0];

/** The Autoclose-on-finish choice shared by every progress dialog, kept in `storage` (none: for this page only). */
export function useAutoclose(storage: AutocloseStorage): { checked: boolean; onChange: (event: { currentTarget: { checked: boolean } }) => void } {
  const checked = useSyncExternalStore(subscribeAutoclose, () => readAutoclose(storage));
  return { checked, onChange: event => writeAutoclose(storage, event.currentTarget.checked) };
}
