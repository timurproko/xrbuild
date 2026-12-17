// Bounded, guarded reads and revision-checked atomic replacement for the portable Run stores. Internal to those stores: it knows
// paths, bytes, locks and revisions, not what a document means.
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import { constants, lstatSync, type BigIntStats } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpError } from './http.ts';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { assertWritablePath } from './project-access.ts';

/** One store document. `relative` uses `/` and is shown in errors; `scope` adds to what its revisions identify. */
export interface PortableFile { core: string; workspace: string; relative: string; label: string; limit: number; scope?: readonly string[] }
/** The bytes of one complete committed document (null when there is none) and the opaque revision derived from them. */
export interface PortableSnapshot { bytes: Buffer | null; revision: string }
export interface PortableFileIo {
  open(file: string, flags: string | number, mode?: number): Promise<fs.FileHandle>;
  rename(from: string, to: string): Promise<void>;
  unlink(file: string): Promise<void>;
  delay(ms: number): Promise<void>;
  platform: NodeJS.Platform;
}
const REAL: PortableFileIo = { open: fs.open, rename: fs.rename, unlink: fs.unlink, delay: ms => new Promise(resolve => setTimeout(resolve, ms)), platform: process.platform };
const seam = new AsyncLocalStorage<PortableFileIo>();
const io = () => seam.getStore() ?? REAL;
/** Tests only: replace IO steps for the operations started inside `work`, leaving every other caller alone. */
export function withPortableFileIo<T>(overrides: Partial<PortableFileIo>, work: () => Promise<T>): Promise<T> {
  return seam.run({ ...REAL, ...overrides }, work);
}

/** A rename over a file another program holds open for a moment; 10 attempts wait 675 ms in all. */
const SHARING = ['EPERM', 'EACCES', 'EBUSY'], MAX_ATTEMPTS = 10, RETRY_MS = 15;
const READ = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0);
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException)?.code ?? '';
const conflict = (message: string) => new HttpError(409, message);
const changed = (file: PortableFile) => conflict(`${file.label} changed; reload before saving`);
const unsafe = (file: PortableFile) => conflict(`${file.label} storage is unsafe or obstructed; review ${file.relative}`);
const pathOf = (file: PortableFile) => path.join(file.workspace, ...file.relative.split('/'));
type Identity = Pick<BigIntStats, 'dev' | 'ino'>;
const same = (a: Identity, b: Identity) => a.dev === b.dev && a.ino === b.ino;
const entryAt = (file: string) => fs.lstat(file, { bigint: true }).catch((error: unknown) => { if (codeOf(error) === 'ENOENT') return null; throw error; });

/**
 * Every existing directory from `root` down to `directory` is a plain directory. Stops at the first missing one; for a missing
 * root, the nearest existing ancestor must be one. Needed beside `assertWritablePath`, which allows a regular file in the chain,
 * and because Windows reports a path behind such a file as merely missing.
 */
export function assertPlainDirectories(root: string, directory: string): void {
  const plain = (dir: string) => {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) throw new Error('Not a plain directory');
    return !!stat;
  };
  let current = path.resolve(root);
  if (!plain(current)) {
    while (path.dirname(current) !== current && !plain(current = path.dirname(current)));
    return;
  }
  for (const segment of path.relative(current, path.resolve(directory)).split(path.sep).filter(Boolean)) if (!plain(current = path.join(current, segment))) return;
}
/** The document's path, or a sibling of it, is inside the workspace with no link, special entry or file in its way. */
function guard(file: PortableFile, target = pathOf(file)): void {
  try {
    assertWritablePath(file.core, file.workspace, target);
    assertPlainDirectories(file.workspace, path.dirname(target));
  } catch { throw unsafe(file); }
}
function revisionOf(file: PortableFile, bytes: Buffer | null): string {
  const identity = JSON.stringify(['portable-run-revision/v1', canonicalFuturePath(file.workspace), file.relative, ...file.scope ?? [], bytes ? 'file' : 'missing']);
  return createHash('sha256').update(`${identity}\n`).update(bytes ?? '').digest('hex');
}

/** One more byte than the limit at most, so a file that grew is noticed without reading it all. */
async function readBounded(handle: fs.FileHandle, limit: number): Promise<Buffer> {
  const buffer = Buffer.alloc(limit + 1);
  let length = 0;
  while (length < buffer.length) {
    const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
    if (!bytesRead) break;
    length += bytesRead;
  }
  return buffer.subarray(0, length);
}
/**
 * The last complete committed document. Only a document that is missing behind an unobstructed path reads as empty; nothing is
 * created. One ordinary replacement between the path check and the open is retried once, from a fresh guard.
 */
export async function readPortableFile(file: PortableFile): Promise<PortableSnapshot> {
  const target = pathOf(file);
  // An open handle of a document that was replaced meanwhile has no link left; its bytes are still one complete document.
  const regular = (stat: BigIntStats, fewestLinks: bigint) => { if (!stat.isFile() || stat.nlink > 1n || stat.nlink < fewestLinks || stat.size > BigInt(file.limit)) throw unsafe(file); };
  for (let attempt = 0; attempt < 2; attempt++) {
    guard(file);
    const found = await entryAt(target).catch(() => { throw unsafe(file); });
    if (!found) {
      if (attempt) break;
      guard(file);
      return { bytes: null, revision: revisionOf(file, null) };
    }
    regular(found, 1n);
    const handle = await io().open(target, READ).catch(() => { throw changed(file); });
    try {
      const opened = await handle.stat({ bigint: true });
      guard(file); regular(opened, 0n);
      if (!same(found, opened)) continue;
      const bytes = await readBounded(handle, file.limit);
      if (bytes.length > file.limit) throw unsafe(file);
      return { bytes, revision: revisionOf(file, bytes) };
    } finally { await handle.close(); }
  }
  throw changed(file);
}

/** What became of a file considered for removal. A kept file stays in place, with the reason to report. */
export type Retirement = { result: 'absent' | 'retired' } | { result: 'kept'; reason: string };
/**
 * Removes exactly one plain file under its writer's lock. With an expected `revision`, recheck its bytes under the lock
 * before every unlink attempt: a sharing delay can allow an in-place edit without changing the file's identity.
 * Retirement of the unused legacy preset file has no expected revision and never reads its contents.
 */
export async function retirePortableFile(file: PortableFile, revision?: string): Promise<Retirement> {
  const target = pathOf(file), locks: Owned[] = [];
  const plain = (entry: BigIntStats) => { if (!entry.isFile() || entry.nlink !== 1n) throw unsafe(file); return entry; };
  try {
    guard(file);
    const found = await entryAt(target);
    if (!found) return { result: 'absent' };
    plain(found);
    await lockFile(file, locks);
    for (let attempt = 1; ; attempt++) {
      if (revision !== undefined && (await readPortableFile(file)).revision !== revision) throw changed(file);
      guard(file);
      const entry = await entryAt(target);
      if (!entry) return { result: 'absent' };
      if (!same(plain(entry), found)) throw changed(file);
      try { await io().unlink(target); return { result: 'retired' }; }
      catch (error) {
        if (!SHARING.includes(codeOf(error))) throw error;
        if (attempt >= MAX_ATTEMPTS) throw conflict(`${file.label} is in use by another program`);
        await io().delay(RETRY_MS * attempt);
      }
    }
  } catch (error) { return { result: 'kept', reason: error instanceof HttpError ? error.message : `${file.label} could not be removed (${codeOf(error) || 'unknown error'})` }; }
  finally { for (const lock of locks) await removeOwned(lock); }
}

interface Owned { path: string; identity?: Identity }
/** Removes a lock or temp this operation created, and only while the path still holds that same file. Never hides the real outcome. */
async function removeOwned(owned: Owned): Promise<void> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const entry = await entryAt(owned.path);
      if (entry && (!owned.identity || same(entry, owned.identity))) await fs.unlink(owned.path);
      return;
    } catch (error) {
      if (!SHARING.includes(codeOf(error))) return;
      await REAL.delay(RETRY_MS);
    }
  }
}
/** Creates a sibling exclusively; `write` fills it. The caller removes it. */
async function createOwned(target: string, owned: Owned[], write?: (handle: fs.FileHandle) => Promise<void>): Promise<Owned> {
  const handle = await io().open(target, 'wx', 0o600), entry: Owned = { path: target };
  owned.push(entry);
  try { entry.identity = await handle.stat({ bigint: true }); await write?.(handle); } finally { await handle.close(); }
  return entry;
}
async function lockFile(file: PortableFile, owned: Owned[]): Promise<Owned> {
  const lock = `${pathOf(file)}.lock`, relative = `${file.relative}.lock`;
  guard(file); guard(file, lock);
  try { await fs.mkdir(path.dirname(lock), { recursive: true }); } catch { guard(file); throw unsafe(file); }
  guard(file); guard(file, lock);
  try { return await createOwned(lock, owned); }
  catch (error) {
    if (codeOf(error) === 'EEXIST') throw conflict(`${file.label} is locked by another writer. If that writer died, stop every panel, worker and other writer of this workspace, then remove exactly ${relative} and try again.`);
    if (SHARING.includes(codeOf(error))) throw conflict(`${file.label} could not be locked; try again`);
    throw error;
  }
}

/**
 * Replaces the last of `files` while holding a writer lock on each, taken in order. `prepare` turns the checked current bytes into
 * the new document. The locks, the staged file, every expected revision and `check` are verified again before each rename attempt.
 * Returns the committed snapshot; nothing that can fail follows the commit. A refusal leaves the previous document in place.
 */
export async function replacePortableFile(files: ReadonlyArray<{ file: PortableFile; revision: string }>, prepare: (current: Array<Buffer | null>) => Buffer, check: () => Promise<void> = async () => {}): Promise<PortableSnapshot & { bytes: Buffer }> {
  const target = files.at(-1)!.file, locks: Owned[] = [], temps: Owned[] = [];
  const current = async () => {
    const all: Array<Buffer | null> = [];
    for (const { file, revision } of files) {
      const snapshot = await readPortableFile(file);
      if (snapshot.revision !== revision) throw changed(file);
      all.push(snapshot.bytes);
    }
    return all;
  };
  try {
    for (const { file } of files) await lockFile(file, locks);
    await check();
    const bytes = prepare(await current());
    if (bytes.length > target.limit) throw new HttpError(400, `${target.label} would be oversized`);
    const committed = { bytes, revision: revisionOf(target, bytes) }, temp = `${pathOf(target)}.${randomUUID()}.tmp`;
    guard(target, temp);
    const staged = await createOwned(temp, temps, async handle => { await handle.writeFile(bytes); await handle.sync(); });
    for (let attempt = 1; ; attempt++) {
      await check();
      for (const lock of locks) {
        const entry = await entryAt(lock.path);
        if (!entry || !same(entry, lock.identity!)) throw conflict(`${target.label} writer lock was removed; reload before saving`);
      }
      guard(target, temp);
      const entry = await entryAt(temp);
      if (!entry?.isFile() || entry.nlink !== 1n || entry.size !== BigInt(bytes.length) || !same(entry, staged.identity!)) throw unsafe(target);
      await current();
      try { await io().rename(temp, pathOf(target)); return committed; }
      catch (error) {
        if (io().platform !== 'win32' || !SHARING.includes(codeOf(error))) throw error;
        if (attempt >= MAX_ATTEMPTS) throw conflict(`${target.label} is in use by another program; try again`);
        await io().delay(RETRY_MS * attempt);
      }
    }
  } finally {
    for (const entry of [...temps, ...locks.reverse()]) await removeOwned(entry);
  }
}
