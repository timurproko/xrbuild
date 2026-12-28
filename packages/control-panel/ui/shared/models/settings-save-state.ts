// Pure save decisions of one logical project's settings queue: which field intents are queued, what is written, when a
// stale write is retried, how an ACK or failure settles the queue. Every function returns new data and never mutates its
// inputs; the effects (read, write, callbacks, the single running writer) live in settings-writer.js.
// Manifests are plain JSON objects.

export type Manifest = Record<string, any>;
export type FieldPath = string[];

/** One field-level difference between two manifests; undefined means absent. */
export interface FieldChange { path: FieldPath; before: unknown; after: unknown }
/** A queued field intent. rollbackOnError marks live input that is reverted, not kept for Retry, when saving fails. */
export interface QueuedEdit extends FieldChange { rollbackOnError: boolean }
/** Edits are keyed by JSON.stringify(path) in queue order. */
export interface SaveState<E = unknown> { base: Manifest; edits: Map<string, QueuedEdit>; error: E | null }
export type WriteBatch = [key: string, edit: QueuedEdit][];
export type PreparedWrite = { manifest: Manifest; conflict?: undefined } | { conflict: { field: string; message: string }; manifest?: undefined };
/** An error as the write transport rejects it; only status 409 with details.stale === 'manifest' is retried. */
export interface WriteError { status?: number; data?: { details?: { stale?: string } } }

/** Write attempts per batch; only a classified stale-manifest 409 is retried. */
export const MAX_WRITE_ATTEMPTS = 3;

const equal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const clone = <T>(value: T): T => value === undefined ? undefined as T : structuredClone(value);
const get = (object: unknown, path: FieldPath): any => path.reduce((value: any, key) => value?.[key], object);
const keyOf = (path: FieldPath): string => JSON.stringify(path);
const isObject = (value: unknown): value is Manifest => value !== null && typeof value === 'object' && !Array.isArray(value);
/** Sets or (for undefined) deletes the value at path in object, which must be a private copy. */
function put(object: Manifest, path: FieldPath, value: unknown): void {
  let at: Manifest = object;
  for (const key of path.slice(0, -1)) at = at[key] ??= {};
  if (value === undefined) delete at[path.at(-1)!]; else at[path.at(-1)!] = structuredClone(value);
}
/** True when one path is a strict parent of the other. */
export const overlaps = (a: FieldPath, b: FieldPath): boolean => a.length !== b.length && (a.length < b.length ? a : b).every((key, index) => key === (a.length < b.length ? b : a)[index]);
const within = (parent: FieldPath, path: FieldPath): boolean => path.length > parent.length && parent.every((part, index) => part === path[index]);

/** Field-level differences between two manifests: nested objects are compared per key, anything else as one value. */
export function fieldChanges(before: unknown, after: unknown, path: FieldPath = [], out: FieldChange[] = []): FieldChange[] {
  if (equal(before, after)) return out;
  if (isObject(after) && (before === undefined || isObject(before))) {
    for (const key of new Set([...Object.keys(before ?? {}), ...Object.keys(after)])) fieldChanges((before as Manifest | undefined)?.[key], after[key], [...path, key], out);
  } else out.push({ path, before: clone(before), after: clone(after) });
  return out;
}

/** A queue with no intent, confirmed at base. */
export const emptySaveState = (base: Manifest): SaveState<never> => ({ base: clone(base), edits: new Map(), error: null });

/**
 * Queues the explicit field intent of before -> after. An edit of a parent or child of a queued path (turning the last
 * default off removes a whole object, turning one on again sets one key in it) merges with it: one edit at the shallower
 * path whose value is the caller's whole intended subtree there, starting from the confirmed base. Replayed separately
 * they would undo each other or drop a sibling change. Clears the error.
 */
export function enqueueEdits<E>(state: SaveState<E> | undefined, before: Manifest, after: Manifest, { rollbackOnError = false }: { rollbackOnError?: boolean } = {}): SaveState<E> {
  const base = state ? state.base : clone(before), edits = new Map(state?.edits ?? []);
  for (const edit of fieldChanges(before, after)) {
    const overlapping = [...edits.values()].filter(queued => overlaps(queued.path, edit.path));
    const path = [edit, ...overlapping].reduce((top, other) => other.path.length < top.length ? other.path : top, edit.path);
    const key = keyOf(path), pending = edits.get(key);
    let live = rollbackOnError;
    for (const [other, queued] of [...edits]) if (other === key || within(path, queued.path)) { live ||= queued.rollbackOnError; edits.delete(other); }
    const merged = overlapping.length > 0;
    edits.set(key, { path, before: pending ? clone(pending.before) : merged ? clone(get(base, path)) : edit.before,
      after: merged ? clone(get(after, path)) : edit.after, rollbackOnError: live });
  }
  return { base, edits, error: null };
}

/** The queued edits to write now, as [key, edit] copies so later intent cannot change them. */
export const writeBatch = (state: SaveState<unknown>): WriteBatch => [...state.edits].map(([key, edit]) => [key, structuredClone(edit)]);

/** The state confirmed at a freshly read manifest. */
export const withBase = <S extends SaveState<unknown>>(state: S, manifest: Manifest): S => ({ ...state, base: clone(manifest) });

/** The state with error set (or cleared with null). */
export const withError = <E>(state: SaveState<unknown>, error: E | null): SaveState<E> => ({ ...state, error });

/** The conflict message shown when a field changed in another editor. */
export const conflictMessage = (field: string): string => `Not saved: ${field} changed in another editor. Retry to apply your choice, or Reload to use saved settings.`;

/**
 * Applies a batch to the latest manifest. A field whose latest value is neither the edit's before nor its after was
 * changed elsewhere: that is a conflict, never overwritten.
 */
export function prepareWrite(batch: WriteBatch, latest: Manifest): PreparedWrite {
  const next: Manifest = structuredClone(latest);
  for (const [, edit] of batch) {
    const current = get(next, edit.path);
    if (!equal(current, edit.before) && !equal(current, edit.after)) {
      const field = edit.path.join('.');
      return { conflict: { field, message: conflictMessage(field) } };
    }
    put(next, edit.path, edit.after);
  }
  return { manifest: next };
}

/** Whether a failed write attempt (0-based) is re-read and retried: only a stale-manifest 409, up to MAX_WRITE_ATTEMPTS. */
export const shouldRetry = (error: unknown, attempt: number): boolean => {
  const e = error as WriteError | null | undefined;
  return e?.status === 409 && e?.data?.details?.stale === 'manifest' && attempt + 1 < MAX_WRITE_ATTEMPTS;
};

/**
 * Settles a written batch. Edits whose queued after still equals what was written are done; a newer intent for the same
 * path stays. What is still queued for the written paths, or their parents or children, now starts from what was saved.
 */
export function acknowledge<S extends SaveState<unknown>>(state: S, batch: WriteBatch, saved: Manifest): S {
  const edits = new Map<string, QueuedEdit>();
  for (const [key, edit] of state.edits) {
    const written = batch.find(([batchKey]) => batchKey === key);
    if (written && equal(edit.after, written[1].after)) continue;
    const touched = batch.some(([, done]) => equal(done.path, edit.path) || overlaps(done.path, edit.path));
    edits.set(key, touched ? { ...edit, before: clone(get(saved, edit.path)) } : edit);
  }
  return { ...state, base: clone(saved), edits };
}

/** Overlays the queued intent on a manifest; without a state the manifest is returned as a copy. */
export function overlayManifest(state: SaveState<unknown> | undefined, manifest: Manifest): Manifest {
  const next: Manifest = structuredClone(manifest);
  for (const edit of state?.edits.values() ?? []) put(next, edit.path, edit.after);
  return next;
}

/**
 * A failed drain drops live (rollbackOnError) intent. The error stays unless every remaining intent was reverted. When
 * something was reverted, rolledBack is what the form returns to: the confirmed base with the surviving intent.
 */
export function failure<E>(state: SaveState<unknown>, error: E): { state: SaveState<E>; rolledBack: Manifest | null } {
  const edits = new Map([...state.edits].filter(([, edit]) => !edit.rollbackOnError));
  const reverted = edits.size !== state.edits.size;
  const next: SaveState<E> = { ...state, edits, error: !reverted || edits.size ? error : null };
  return { state: next, rolledBack: reverted ? overlayManifest(next, next.base) : null };
}

/** An explicit retry applies the user's choices over the latest manifest: every before-value comes from it. */
export function retryBase<S extends SaveState<unknown>>(state: S, latest: Manifest): S {
  const edits = new Map([...state.edits].map(([key, edit]) => [key, { ...edit, before: clone(get(latest, edit.path)) }] as const));
  return { ...state, edits, error: null };
}

/**
 * The manifest to write for a publication edit. While the app's first publication save is still running, the shown
 * manifest already carries the pending publication, so a field-level diff against it omits the id the panel has not
 * served yet and the write would lack it. A publication the written manifest does not hold with the shown id is written whole.
 */
export function withShownPublication(written: Manifest, shown: Manifest | null | undefined): Manifest {
  if (!shown?.id || written.publication?.id === shown.id) return written;
  return { ...written, publication: clone(shown) };
}
