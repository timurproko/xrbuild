// The panel's browser-local choices (a fold, a selected tab): one reader, one writer and the hook every view uses, so a
// stored value reads the same wherever it is shown and a write redraws each view that reads it.
import { useCallback, useSyncExternalStore } from 'react';

export const readStored = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
export const writeStored = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable: this view only */ } };

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/**
 * A stored string and its setter. Blocked storage reads as null and keeps nothing. A write redraws every reader at once;
 * one made by other code (its own setItem) shows at the reader's next render.
 */
export function useStoredValue(key: string): [string | null, (value: string) => void] {
  const value = useSyncExternalStore(subscribe, () => readStored(key), () => null);
  const set = useCallback((next: string) => { writeStored(key, next); for (const listener of [...listeners]) listener(); }, [key]);
  return [value, set];
}

/** A stored on/off choice ('1' on; anything else, or nothing, off). */
export function useStoredFlag(key: string): [boolean, (on: boolean) => void] {
  const [value, set] = useStoredValue(key);
  const setFlag = useCallback((on: boolean) => set(on ? '1' : '0'), [set]);
  return [value === '1', setFlag];
}
