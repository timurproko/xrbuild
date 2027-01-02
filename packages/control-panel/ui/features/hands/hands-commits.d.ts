export function handsWriteQueue(): <T>(task: () => Promise<T>) => Promise<T>;
/** Saves the fields that changed against the latest read, reloading first when the base is stale. */
export function commitHandsFields<T, C extends object>(options: {
  base: T;
  changes: C;
  load: () => Promise<T>;
  save: (current: T, changes: C) => Promise<T>;
  read: (data: T) => unknown;
}): Promise<T>;
