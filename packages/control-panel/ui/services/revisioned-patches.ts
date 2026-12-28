interface Slot<P> { active?: P; next?: P; work?: Promise<void> }
interface Operations<K, V, P> {
  current?(key: K): V | null;
  read(key: K): Promise<V>;
  write(key: K, current: V, patch: P): Promise<V>;
  isConflict(error: unknown): boolean;
  accept?(key: K, answer: V, saved: boolean): void;
  changed?(key: K): void;
  failed?(key: K, error: unknown): void;
}

/** Serial writes per key; notes intended fields rather than replaying a stale full form. */
export function revisionedPatches<K, V extends object, P extends object>(operations: Operations<K, V, P>) {
  const slots = new Map<K, Slot<P>>();
  const pending = (key: K): P | null => {
    const slot = slots.get(key);
    return slot?.active || slot?.next ? { ...slot.active, ...slot.next } as P : null;
  };
  function enqueue(key: K, patch: P) {
    const slot = slots.get(key) ?? {};
    slots.set(key, slot);
    slot.next = { ...slot.next, ...patch };
    slot.work ??= Promise.resolve().then(async () => {
      try {
        let current: V | null = operations.current?.(key) ?? null;
        while (slot.next) {
          const patch = slot.active = slot.next;
          slot.next = undefined;
          try {
            for (let attempt = 0; ; attempt++) {
              if (current === null) {
                current = await operations.read(key);
                operations.accept?.(key, current, false);
              }
              try { current = await operations.write(key, current, patch); break; }
              catch (error) {
                if (!operations.isConflict(error)) throw error;
                current = null;
                if (attempt >= 2) {
                  // Roll back against the newest saved state, not the rejected write's stale revision.
                  try { current = await operations.read(key); operations.accept?.(key, current, false); } catch { /* retain last good answer */ }
                  throw error;
                }
              }
            }
            operations.accept?.(key, current, true);
          } catch (error) { operations.failed?.(key, error); }
          finally { slot.active = undefined; operations.changed?.(key); }
        }
      } finally { slots.delete(key); }
    });
    operations.changed?.(key);
    return slot.work;
  }
  return { enqueue, pending };
}
