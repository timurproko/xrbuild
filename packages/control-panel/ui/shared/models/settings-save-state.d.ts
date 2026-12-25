// Types of the pure settings save decisions (settings-save-state.js). Manifests are plain JSON objects.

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

export const MAX_WRITE_ATTEMPTS: 3;
/** True when one path is a strict parent of the other. */
export function overlaps(a: FieldPath, b: FieldPath): boolean;
/** Field-level differences of before -> after; nested objects per key, anything else as one value. */
export function fieldChanges(before: unknown, after: unknown): FieldChange[];
/** A queue with no intent, confirmed at base. */
export function emptySaveState(base: Manifest): SaveState<never>;
/** Queues before -> after, merging parent/child overlaps at the shallower path with the whole intended subtree; clears the error. */
export function enqueueEdits<E>(state: SaveState<E> | undefined, before: Manifest, after: Manifest, options?: { rollbackOnError?: boolean }): SaveState<E>;
/** Copies of the queued edits to write now. */
export function writeBatch(state: SaveState<unknown>): WriteBatch;
/** The state confirmed at a freshly read manifest. */
export function withBase<S extends SaveState<unknown>>(state: S, manifest: Manifest): S;
/** The state with error set, or cleared with null. */
export function withError<E>(state: SaveState<unknown>, error: E | null): SaveState<E>;
/** "Not saved: <field> changed in another editor. …" */
export function conflictMessage(field: string): string;
/** The latest manifest with the batch applied, or the first field changed elsewhere. */
export function prepareWrite(batch: WriteBatch, latest: Manifest): PreparedWrite;
/** Whether failed attempt number `attempt` (0-based) is re-read and retried. */
export function shouldRetry(error: unknown, attempt: number): boolean;
/** Drops settled edits, rebases pending before-values of written/overlapping paths and confirms saved as the base. */
export function acknowledge<S extends SaveState<unknown>>(state: S, batch: WriteBatch, saved: Manifest): S;
/** The manifest with the queued intent applied; a copy when there is no state. */
export function overlayManifest(state: SaveState<unknown> | undefined, manifest: Manifest): Manifest;
/** Drops live intent after a failure; rolledBack is the form to show when something was reverted. */
export function failure<E>(state: SaveState<unknown>, error: E): { state: SaveState<E>; rolledBack: Manifest | null };
/** Before-values of every queued edit from the latest manifest, error cleared, for an explicit Retry. */
export function retryBase<S extends SaveState<unknown>>(state: S, latest: Manifest): S;
