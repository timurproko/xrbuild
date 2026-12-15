// One-time preservation of development signing identities found in an old development sandbox (primary or backup),
// before that sandbox may be retired or deleted. This is the only operation that reads development secret bytes, and only
// inside the admitted sandbox: never its recorded source, the real home or any other owner.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  acquireDevelopmentStoreUse, developmentIdentityResetTime, developmentIdentityRoot, openDevelopmentStore, readDevelopmentIdentityIndex, withDevelopmentIdentityIndex, type DevelopmentIdentityIndex, type StoreOptions,
} from './dev-identity-store.ts';
import { plainDirectoryParents, privateRestriction } from './private-storage.ts';

const PACKAGE_ID = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/;
const PLUGIN_ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
/** Fixed names and bounded sizes; anything else in an identity folder is not admitted. */
const MEMBERS: Record<string, number> = { 'android.keystore': 8 * 1024 * 1024, 'secret.json': 64 * 1024 };
export const MIGRATION_RECEIPT = 'identity-migration.json';

/** Old private material whose development origin cannot be proven: never imported, never silently discarded. */
export class IdentityProvenanceRefusal extends Error {
  constructor(message: string) { super(message); this.name = 'IdentityProvenanceRefusal'; }
}

interface Candidate { plugin: string; packageId: string; files: Array<{ name: string; file: string }> }
interface Snapshot { root: string; isolated: boolean }

async function plainFile(file: string, limit: number) {
  const stat = await fs.lstat(file, { bigint: true });
  // nlink 1 means no hardlink alias anywhere (source, real home or store); links and special files are refused.
  if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n) throw new Error('Development identity files must be plain, unlinked files');
  if (stat.size > BigInt(limit)) throw new Error('Development identity file exceeds its size bound');
  return stat;
}
async function readChecked(file: string, limit: number): Promise<Buffer> {
  await plainDirectoryParents(path.dirname(file));
  const before = await plainFile(file, limit);
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat({ bigint: true });
    if (opened.dev !== before.dev || opened.ino !== before.ino || opened.nlink !== 1n) throw new Error('Development identity file changed while opening');
    const bytes = await handle.readFile();
    const after = await handle.stat({ bigint: true }), named = await fs.lstat(file, { bigint: true });
    await plainDirectoryParents(path.dirname(file));
    if (BigInt(bytes.length) !== opened.size || after.size !== opened.size || after.mtimeNs !== opened.mtimeNs || after.nlink !== 1n || named.nlink !== 1n || named.ino !== opened.ino || named.dev !== opened.dev) throw new Error('Development identity file changed while reading');
    return bytes;
  } finally { await handle.close(); }
}
const absent = (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; };

/** Reads only the sandbox's own receipt: its isolation flag is the minimum provenance evidence. */
async function admitSnapshot(root: string): Promise<Snapshot & { created: number }> {
  await plainDirectoryParents(root);
  const receiptFile = path.join(root, 'snapshot.json');
  const stat = await fs.lstat(receiptFile).catch(absent);
  if (!stat || !stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new IdentityProvenanceRefusal(`Development sandbox has no plain receipt; its identities cannot be admitted: ${root}`);
  let receipt: { version?: unknown; signingFileIsolation?: unknown; created?: unknown };
  try { receipt = JSON.parse((await readChecked(receiptFile, 64 * 1024)).toString('utf8')); } catch { throw new IdentityProvenanceRefusal(`Development sandbox receipt is unreadable: ${root}`); }
  if (receipt.version !== 1) throw new IdentityProvenanceRefusal(`Development sandbox receipt has an unsupported version: ${root}`);
  return { root, isolated: receipt.signingFileIsolation === 1, created: typeof receipt.created === 'string' ? Date.parse(receipt.created) : NaN };
}

/** Metadata-only enumeration of `workspace/config/plugins/<plugin>/signing/<package ID>/` inside the sandbox itself. */
async function assertSnapshotDirectory(snapshot: Snapshot, dir: string): Promise<void> {
  const relative = path.relative(snapshot.root, dir);
  if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Development signing storage escapes its admitted sandbox');
  // Validate all intervening parents BEFORE enumeration. A plain leaf under a workspace junction is not dev provenance.
  await plainDirectoryParents(dir);
  const real = await fs.realpath(dir).catch(absent);
  if (real && (process.platform === 'win32' ? real.toLowerCase() !== path.resolve(dir).toLowerCase() : real !== path.resolve(dir))) throw new Error('Development signing storage has a foreign canonical owner');
}
async function candidates(snapshot: Snapshot): Promise<Candidate[]> {
  const plugins = path.join(snapshot.root, 'workspace', 'config', 'plugins'), found: Candidate[] = [];
  await assertSnapshotDirectory(snapshot, plugins);
  for (const plugin of await fs.readdir(plugins, { withFileTypes: true }).catch(absent) ?? []) {
    if (!plugin.isDirectory() || plugin.isSymbolicLink() || !PLUGIN_ID.test(plugin.name)) throw new Error('Development signing folders must be plain');
    const signing = path.join(plugins, plugin.name, 'signing');
    await assertSnapshotDirectory(snapshot, signing);
    const entries = await fs.readdir(signing, { withFileTypes: true }).catch(absent);
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.name === '.control') continue;
      // A crashed generation is never a finished identity; it is preserved like a partial one only if it holds key bytes.
      if (entry.isSymbolicLink() || !entry.isDirectory()) throw new Error('Development signing storage must be plain folders');
      const generation = /^\.(.+)\.preparing-/.exec(entry.name)?.[1];
      const packageId = generation ?? entry.name;
      if (!PACKAGE_ID.test(packageId)) throw new Error(`Unrecognized development signing folder: ${entry.name}`);
      const dir = path.join(signing, entry.name), files: Candidate['files'] = [];
      await assertSnapshotDirectory(snapshot, dir);
      for (const member of await fs.readdir(dir)) {
        if (!(member in MEMBERS)) { if (member === 'operation.lock') continue; throw new Error(`Unrecognized file in development signing folder: ${member}`); }
        await plainFile(path.join(dir, member), MEMBERS[member]);
        files.push({ name: member, file: path.join(dir, member) });
      }
      if (files.length) found.push({ plugin: plugin.name, packageId, files: files.sort((a, b) => a.name.localeCompare(b.name)) });
    }
  }
  return found;
}

const digest = (members: Array<{ name: string; bytes: Buffer }>) => createHash('sha256').update(JSON.stringify(members.map(m => [m.name, createHash('sha256').update(m.bytes).digest('hex')]))).digest('hex');
interface EntryRecord { packageId: string; plugin: string; origin: 'migrated'; digest: string; complete: boolean; staged: string }

/**
 * Entries published but not yet indexed (a crash between publication and the index commit) are adopted from their own
 * private record, so a restarted migration neither loses nor duplicates them.
 */
async function adoptUnindexed(root: string, index: DevelopmentIdentityIndex): Promise<void> {
  const entries = path.join(root, 'entries');
  for (const name of await fs.readdir(entries).catch(absent) ?? []) {
    if (!/^[0-9a-f]{8}$/.test(name) || index.entries[name]) continue;
    const record = await fs.readFile(path.join(entries, name, 'entry.json'), 'utf8').then(text => JSON.parse(text) as EntryRecord, () => null);
    if (record?.origin !== 'migrated' || !PACKAGE_ID.test(record.packageId)) continue;
    index.entries[name] = { created: new Date().toISOString(), state: record.complete ? 'usable' : 'preserved-unverified', origin: 'migrated', packageId: record.packageId, digest: record.digest };
  }
}

export interface PreservationResult {
  /** Every candidate is committed in the store: the sandbox's own key bytes are now redundant. */
  disposable: true;
  entries: Array<{ packageId: string; ref: string; state: 'usable' | 'preserved-unverified'; reused: boolean }>;
}

/**
 * Preserves every development identity of one old sandbox (call it for the primary and for each backup) in the store
 * of `home`, binding them to `lineage`. Run it under the sandbox group's lease, before refresh retires the sandbox or a
 * collector or wipe deletes it. Each identity is copied through checked handles into private staging, synced, read
 * back and compared, then published once and committed to the index; identical identities are reused, different ones
 * are kept as separate entries. A pre-isolation sandbox holding private material is refused: its origin cannot be
 * proven, and it is neither imported nor discarded. Throws on any failure: the caller must not delete the sandbox.
 */
export async function preserveLegacyDevIdentities(snapshotRoot: string, home: string, lineage: string, options: StoreOptions & { writeReceipt?: boolean } = {}): Promise<PreservationResult> {
  // Metadata-only enumeration first: a sandbox holding no identity files has nothing to preserve, receipt or not.
  if (!(await candidates({ root: path.resolve(snapshotRoot), isolated: false })).length) return { disposable: true, entries: [] };
  const snapshot = await admitSnapshot(path.resolve(snapshotRoot));
  const found = await candidates(snapshot);
  if (!found.length) return { disposable: true, entries: [] };
  // After an explicit reset, identities in sandboxes made before it were deliberately removed: never resurrect them.
  const reset = await developmentIdentityResetTime(home, options);
  if (reset !== null && !(snapshot.created > reset)) return { disposable: true, entries: [] };
  if (!snapshot.isolated) throw new IdentityProvenanceRefusal('Security refusal: this development sandbox predates signing-file identity isolation and holds signing files whose development origin cannot be proven. They were not imported and were not deleted. To discard them, run the development wipe with --include-identity (apps signed with them must then be uninstalled from the headset).');
  const store = await openDevelopmentStore(home, options), root = store.root;
  if (root !== developmentIdentityRoot(home)) throw new Error('Unexpected development identity store');
  const use = await acquireDevelopmentStoreUse(home);
  try {
  const restrict = options.restrict ?? privateRestriction;
  const staging = path.join(root, '.staging');
  await fs.mkdir(staging, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
  const result: PreservationResult['entries'] = [];
  for (const candidate of found) {
    const members = await Promise.all(candidate.files.map(async ({ name, file }) => {
      await assertSnapshotDirectory(snapshot, path.dirname(file));
      await restrict(path.dirname(file)); await restrict(file);
      return { name, bytes: await readChecked(file, MEMBERS[name]) };
    }));
    const sum = digest(members), complete = members.length === 2;
    const existing = Object.entries((await readDevelopmentIdentityIndex(root)).entries).find(([, entry]) => entry.packageId === candidate.packageId && entry.digest === sum);
    let ref = existing?.[0], reused = !!existing;
    if (!ref) {
      // Private staging on the store's own filesystem, then one same-volume rename: no cross-volume rename of secrets.
      const stage = path.join(staging, randomUUID().slice(0, 8));
      await fs.mkdir(stage, { mode: 0o700 });
      try {
        await (options.restrict ?? privateRestriction)(stage, { create: true });
        for (const member of members) {
          const target = path.join(stage, member.name), output = await fs.open(target, 'wx', 0o600);
          try { await restrict(target, { create: true }); await output.writeFile(member.bytes); await output.sync(); } finally { await output.close(); }
          if (!(await readChecked(target, MEMBERS[member.name])).equals(member.bytes)) throw new Error('Development identity copy did not read back identically');
        }
        const record: EntryRecord = { packageId: candidate.packageId, plugin: candidate.plugin, origin: 'migrated', digest: sum, complete, staged: new Date().toISOString() };
        const recordFile = await fs.open(path.join(stage, 'entry.json'), 'wx', 0o600);
        try { await restrict(path.join(stage, 'entry.json'), { create: true }); await recordFile.writeFile(JSON.stringify(record)); await recordFile.sync(); } finally { await recordFile.close(); }
        await fs.mkdir(path.join(root, 'entries'), { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'EEXIST') throw e; });
        let name: string;
        do name = randomBytes(4).toString('hex'); while (await fs.lstat(path.join(root, 'entries', name)).catch(absent));
        await fs.rename(stage, path.join(root, 'entries', name));
        ref = name;
      } catch (error) { await fs.rm(stage, { recursive: true, force: true }); throw error; } // our own uncommitted copy; the sandbox still holds the original
    }
    const committed = ref;
    await withDevelopmentIdentityIndex(root, async index => {
      // A digest in the index is not evidence that the only preserved copy still exists. Revalidate under the commit
      // lock before returning disposal authority, for reused as well as newly published destinations.
      try { await verifyPreservedEntry(root, committed, candidate.packageId, sum, members, restrict); }
      catch { throw new Error('Preserved development identity copy is unavailable or changed; preserve the sandbox and restore the original store from a private backup.'); }
      adoptUnindexedSync(index, committed, candidate.packageId, sum, complete);
      // The first preserved identity becomes the app's default and this lineage's binding; distinct older ones stay.
      index.defaults[candidate.packageId] ??= committed;
      (index.lineages[lineage] ??= {})[candidate.packageId] ??= committed;
    }, options.restrict);
    result.push({ packageId: candidate.packageId, ref: committed, state: complete ? 'usable' : 'preserved-unverified', reused });
  }
  // Diagnostic only. Refresh and cleanup need the durable store commit above, not a write to the old tree.
  if (options.writeReceipt !== false) {
    const receipt = path.join(snapshot.root, MIGRATION_RECEIPT), temporary = `${receipt}.${randomUUID().slice(0, 8)}.tmp`;
    await plainDirectoryParents(snapshot.root);
    await fs.writeFile(temporary, JSON.stringify({ identityStoreVersion: 1, entries: result.map(({ packageId, ref }) => ({ packageId, ref })) }), { flag: 'wx' });
    try { await fs.rename(temporary, receipt); } catch (error) { await fs.unlink(temporary).catch(() => {}); throw error; }
  }
  return { disposable: true, entries: result };
  } finally { await use.release(); }
}
async function verifyPreservedEntry(root: string, ref: string, packageId: string, sum: string, members: Array<{ name: string; bytes: Buffer }>, restrict: NonNullable<StoreOptions['restrict']>): Promise<void> {
  if (!/^[0-9a-f]{8}$/.test(ref)) throw new Error('Invalid preserved development identity reference; preserve the sandbox');
  const dir = path.join(root, 'entries', ref);
  await plainDirectoryParents(dir); await restrict(dir);
  const names = (await fs.readdir(dir)).sort(), expected = [...members.map(member => member.name), 'entry.json'].sort();
  if (JSON.stringify(names) !== JSON.stringify(expected)) throw new Error('Preserved development identity membership changed; preserve the sandbox and restore the original store');
  for (const member of members) {
    const file = path.join(dir, member.name); await restrict(file);
    if (!(await readChecked(file, MEMBERS[member.name])).equals(member.bytes)) throw new Error('Preserved development identity bytes differ; preserve the sandbox and restore the original store');
  }
  const recordFile = path.join(dir, 'entry.json'); await restrict(recordFile);
  const record = JSON.parse((await readChecked(recordFile, 64 * 1024)).toString('utf8')) as EntryRecord;
  if (record.origin !== 'migrated' || record.packageId !== packageId || record.digest !== sum) throw new Error('Preserved development identity record changed; preserve the sandbox');
}
function adoptUnindexedSync(index: DevelopmentIdentityIndex, ref: string, packageId: string, sum: string, complete: boolean): void {
  index.entries[ref] ??= { created: new Date().toISOString(), state: complete ? 'usable' : 'preserved-unverified', origin: 'migrated', packageId, digest: sum };
}

/** Restart recovery: index entries published by an interrupted migration, and drop its uncommitted staging copies. */
export async function recoverDevelopmentIdentityStore(home: string, options: StoreOptions = {}): Promise<void> {
  const root = (await openDevelopmentStore(home, options)).root;
  await withDevelopmentIdentityIndex(root, index => adoptUnindexed(root, index), options.restrict);
  for (const name of await fs.readdir(path.join(root, '.staging')).catch(absent) ?? []) await fs.rm(path.join(root, '.staging', name), { recursive: true, force: true });
}
