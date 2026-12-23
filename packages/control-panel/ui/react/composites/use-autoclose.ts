import { useState } from 'react';
import { readAutoclose, writeAutoclose } from '../../progress-autoclose.js';

export type AutocloseStorage = Parameters<typeof readAutoclose>[0];

/** The Autoclose-on-finish choice of a progress dialog, kept in `storage` (none: kept for this dialog only). */
export function useAutoclose(storage: AutocloseStorage): { checked: boolean; onChange: (event: { currentTarget: { checked: boolean } }) => void } {
  const [checked, set] = useState(() => readAutoclose(storage));
  return { checked, onChange: event => { set(event.currentTarget.checked); writeAutoclose(storage, event.currentTarget.checked); } };
}
