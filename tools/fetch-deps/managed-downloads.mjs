// The workspace's managed archive downloads: one verified compressed blob per SHA-256 under
// <workspace>/build/dependency-downloads/sha256/<hash>.archive, shared by every plugin of that workspace. Fetches and
// extractions hold a lease on the hash they read; after a successful sync, blobs no declared lock references and no
// live lease reads are removed. Every candidate this module inspects ends as one named outcome:
//   { owner, id, relative, state: 'removed' | 'kept' | 'failed', reason, error?, bytes? }
// `relative` is relative to the owner's root; `error` is sanitized (no workspace path). Nothing here imports the
// control panel: callers record the outcomes they receive.

import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { execFileSync } from 'node:child_process';
import { gitEnv } from './native-deps.mjs';

export const DOWNLOADS_OWNER = 'fetch-deps/managed-downloads';
export const PAYLOAD_OWNER = 'fetch-deps/workspace-payload';
export const MARKER = '.fetched-sha256';
export const INVENTORY = '.fetched-inventory.json';
const HASH = /^[0-9a-f]{64}$/;
const BLOB = /^([0-9a-f]{64})\.archive$/;
const LEASE = /^([0-9a-f]{64})\.(\d+)-[0-9a-f]{12}\.lease$/;
const OPERATION = /^(\d+)-[0-9a-f]{12}(?:\.partial)?$/;
const capabilities = new WeakSet();

/**
 * The exact archive root of one workspace. The returned object is the capability installArchive accepts for sharing
 * downloads; a plain string or a look-alike object never enables it.
 */
export function managedDownloadPaths(workspace) {
  if (typeof workspace !== 'string' || !path.isAbsolute(workspace)) throw new Error('Managed dependency downloads need an absolute workspace path');
  const ws = path.resolve(workspace), root = path.join(ws, 'build', 'dependency-downloads');
  const paths = Object.freeze({ workspace: ws, root, blobs: path.join(root, 'sha256'), leases: path.join(root, 'leases'), partial: path.join(root, 'partial'), work: path.join(root, 'work') });
  capabilities.add(paths);
  return paths;
}

export const isManagedDownloads = value => typeof value === 'object' && value !== null && capabilities.has(value);

export function blobPath(paths, hash) {
  if (!HASH.test(hash)) throw new Error('A managed download blob is named by a lowercase SHA-256');
  return path.join(paths.blobs, `${hash}.archive`);
}

const token = () => `${process.pid}-${randomBytes(6).toString('hex')}`;

export async function sha256File(file) {
  const h = createHash('sha256');
  await pipeline(createReadStream(file), h);
  return h.digest('hex');
}

async function lstatOrNull(p) {
  return fs.lstat(p).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
}

async function plainDirectory(dir, create) {
  let stat = await lstatOrNull(dir);
  if (!stat && create) { await fs.mkdir(dir).catch(error => { if (error.code !== 'EEXIST') throw error; }); stat = await lstatOrNull(dir); }
  if (!stat) return false;
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Managed dependency downloads must use plain directories inside the workspace');
  return true;
}

/** Checks (and with `create`, makes) the plain-directory chain from the workspace to the archive root. */
export async function checkedManagedRoot(paths, create = true) {
  if (!isManagedDownloads(paths)) throw new Error('Not a managed dependency download root');
  if (!await plainDirectory(paths.workspace, false)) throw new Error('The managed dependency workspace does not exist');
  for (const dir of [path.join(paths.workspace, 'build'), paths.root, paths.blobs, paths.leases, paths.partial, paths.work]) {
    if (!await plainDirectory(dir, create)) return false;
  }
  return true;
}

/** First line of an error without the owner's root path, prefixed with its code. */
export function sanitizedError(error, root) {
  let text = String(error?.message ?? error).split(/\r?\n/)[0];
  for (const form of [root, root.split(path.sep).join('/')]) text = text.split(form).join('<root>');
  return error?.code ? `${error.code}: ${text}` : text;
}

export function outcome(owner, relative, state, reason, extra = {}) {
  return { owner, id: `${owner}:${relative}`, relative, state, reason, ...extra };
}

/** The pauses between whole delete attempts while Windows still holds a file: a target still held after about 4 s is left. */
const HELD_PAUSES = [250, 500, 1000, 2000];

/**
 * Removes `target` and records the named result; a removal error is a failure, never a silent skip. Not fs.rm's
 * maxRetries: Node repeats them at every folder level, so one file a running build or host still holds kept this going
 * for minutes. A target still held is left for a later run (pruneStaging) and its failure is printed.
 */
export async function removeRecorded(cleanup, root, owner, relative, target, reason, extra = {}) {
  try {
    for (let attempt = 0; ; attempt++) {
      try { await fs.rm(target, { recursive: true, force: true }); break; } catch (error) {
        if (attempt >= HELD_PAUSES.length || !['EBUSY', 'EPERM', 'ENOTEMPTY'].includes(error.code)) throw error;
        await new Promise(resolve => setTimeout(resolve, HELD_PAUSES[attempt]));
      }
    }
    if (await lstatOrNull(target)) throw Object.assign(new Error('still present after removal'), { code: 'ENOTEMPTY' });
    cleanup.push(outcome(owner, relative, 'removed', reason, extra));
    return true;
  } catch (error) {
    cleanup.push(outcome(owner, relative, 'failed', reason, { ...extra, error: sanitizedError(error, root) }));
    return false;
  }
}

/** Whether a process still runs; a permission error is uncertainty and counts as running. */
function alive(pid) {
  if (pid === process.pid) return true;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; }
}

/** Holds `hash` for reading until the returned release runs. */
export async function acquireLease(paths, hash) {
  if (!HASH.test(hash)) throw new Error('A managed download lease names a lowercase SHA-256');
  const file = path.join(paths.leases, `${hash}.${token()}.lease`);
  await fs.writeFile(file, JSON.stringify({ version: 1, pid: process.pid, hash }), { flag: 'wx' });
  return () => fs.rm(file, { force: true });
}

/** Hashes with a live (or uncertain) lease. Leases of exited processes are removed, each with its outcome. */
export async function liveLeases(paths, cleanup) {
  const live = new Set();
  for (const name of await fs.readdir(paths.leases).catch(error => { if (error.code === 'ENOENT') return []; throw error; })) {
    const match = LEASE.exec(name);
    if (!match) { cleanup.push(outcome(DOWNLOADS_OWNER, `leases/${name}`, 'kept', 'unknown-entry')); continue; }
    if (alive(Number(match[2]))) { live.add(match[1]); continue; }
    await removeRecorded(cleanup, paths.workspace, DOWNLOADS_OWNER, `leases/${name}`, path.join(paths.leases, name), 'stale-lease');
  }
  return live;
}

function tarCommand() {
  // Windows ships bsdtar, which handles .tar.bz2. Call it by full path: a GNU tar from Git Bash earlier on PATH reads
  // "D:\..." as a remote host.
  return process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'tar.exe') : 'tar';
}

export function extractArchive(file, into) {
  try {
    execFileSync(tarCommand(), ['-xf', file, '-C', into, '--strip-components=1'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  } catch (error) {
    const detail = String(error.stderr ?? '').trim().split(/\r?\n/)[0];
    throw Object.assign(new Error(`archive extraction failed${detail ? `: ${detail}` : ''}`), { code: 'EEXTRACT' });
  }
}

/** Every entry of an extracted tree with its content hash (receipt files excluded), sorted. */
export async function treeInventory(dir) {
  const entries = [];
  const walk = async rel => {
    for (const e of await fs.readdir(rel ? path.join(dir, rel) : dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (!rel && (e.name === MARKER || e.name === INVENTORY)) continue;
      const full = path.join(dir, r);
      if (e.isSymbolicLink()) entries.push([r, `link:${await fs.readlink(full)}`]);
      else if (e.isDirectory()) { entries.push([`${r}/`, 'dir']); await walk(r); }
      else if (e.isFile()) entries.push([r, await sha256File(full)]);
      else entries.push([r, 'special']);
    }
  };
  await walk('');
  return entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

const sameInventory = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function readText(file) {
  return fs.readFile(file, 'utf8').then(text => text.trim(), error => { if (error.code === 'ENOENT') return null; throw error; });
}

/** A per-operation folder in the owned work root, named by this process (an exclusive mkdir, never a system temp). */
async function operationFolder(paths) {
  const dir = path.join(paths.work, token());
  await fs.mkdir(dir);
  return dir;
}

/**
 * What an existing extracted tree is. `verified`: its inventory receipt matches the files now (or, for a legacy tree
 * with only `.fetched-sha256`, the files equal a fresh extraction of the verified pinned blob, which then becomes its
 * receipt). `modified`: the files differ from what was extracted. `unverified`: nothing proves what it holds. A marker
 * alone is never proof, and nothing is downloaded to decide.
 */
export async function classifyTree(destDir, paths) {
  const marker = await readText(path.join(destDir, MARKER));
  if (!marker || !HASH.test(marker)) return { state: 'unverified', reason: 'no-fetch-receipt' };
  const recorded = await fs.readFile(path.join(destDir, INVENTORY), 'utf8').then(JSON.parse, () => null);
  if (recorded?.hash === marker && Array.isArray(recorded.entries)) {
    return sameInventory(await treeInventory(destDir), recorded.entries)
      ? { state: 'verified', hash: marker, reason: 'inventory-matches' }
      : { state: 'modified', hash: marker, reason: 'extracted-tree-modified' };
  }
  const blob = blobPath(paths, marker);
  if (!await lstatOrNull(blob)) return { state: 'unverified', hash: marker, reason: 'marker-only-without-pinned-archive' };
  const release = await acquireLease(paths, marker);
  try {
    if (await sha256File(blob) !== marker) return { state: 'unverified', hash: marker, reason: 'marker-only-pinned-archive-corrupt' };
    const scratch = await operationFolder(paths);
    try {
      extractArchive(blob, scratch);
      const expected = await treeInventory(scratch);
      if (!sameInventory(await treeInventory(destDir), expected)) return { state: 'modified', hash: marker, reason: 'extracted-tree-differs-from-pinned-archive' };
      await fs.writeFile(path.join(destDir, INVENTORY), JSON.stringify({ version: 1, hash: marker, entries: expected }));
      return { state: 'verified', hash: marker, reason: 'legacy-tree-adopted' };
    } finally { await fs.rm(scratch, { recursive: true, force: true }); }
  } finally { await release(); }
}

/**
 * Whether Git tracks anything at `target` (a file or folder). `none` when no Git checkout contains it; `unknown` when
 * one does but Git cannot answer. Uses the sanitized Git environment; never changes the checkout.
 */
export async function gitTracked(target) {
  let dir = path.dirname(target), inCheckout = false;
  for (;;) {
    if (await lstatOrNull(path.join(dir, '.git'))) { inCheckout = true; break; }
    const parent = path.dirname(dir); if (parent === dir) break; dir = parent;
  }
  if (!inCheckout) return { state: 'none', paths: [] };
  let cwd = path.dirname(target);
  while (!await lstatOrNull(cwd)) cwd = path.dirname(cwd);
  try {
    const out = execFileSync('git', ['ls-files', '-z', '--', path.relative(cwd, target) || '.'], { cwd, env: gitEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const paths = out.split('\0').filter(Boolean);
    return { state: paths.length ? 'tracked' : 'none', paths };
  } catch { return { state: 'unknown', paths: [] }; }
}

/**
 * The verified blob for a pinned `hash`, holding its lease (the caller releases it). Its bytes are hashed before
 * reuse; a blob that no longer hashes to its name is refused and removed, then fetched again by this same explicit
 * fetch. `verify(actual)` throws when a download is not the pinned archive.
 */
export async function verifiedBlob(paths, src, hash, { log, cleanup, verify }) {
  const release = await acquireLease(paths, hash);
  const blob = blobPath(paths, hash), relative = `sha256/${hash}.archive`;
  try {
    if (await lstatOrNull(blob)) {
      let actual;
      try { actual = await sha256File(blob); } catch (error) {
        cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'failed', 'blob-unreadable', { error: sanitizedError(error, paths.workspace) }));
        throw error;
      }
      if (actual === hash) {
        log('  reusing verified download');
        cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'reused-verified', { hash }));
        return { hash, blob, release };
      }
      if (!await removeRecorded(cleanup, paths.workspace, DOWNLOADS_OWNER, relative, blob, 'blob-corrupt', { hash })) {
        throw new Error(`[${src.id}] a corrupt managed download could not be removed`);
      }
    }
  } catch (error) { await release(); throw error; }
  await release();
  return downloadBlob(paths, src, { log, cleanup, verify });
}

/**
 * Downloads `src` into an owned partial file, checks it with `verify(actual, file)`, leases its hash and publishes it
 * as the blob without replacing one a concurrent fetch stored first; the stored bytes are read back and hashed.
 * Returns `{ hash, blob, release }`. The partial file is always removed (a named outcome).
 */
export async function downloadBlob(paths, src, { log, cleanup, verify }) {
  log(`  downloading ${src.url}`);
  const partial = path.join(paths.partial, `${token()}.partial`), partialRelative = `partial/${path.basename(partial)}`;
  let release = null;
  try {
    const res = await fetch(src.url);
    if (!res.ok) throw new Error(`[${src.id}] download failed: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(partial, { flags: 'wx' }));
    const hash = await sha256File(partial);
    await verify(hash, partial);
    release = await acquireLease(paths, hash);
    const blob = blobPath(paths, hash), relative = `sha256/${hash}.archive`;
    try { await fs.link(partial, blob); } catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (await sha256File(blob) !== hash) {
      await removeRecorded(cleanup, paths.workspace, DOWNLOADS_OWNER, relative, blob, 'blob-corrupt', { hash });
      throw new Error(`[${src.id}] the managed download did not read back as stored`);
    }
    cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'downloaded-verified', { hash }));
    return { hash, blob, release };
  } catch (error) {
    if (release) await release();
    throw error;
  } finally {
    if (await lstatOrNull(partial)) await removeRecorded(cleanup, paths.workspace, DOWNLOADS_OWNER, partialRelative, partial, 'operation-partial');
  }
}

/**
 * Removes owned leftovers that no current operation uses: blobs whose hash no declared lock references, partial and
 * work folders of exited processes, stale leases. `declared` is the set of every SHA-256 the workspace's locks pin
 * (null when they could not all be read: then nothing is removed and each blob is a named failure). Never fetches.
 */
export async function pruneManagedDownloads(paths, declared, { closureError = null } = {}) {
  const cleanup = [];
  if (!await checkedManagedRoot(paths, false)) return cleanup;
  const live = await liveLeases(paths, cleanup);
  const tracked = await gitTracked(paths.blobs);
  const trackedNames = new Set(tracked.paths.map(p => p.split('/').pop()));
  for (const name of (await fs.readdir(paths.blobs)).sort()) {
    const relative = `sha256/${name}`, file = path.join(paths.blobs, name), match = BLOB.exec(name);
    const stat = await lstatOrNull(file);
    if (!match || !stat?.isFile()) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'unknown-entry')); continue; }
    const extra = { hash: match[1], bytes: stat.size };
    if (tracked.state === 'unknown') { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'git-state-unknown', extra)); continue; }
    if (trackedNames.has(name)) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'git-tracked', extra)); continue; }
    if (!declared) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'failed', 'declared-locks-unreadable', { ...extra, error: closureError ? sanitizedError(closureError, paths.workspace) : 'unknown' })); continue; }
    if (declared.has(match[1])) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'declared-pin', extra)); continue; }
    if (live.has(match[1])) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'in-use', extra)); continue; }
    let actual;
    try { actual = await sha256File(file); } catch (error) {
      cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'failed', 'blob-unreadable', { ...extra, error: sanitizedError(error, paths.workspace) })); continue;
    }
    if (actual !== match[1]) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'content-does-not-match-name', extra)); continue; }
    // A reader that started after the first look holds a lease now: look again just before removing.
    if ((await liveLeases(paths, cleanup)).has(match[1])) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'in-use', extra)); continue; }
    await removeRecorded(cleanup, paths.workspace, DOWNLOADS_OWNER, relative, file, 'obsolete-unreferenced', extra);
  }
  for (const [folder, dir] of [['partial', paths.partial], ['work', paths.work]]) {
    for (const name of (await fs.readdir(dir)).sort()) {
      const relative = `${folder}/${name}`, match = OPERATION.exec(name);
      if (!match) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'unknown-entry')); continue; }
      if (alive(Number(match[1]))) { cleanup.push(outcome(DOWNLOADS_OWNER, relative, 'kept', 'in-use')); continue; }
      await removeRecorded(cleanup, paths.workspace, DOWNLOADS_OWNER, relative, path.join(dir, name), 'stale-operation');
    }
  }
  return cleanup;
}

/** Owned staging/retired siblings of `destDir` left by an exited process. */
export async function pruneStaging(destDir, root, paths, cleanup) {
  const parent = path.dirname(destDir), base = path.basename(destDir);
  const pattern = new RegExp(`^\\.${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.(?:next|old)-(\\d+)-[0-9a-f]{12}$`);
  for (const name of await fs.readdir(parent).catch(() => [])) {
    const match = pattern.exec(name);
    if (!match || alive(Number(match[1]))) continue;
    await removeRecorded(cleanup, paths.workspace, PAYLOAD_OWNER, path.relative(root, path.join(parent, name)).split(path.sep).join('/'), path.join(parent, name), 'stale-staging');
  }
}

export const stagingName = (destDir, kind) => path.join(path.dirname(destDir), `.${path.basename(destDir)}.${kind}-${token()}`);
