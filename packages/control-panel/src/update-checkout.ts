// Ordinary fast-forward first. Only incoming protected data that differs locally needs a projected checkout.
// The special case publishes one immutable directory before any source write; there is no mutable phase journal.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { GitRunner } from './update.ts';
import { ownProcessBirth, recordedOwnerAlive } from './process-owner.ts';

export const CHECKOUT_JOURNAL = 'xrb-update-checkout';
export const BACKUP_PREFIX = 'refs/xrb-update/backup/';
export const backupRef = (branch: string, before: string) => `${BACKUP_PREFIX}${branch}-${before.slice(0, 12)}`;
export interface Entry { mode: string; oid: string; file: string }
// `followed` lists workspace data files that take incoming changes; `merged` lists edited files that stay as they are during the checkout
// and receive the incoming change just before the journal is retired, so a failed write is redone from this list. A resumed checkout must
// protect exactly what the first attempt did.
// `adopted` is the backup ref of a move past local commits that a merged pull request already carries (`adoptedPrs` names them): the one case where `before` is not an ancestor of `target`.
interface Journal { version: 1 | 2 | 3 | 4 | 5; before: string; target: string; branch: string; projected: string; workspaceLock?: boolean; workspaceData?: boolean; followed?: string[]; merged?: string[]; adopted?: string; adoptedPrs?: string[]; carried?: number; heldBackup?: HeldBackup }
export interface HeldBackup { ref: string; commit: string; files?: string[]; contents?: Record<string, string> }
export const records = (text: string) => text.split('\0').filter(Boolean);
export const treeEntries = (text: string): Entry[] => records(text).map(record => {
  const match = /^(\d+) (?:blob|commit) ([0-9a-f]+)\t([\s\S]+)$/.exec(record);
  if (!match) throw new Error('Cannot inspect the fetched tree safely');
  return { mode: match[1]!, oid: match[2]!, file: match[3]! };
});
export const key = (file: string) => process.platform === 'win32' ? file.toLowerCase() : file;
const overlaps = (a: string, b: string) => key(a) === key(b) || key(a).startsWith(`${key(b)}/`) || key(b).startsWith(`${key(a)}/`);
export const keptWorkspacePath = (file: string) => /^(?:pnpm-lock\.yaml|projects|config|\.xrb-layout\.lock)$/.test(key(file))
  || /^xrb-(?:plugins|panel)\.json(?:$|\.lock$|\.[^/]+\.tmp$)/.test(key(file))
  || /^\.xrb-manifest-[^/]+\.tmp$/.test(key(file)) || key(file).startsWith('projects/') || key(file).startsWith('config/');
const protectedBy = (journal: { workspaceLock?: boolean; workspaceData?: boolean; followed?: string[]; merged?: string[]; heldBackup?: HeldBackup }) => {
  const followed = new Set((journal.followed ?? []).map(key)), merged = new Set((journal.merged ?? []).map(key));
  const held = new Set((journal.heldBackup?.files ?? []).map(key));
  return (file: string) => !held.has(key(file)) && (merged.has(key(file)) || journal.workspaceData !== false && keptWorkspacePath(file) && !followed.has(key(file))
    && (journal.workspaceLock !== false || key(file) !== 'pnpm-lock.yaml'));
};

export class CheckoutRefusal extends Error {
  readonly output: string;
  readonly files: string[];
  readonly outputLogged: boolean;
  constructor(output: string, files: string[] = [], outputLogged = false) {
    super(files.length ? `Incoming source changes would overwrite local work in ${files.slice(0, 4).map(file => JSON.stringify(file)).join(', ')}${files.length > 4 ? ', …' : ''}; preserve or reconcile those files and retry Update.`
      : 'Git could not fast-forward safely; inspect git status and retry Update.');
    this.output = output; this.files = files; this.outputLogged = outputLogged;
  }
}
export interface CheckoutOptions {
  git: GitRunner; workspace: boolean; workspaceLock?: boolean; journaled?: boolean; followed?: string[]; merged?: string[]; adopted?: { ref: string; prs: string[]; carried?: number }; heldBackup?: HeldBackup; before: string; target: string; branch: string;
  ensureUnchanged: () => Promise<void>; line: (line: string) => void;
}
export function commands(dir: string, git: GitRunner, index?: string) {
  const run = (args: string[], input?: string) => git(args, dir, { input, raw: true, env: { GIT_OPTIONAL_LOCKS: '0', ...(index ? { GIT_INDEX_FILE: index } : {}) } });
  const checked = async (args: string[], input?: string) => {
    const result = await run(args, input);
    if (result.code) throw new CheckoutRefusal(result.output);
    return result.output;
  };
  return { run, checked };
}
const exists = (file: string) => fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });

/**
 * Where Git keeps each named file of the checkout at `dir`, from one Git start, or null when Git does not name one path
 * per name: rev-parse prints a line per --git-path in the order asked, and every Git start can take a few hundred
 * milliseconds on Windows. `read` runs Git there and returns its output.
 */
async function gitPaths(dir: string, read: (args: string[]) => Promise<string>, names: readonly string[]): Promise<string[] | null> {
  const lines = (await read(['rev-parse', ...names.flatMap(name => ['--git-path', name])])).trimEnd().split('\n');
  return lines.length === names.length ? lines.map(line => path.resolve(dir, line.trim())) : null;
}
/**
 * Where Git keeps each of `names` in the checkout at `dir`: one Git start when Git names one path per name, else one start
 * per name, so an unexpected answer never shifts a path onto the wrong name.
 */
export async function operationPaths(dir: string, read: (args: string[]) => Promise<string>, names: readonly string[]): Promise<string[]> {
  const batched = await gitPaths(dir, read, names);
  if (batched) return batched;
  const paths: string[] = [];
  for (const name of names) paths.push(path.resolve(dir, (await read(['rev-parse', '--git-path', name])).trim()));
  return paths;
}
/** What Git keeps under its folder while a merge, cherry-pick, revert, rebase, sequence or bisect is unfinished. */
const OPERATION_FILES = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START'];
/**
 * Says whether a Git operation is unfinished in the checkout at `dir`, or null when Git or the file system cannot tell.
 * Where Git keeps the operations' files is asked once for the check's life, since the Git folder does not move during one
 * Update; each call still looks for every file.
 */
export function unfinishedOperationCheck(dir: string, read: (args: string[]) => Promise<string>): () => Promise<boolean | null> {
  let located: Promise<string[] | null> | undefined;
  return async () => {
    const files = await (located ??= gitPaths(dir, read, OPERATION_FILES));
    if (!files) return null;
    for (const file of files) {
      const found = await fs.lstat(file).then(() => true, error => error.code === 'ENOENT' ? false : null);
      if (found !== false) return found;
    }
    return false;
  };
}

/**
 * How a working path can take a text merge: `plain` is a regular file whose parent folders are all real folders inside the checkout,
 * `other` a link, folder or special file at the path or in any parent (a text merge would follow or replace it), `absent` nothing there.
 */
async function workingKind(dir: string, file: string): Promise<'plain' | 'other' | 'absent'> {
  const parts = file.split(/[\\/]/).filter(Boolean);
  let current = dir;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch(error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null; throw error; });
    if (!stat) return 'absent';
    if (index === parts.length - 1) return stat.isFile() ? 'plain' : 'other';
    if (!stat.isDirectory()) return 'other';
  }
  return 'absent';
}
export const regularModes = new Set(['100644', '100755']);
export interface MergeResult { merged: string[]; clashed: string[]; staged: Entry[] }
/**
 * Three-way merges `base`→`theirs` into each file's current working bytes with `git merge-file`; it exits 0 only when no
 * hunk clashes (a binary file fails too). A file with an entry in `staged` is merged the same way from that staged blob and
 * clashes when either side does; the merged blob is returned as the entry the index should keep. With `write`, a clean working
 * result replaces the file atomically so an interrupted write never loses the only copy of the person's edit. Merging a file
 * that already holds the incoming change is clean and changes nothing, so an interrupted write can simply run again.
 * Files that no longer exist stay absent: a deliberate deletion is not a clash.
 */
export async function mergeIntoWorkingCopy(dir: string, git: GitRunner, base: string, theirs: string, files: string[], write: boolean, staged = new Map<string, Entry>()): Promise<MergeResult> {
  const result: MergeResult = { merged: [], clashed: [], staged: [] };
  const present: string[] = [];
  for (const file of files) {
    const kind = await workingKind(dir, file);
    if (kind === 'other') result.clashed.push(file);
    else if (kind === 'plain') present.push(file);
  }
  if (!present.length) return result;
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-update-merge-'));
  try {
    // checkout-index writes the exact bytes with the working copy's line-ending rules, which Git's blob output to a pipe would not.
    const extract = async (name: string, from: { commit: string } | { entry: Entry }, only: string[]) => {
      const index = path.join(scratch, `${name}.index`), out = `${path.join(scratch, name)}/`;
      if ('commit' in from) await commands(dir, git, index).checked(['read-tree', from.commit]);
      else await commands(dir, git, index).checked(['update-index', '-z', '--add', '--index-info'], `${from.entry.mode} ${from.entry.oid}\t${from.entry.file}\0`);
      await commands(dir, git, index).checked(['checkout-index', '-f', `--prefix=${out}`, '--', ...only]);
      return out;
    };
    const baseDir = await extract('base', { commit: base }, present), theirsDir = await extract('theirs', { commit: theirs }, present);
    let count = 0;
    for (const file of present) {
      const ours = path.join(scratch, 'ours', file), target = path.join(dir, file);
      if (await workingKind(dir, file) !== 'plain') { result.clashed.push(file); continue; }
      await fs.mkdir(path.dirname(ours), { recursive: true });
      await fs.copyFile(target, ours);
      const merge = (mine: string) => commands(dir, git).run(['merge-file', mine, path.join(baseDir, file), path.join(theirsDir, file)]);
      if ((await merge(ours)).code !== 0) { result.clashed.push(file); continue; }
      const entry = staged.get(file);
      if (entry && !regularModes.has(entry.mode)) { result.clashed.push(file); continue; }
      if (entry) {
        const mine = path.join(await extract(`staged-${count++}`, { entry }, [file]), file);
        if ((await merge(mine)).code !== 0) { result.clashed.push(file); continue; }
        const oid = (await commands(dir, git).checked(['hash-object', '-w', '--path', file, '--', mine])).trim();
        result.staged.push({ mode: entry.mode, oid, file });
      }
      if (write) {
        // Rechecked at publication: a parent that became a link while the merge ran must not receive the rename.
        if (await workingKind(dir, file) !== 'plain') { result.clashed.push(file); continue; }
        const next = `${target}.xrb-merge-${process.pid}`, mode = (await fs.stat(target)).mode;
        try { await fs.copyFile(ours, next); await fs.chmod(next, mode); await fs.rename(next, target); } finally { await fs.rm(next, { force: true }); }
      }
      result.merged.push(file);
    }
  } finally { await fs.rm(scratch, { recursive: true, force: true }); }
  return result;
}
/** The stage-0 index entries of `files`; a file without one (not staged, or mid-merge) is absent from the answer. */
export async function indexEntries(dir: string, git: GitRunner, files: string[]): Promise<Map<string, Entry>> {
  const found = new Map<string, Entry>();
  if (!files.length) return found;
  const magic = process.platform === 'win32' ? ':(literal,icase)' : ':(literal)';
  for (const record of records(await commands(dir, git).checked(['ls-files', '--stage', '-z', '--', ...files.map(file => `${magic}${file}`)]))) {
    const match = /^(\d+) ([0-9a-f]+) 0\t([\s\S]+)$/.exec(record);
    if (match) found.set(match[3]!, { mode: match[1]!, oid: match[2]!, file: match[3]! });
  }
  return found;
}
async function regular(file: string, linked = false) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.isSymbolicLink() || !linked && stat.nlink !== 1) throw new Error(`Unsafe Update transaction file: ${path.basename(file)}`);
}
async function stagedEntries(dir: string, git: GitRunner, index: string): Promise<Entry[]> {
  return records(await commands(dir, git, index).checked(['ls-files', '--stage', '-z'])).map(record => {
    const match = /^(\d+) ([0-9a-f]+) 0\t([\s\S]+)$/.exec(record);
    if (!match) throw new Error('Unmerged index; finish the existing merge before Update');
    return { mode: match[1]!, oid: match[2]!, file: match[3]! };
  });
}
async function replaceEntries(dir: string, git: GitRunner, index: string, entries: Entry[], select: (file: string) => boolean) {
  const current = await stagedEntries(dir, git, index), zero = '0'.repeat(entries[0]?.oid.length ?? current[0]?.oid.length ?? 40);
  const changes = [...current.filter(entry => select(entry.file)).map(entry => `0 ${zero}\t${entry.file}\0`),
    ...entries.filter(entry => select(entry.file)).map(entry => `${entry.mode} ${entry.oid}\t${entry.file}\0`)];
  if (changes.length) await commands(dir, git, index).checked(['update-index', '-z', '--index-info'], changes.join(''));
}
async function transactionPaths(dir: string, git: GitRunner) {
  const [index, root] = await gitPaths(dir, commands(dir, git).checked, ['index', CHECKOUT_JOURNAL]) ?? [];
  if (!index || !root) throw new Error('Git did not name the index and checkout journal; nothing was changed');
  return { index, root };
}
async function durableWrite(file: string, text: string) {
  const handle = await fs.open(file, 'wx');
  try { await handle.writeFile(text); await handle.sync(); } finally { await handle.close(); }
}
const identity = async (file: string) => { const stat = await fs.lstat(file, { bigint: true }); return `${stat.dev}:${stat.ino}`; };
const sameIdentity = async (file: string, id: string) => await exists(file) && await identity(file) === id;
const leasePattern = /^lease-(\d+)-(?:p(\d+)-)?[a-f0-9-]+\.index$/;
const scratchPattern = /^(?:lease|working|recovery)-\d+-(?:p\d+-)?[a-f0-9-]+\.index(?:\.lock)?$/;
const fixedFiles = new Set(['journal.json', 'journal.next', 'original.index', 'working.index', 'final.index', 'projected.index', 'projection.index', 'recovery.index', 'owner.json']);
async function ownedDirectory(root: string) {
  const stat = await fs.lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Unsafe Update checkout journal directory');
  const names = await fs.readdir(root);
  for (const name of names) {
    if (!fixedFiles.has(name) && !scratchPattern.test(name) && !/^(?:working|final|projection|recovery)\.index\.lock$/.test(name))
      throw new Error('Unknown file in Update checkout journal; it was preserved');
    await regular(path.join(root, name), leasePattern.test(name));
  }
  return names;
}
// A hard link publishes complete lock bytes AND recoverable ownership in one operation. No owner-file write window.
async function recoverLock(root: string, index: string) {
  if (!await exists(`${index}.lock`)) return;
  const lockId = await identity(`${index}.lock`);
  for (const name of await fs.readdir(root)) {
    const match = leasePattern.exec(name);
    if (match && await identity(path.join(root, name)) === lockId) {
      if (await recordedOwnerAlive(Number(match[1]), match[2])) throw new Error('Git index lock is active; retry Update when the previous command finishes');
      await fs.unlink(`${index}.lock`); return;
    }
  }
  // Compatibility with the previous token-based journal, including its interrupted journal.next publication.
  if (await exists(path.join(root, 'owner.json'))) {
    const owner = JSON.parse(await fs.readFile(path.join(root, 'owner.json'), 'utf8')) as { pid: number; token: string; inode: string; device: string };
    const bytes = await fs.readFile(`${index}.lock`), final = path.join(root, 'final.index');
    if (Number.isInteger(owner.pid) && owner.pid > 0 && `${owner.device}:${owner.inode}` === lockId && !await recordedOwnerAlive(owner.pid)
      && (bytes.toString() === owner.token || await exists(final) && bytes.equals(await fs.readFile(final)))) {
      await fs.unlink(`${index}.lock`); return;
    }
  }
  throw new Error('Git index lock is not owned by this Update; it was preserved');
}
async function acquireLock(root: string, index: string, source: string) {
  await recoverLock(root, index);
  const birth = await ownProcessBirth();
  const file = path.join(root, `lease-${process.pid}-${birth ? `p${birth}-` : ''}${randomUUID()}.index`);
  await fs.copyFile(source, file, fs.constants.COPYFILE_EXCL);
  const handle = await fs.open(file, 'r+'); try { await handle.sync(); } finally { await handle.close(); }
  const id = await identity(file);
  await fs.link(file, `${index}.lock`);
  return { file, id };
}
async function releaseLock(index: string, id: string) {
  if (await sameIdentity(`${index}.lock`, id)) await fs.unlink(`${index}.lock`);
}
async function removeRetired(root: string, index: string) {
  await ownedDirectory(root);
  // Another still-live recovery attempt can briefly hold its lease in a directory just retired by the winner.
  if (await exists(`${index}.lock`)) {
    try { await recoverLock(root, index); } catch { return; }
  }
  await fs.rm(root, { recursive: true, force: true });
}
async function retire(root: string, index: string) {
  const done = `${root}.done-${process.pid}-${randomUUID()}`;
  try { await fs.rename(root, done); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
  await removeRetired(done, index);
}
async function scavenge(root: string, index: string) {
  const prefix = `${path.basename(root)}.`;
  for (const name of await fs.readdir(path.dirname(root))) {
    if (!name.startsWith(prefix)) continue;
    const match = /\.(prepare|done)-(\d+)-(?:p(\d+)-)?[a-zA-Z0-9-]+$/.exec(name);
    if (!match || match[1] === 'prepare' && await recordedOwnerAlive(Number(match[2]), match[3])) continue;
    await removeRetired(path.join(path.dirname(root), name), index);
  }
}
const JOURNAL_FIELDS = new Set(['version', 'before', 'target', 'branch', 'projected', 'workspaceLock', 'workspaceData', 'followed', 'merged', 'adopted', 'adoptedPrs', 'carried', 'heldBackup']);
function parseJournal(text: string): Journal {
  const value = JSON.parse(text) as Journal;
  if (![1, 2, 3, 4, 5].includes(value.version) || ![value.before, value.target, value.projected].every(sha => typeof sha === 'string' && /^[0-9a-f]{40,64}$/.test(sha))
    || typeof value.branch !== 'string' || value.adopted !== undefined && (typeof value.adopted !== 'string' || !value.adopted.startsWith(BACKUP_PREFIX) || /\.\.|\s/.test(value.adopted)) || value.workspaceLock !== undefined && typeof value.workspaceLock !== 'boolean'
    || value.workspaceData !== undefined && typeof value.workspaceData !== 'boolean'
    || [value.followed, value.merged].some(list => list !== undefined && !(Array.isArray(list) && list.every(file => typeof file === 'string')))
    || Object.keys(value).some(field => !JOURNAL_FIELDS.has(field) && !(value.version < 4 && field === 'phase'))
    // Only an adoption backup permits a non-fast-forward; a held-file backup is a separate commit.
    || (value.version !== 5 && (value.version === 4) !== (value.adopted !== undefined)) || value.adopted !== undefined && value.adopted !== backupRef(value.branch, value.before)
    || (value.version === 5) !== (value.heldBackup !== undefined)
    || value.heldBackup !== undefined && (!value.heldBackup || typeof value.heldBackup !== 'object'
      || !['commit,ref', 'commit,contents,files,ref'].includes(Object.keys(value.heldBackup).sort().join(','))
      || typeof value.heldBackup.commit !== 'string' || !/^[0-9a-f]{40,64}$/.test(value.heldBackup.commit)
      || value.heldBackup.ref !== backupRef(value.branch, value.heldBackup.commit)
      || value.heldBackup.files !== undefined && (!Array.isArray(value.heldBackup.files) || !value.heldBackup.files.length
        || !value.heldBackup.files.every(file => typeof file === 'string') || new Set(value.heldBackup.files).size !== value.heldBackup.files.length
        || !value.heldBackup.contents || typeof value.heldBackup.contents !== 'object' || Array.isArray(value.heldBackup.contents)
        || Object.keys(value.heldBackup.contents).length !== value.heldBackup.files.length
        || value.heldBackup.files.some(file => !/^(?:missing|[0-9a-f]{64})$/.test(value.heldBackup!.contents![file] ?? ''))))
    || value.carried !== undefined && !(value.adopted !== undefined && Number.isInteger(value.carried) && value.carried > 0)
    || value.adoptedPrs !== undefined && !(value.adopted !== undefined && Array.isArray(value.adoptedPrs) && value.adoptedPrs.every(pr => typeof pr === 'string' && /^#\d+$/.test(pr))))
    throw new Error('Invalid Update checkout journal; it was preserved');
  return value;
}
async function readJournal(root: string): Promise<Journal | null> {
  await ownedDirectory(root);
  const read = async (name: string) => { const file = path.join(root, name); if (!await exists(file)) return null;
    if ((await fs.stat(file)).size > 4 * 1024 * 1024) throw new Error('Oversized Update checkout journal');
    return fs.readFile(file, 'utf8'); };
  const current = await read('journal.json'), next = await read('journal.next');
  if (current !== null) {
    const journal = parseJournal(current);
    if (next !== null) {
      // A partial old next write is disposable: the published immutable fields remain authoritative.
      let candidate: Journal | null = null; try { candidate = parseJournal(next); } catch { /* interrupted old write */ }
      if (candidate && ['before', 'target', 'branch', 'projected', 'workspaceLock', 'workspaceData', 'followed', 'merged', 'adopted', 'adoptedPrs', 'carried', 'heldBackup'].some(field => JSON.stringify(candidate![field as keyof Journal]) !== JSON.stringify(journal[field as keyof Journal])))
        throw new Error('Conflicting Update journal.next; both records were preserved');
    }
    return journal;
  }
  if (next !== null) { try { return parseJournal(next); } catch { /* legacy initial publication never reached checkout */ } }
  return null;
}

export async function resumeProtectedCheckout(dir: string, git: GitRunner, line: (line: string) => void): Promise<string[]> {
  const { index, root } = await transactionPaths(dir, git);
  await scavenge(root, index);
  if (!await exists(root)) return [];
  const journal = await readJournal(root);
  if (!journal) {
    // Old preparation/cleanup interrupted before/after publishing a manifest: no worktree operation can be pending.
    const lease = await acquireLock(root, index, index);
    try { await retire(root, index); } finally { await releaseLock(index, lease.id); }
    await scavenge(root, index); return [];
  }
  line('Resuming protected-data fast-forward from its immutable checkout journal.');
  const merged = await finishTransaction(dir, git, index, root, journal, line);
  const changed = records(await commands(dir, git).checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', journal.before, journal.target]));
  // An owed file that stayed as it is was named by the reconciliation line; it is a workspace default only in a checkout that keeps workspace data, and only under a kept path.
  const owed = new Set((journal.merged ?? []).map(key));
  const source = (file: string) => owed.has(key(file)) && (journal.workspaceData === false || !keptWorkspacePath(file));
  return changed.filter(protectedBy(journal)).filter(file => !merged.includes(file) && !source(file));
}

// Source progress is derived from immutable old/new snapshots, not a mutable phase or a leftover Git lock file.
async function applyJournalCheckout(dir: string, git: GitRunner, root: string, journal: Journal, sources: string[]) {
  const original = path.join(root, 'original.index'), expected = path.join(root, 'projected.index');
  const before = new Map((await stagedEntries(dir, git, original)).map(entry => [entry.file, entry]));
  const after = new Map((await stagedEntries(dir, git, expected)).map(entry => [entry.file, entry]));
  const applied: Entry[] = [], names = new Set<string>();
  const directories = (entries: Map<string, Entry>) => {
    const result = new Set<string>();
    for (const file of entries.keys()) for (let slash = file.lastIndexOf('/'); slash > 0; slash = file.lastIndexOf('/', slash - 1)) result.add(key(file.slice(0, slash)));
    return result;
  };
  const beforeDirs = directories(before), afterDirs = directories(after);
  const matches = async (index: string, file: string, entry: Entry | undefined, dirs: Set<string>) => {
    if (entry) return (await commands(dir, git, index).run(['diff', '--quiet', '--no-ext-diff', '--no-textconv', '--', file])).code === 0;
    const stat = await fs.lstat(path.join(dir, file)).catch(error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null; throw error; });
    // Git indexes files, not directories. A removed file may now be an expected directory;
    // its changed descendants are checked separately, including partially applied transitions.
    return !stat || dirs.has(key(file)) && stat.isDirectory() && !stat.isSymbolicLink();
  };
  const held = journal.heldBackup?.files ?? [], heldKeys = new Set(held.map(key));
  const heldHashes = new Map(held.map(file => [key(file), journal.heldBackup!.contents![file]]));
  const pending: string[] = [];
  if (held.some(file => !sources.some(source => key(source) === key(file)))) throw new Error('Invalid held-file checkout journal');
  const heldContents = held.length ? (await import('./update-backup.ts')).heldContents : null;
  for (const file of sources) {
    const old = before.get(file), next = after.get(file);
    if (heldKeys.has(key(file))) {
      if (next && !regularModes.has(next.mode)) throw new CheckoutRefusal('Held file has a non-regular incoming version', [file]);
      if (!await matches(expected, file, next, afterDirs)) {
        const current = await heldContents!(dir, [file]);
        if (current[file] !== heldHashes.get(key(file))) throw new CheckoutRefusal('Held file changed outside the interrupted checkout', [file]);
        pending.push(file);
      }
      names.add(file); if (next) applied.push(next);
      continue;
    }
    if (old?.mode === next?.mode && old?.oid === next?.oid) continue; // Git will not write an already-adopted index entry.
    if (await matches(original, file, old, beforeDirs)) continue;
    if (!await matches(expected, file, next, afterDirs)) throw new CheckoutRefusal('Source changed outside the interrupted checkout', [file]);
    names.add(file); const entry = after.get(file); if (entry) applied.push(entry);
  }
  for (const file of pending) {
    const next = after.get(file);
    if (await matches(expected, file, next, afterDirs)) continue;
    const current = await heldContents!(dir, [file]);
    if (current[file] !== heldHashes.get(key(file))) throw new CheckoutRefusal('Held file changed outside the interrupted checkout', [file]);
    if (next) await commands(dir, git, expected).checked(['checkout-index', '-f', '--', file]);
    else if (current[file] !== 'missing') await fs.unlink(path.join(dir, file));
  }
  const suffix = `${process.pid}-${randomUUID()}`, working = path.join(root, `working-${suffix}.index`);
  await fs.copyFile(original, working);
  let base = journal.before;
  if (names.size) {
    const recovery = path.join(root, `recovery-${suffix}.index`);
    await commands(dir, git, recovery).checked(['read-tree', journal.before]);
    await replaceEntries(dir, git, recovery, applied, file => names.has(file));
    base = (await commands(dir, git, recovery).checked(['write-tree'])).trim();
    await replaceEntries(dir, git, working, applied, file => names.has(file));
  }
  const result = await commands(dir, git, working).run(['read-tree', '-m', '-u', base, journal.projected]);
  if (result.code) throw new CheckoutRefusal(result.output);
}
/** Merges owed to the working copy by a checkout whose branch and index have already moved; running it again is harmless. */
async function writeOwedMerges(dir: string, git: GitRunner, journal: Journal, line: (line: string) => void): Promise<string[]> {
  if (!journal.merged?.length) return [];
  const result = await mergeIntoWorkingCopy(dir, git, journal.before, journal.target, journal.merged, true);
  if (result.merged.length) line(`Merged incoming changes into your edited files: ${result.merged.map(file => JSON.stringify(file)).join(', ')}.`);
  if (result.clashed.length) line(`Left ${result.clashed.map(file => JSON.stringify(file)).join(', ')} as you have it: your edit and the incoming change clash. The incoming version is in HEAD; reconcile the file yourself.`);
  return result.merged;
}
/** The quiet result of an adopted move: Logs name the pull requests, the backup and the undo, whichever Update completed the move. */
function announceAdoption(journal: Journal, line: (line: string) => void) {
  if (!journal.adopted) return;
  const via = journal.adoptedPrs?.length ? `merged ${journal.adoptedPrs.join(', ')}` : 'origin';
  const replayed = journal.carried ? ` ${journal.carried} more ${journal.carried === 1 ? 'was' : 'were'} not in it and ${journal.carried === 1 ? 'was' : 'were'} replayed on top.` : '';
  line(`Your local commits are already in ${via}.${replayed} ${journal.branch} moved to ${journal.target.slice(0, 7)}; the old ${journal.branch} is kept at ${journal.adopted}. To undo: git reset --keep ${journal.adopted}`);
}
async function finishTransaction(dir: string, git: GitRunner, index: string, root: string, journal: Journal, line: (line: string) => void): Promise<string[]> {
  const { checked, run } = commands(dir, git);
  if (journal.heldBackup) {
    const saved = await run(['rev-parse', '--verify', '-q', `${journal.heldBackup.ref}^{commit}`]);
    if (saved.code || saved.output.trim() !== journal.heldBackup.commit)
      throw new Error('Held-file backup is missing or changed; journal retained without changing files');
  }
  const head = (await checked(['rev-parse', 'HEAD'])).trim();
  if ((await run(['merge-base', '--is-ancestor', journal.before, journal.target])).code) {
    // Only an adopted move may leave `before` behind, and only while its backup ref is absent or already holds `before`.
    const saved = journal.adopted ? (await run(['rev-parse', '--verify', '-q', journal.adopted])).output.trim() : null;
    if (!journal.adopted || saved && saved !== journal.before) throw new Error('Checkout journal is not a fast-forward');
    if (!saved && head !== journal.before) throw new Error('Checkout journal is not a fast-forward');
  }
  // Once the branch is at the journal's target (or past it, after the person committed) and the index was replaced, only owed merges remain;
  // the source-checkout guards below would otherwise fail every later Update on the person's next commit or `git add`.
  if (head !== journal.before && (await checked(['symbolic-ref', '-q', 'HEAD'])).trim() === `refs/heads/${journal.branch}`
    && (await run(['merge-base', '--is-ancestor', journal.target, head])).code === 0 && !await exists(`${index}.lock`)
    && !(await fs.readFile(index)).equals(await fs.readFile(path.join(root, 'original.index')))) {
    const merged = await writeOwedMerges(dir, git, journal, line);
    announceAdoption(journal, line);
    await retire(root, index);
    return merged;
  }
  const sources = records(await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', journal.before, journal.projected]));
  const excluded = records(await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', journal.projected, journal.target]));
  if (sources.some(protectedBy(journal)) || excluded.some(file => !protectedBy(journal)(file))) throw new Error('Invalid checkout projection; user data was not touched');
  const operations = await gitPaths(dir, checked, ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply']);
  if (!operations) throw new Error('Cannot inspect other Git operations; journal retained');
  for (const file of operations) if (await exists(file)) throw new Error('Another Git operation is active; finish it before resuming Update');
  for (const name of ['original.index', 'final.index', 'projected.index']) await regular(path.join(root, name));
  const lease = await acquireLock(root, index, path.join(root, 'final.index'));
  try {
    const branch = (await checked(['symbolic-ref', '-q', 'HEAD'])).trim();
    if (branch !== `refs/heads/${journal.branch}` || ![journal.before, journal.target].includes(head)) throw new Error('Git changed during Update; journal retained');
    const bytes = await fs.readFile(index), old = await fs.readFile(path.join(root, 'original.index')), next = await fs.readFile(path.join(root, 'final.index'));
    if (!bytes.equals(old) && !bytes.equals(next)) throw new Error('Index changed during Update; journal retained without replacing local work');
    if (head === journal.before) {
      await applyJournalCheckout(dir, git, root, journal, sources);
      // Git's files backend writes refs one at a time, so the backup goes first: a crash between the two writes leaves a backup and an unmoved branch, which a resume completes.
      if (journal.adopted) {
        const saved = (await run(['rev-parse', '--verify', '-q', journal.adopted])).output.trim();
        if (saved && saved !== journal.before) throw new Error('Backup ref already holds another commit; journal retained without forcing any ref');
        if (!saved && (await run(['update-ref', '-m', 'XR Build Update: keep the branch before it moves past commits already merged upstream', journal.adopted, journal.before, ''])).code)
          throw new Error('Backup ref changed during Update; journal retained without forcing any ref');
      }
      const moved = await run(['update-ref', '-m', journal.adopted ? 'XR Build Update: move past commits already merged upstream' : 'XR Build Update: protected-data fast-forward', `refs/heads/${journal.branch}`, journal.target, journal.before]);
      if (moved.code) throw new Error('Branch changed during Update; journal retained without forcing any ref');
    }
    await fs.rename(`${index}.lock`, index);
  } finally { await releaseLock(index, lease.id); }
  // Owed merges are written before the journal is retired: a failed or interrupted write leaves the journal, and the next resume runs them again.
  const merged = await writeOwedMerges(dir, git, journal, line);
  announceAdoption(journal, line);
  // Completion is another atomic directory publication; interrupted recursive cleanup is never an active journal.
  await retire(root, index);
  return merged;
}

// Only incoming paths can collide. Listing the whole worktree does not scale: ignored build output can hold
// millions of files, and that single unbroken NUL-separated answer once exhausted the panel process.
const PATHSPEC_BATCH = 12000;
async function untrackedCollisions(dir: string, checked: (args: string[]) => Promise<string>, sources: string[]): Promise<string[]> {
  if (!sources.length) return [];
  // An untracked file (or link) where an incoming path needs a folder is not matched by that deeper pathspec.
  const parents = new Set<string>();
  for (const file of sources) for (let slash = file.lastIndexOf('/'); slash > 0; slash = file.lastIndexOf('/', slash - 1)) parents.add(file.slice(0, slash));
  const blocked: string[] = [];
  for (const parent of parents) {
    const stat = await fs.lstat(path.join(dir, parent)).catch(error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return null; throw error; });
    if (stat && !stat.isDirectory()) blocked.push(parent);
  }
  const magic = process.platform === 'win32' ? ':(literal,icase)' : ':(literal)';
  const found = new Set<string>();
  let batch: string[] = [], size = 0;
  const flush = async () => {
    if (!batch.length) return;
    for (const file of records(await checked(['ls-files', '--others', '-z', '--', ...batch]))) found.add(file);
    batch = []; size = 0;
  };
  for (const file of [...sources, ...blocked]) {
    const spec = `${magic}${file}`;
    if (size + spec.length + 1 > PATHSPEC_BATCH) await flush();
    batch.push(spec); size += spec.length + 1;
  }
  await flush();
  return [...found].filter(file => sources.some(incoming => overlaps(file, incoming)));
}

export async function checkoutFetchedCommit(dir: string, options: CheckoutOptions): Promise<string[]> {
  const { git, before, target, branch, line } = options, { checked, run } = commands(dir, git);
  if (before === target) return [];
  const changed = records(await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', before, target]));
  const held = new Set((options.heldBackup?.files ?? []).map(key));
  if (held.size) {
    if (!options.heldBackup?.contents || [...held].some(file => !changed.some(changedFile => key(changedFile) === file)))
      throw new CheckoutRefusal('Held files changed; plan Update again');
    const { verifyHeldBackup } = await import('./update-backup.ts');
    await verifyHeldBackup(dir, git, { ref: options.heldBackup.ref, commit: options.heldBackup.commit, before,
      files: options.heldBackup.files!, contents: options.heldBackup.contents });
  }
  const protect = protectedBy({ ...options, workspaceData: options.workspace, followed: options.followed }), retained = options.workspace ? changed.filter(protect) : [], sources = changed.filter(file => !retained.includes(file));
  const localSources = async () => [...new Set([...records(await checked(['diff', '--name-only', '-z'])),
    ...records(await checked(['diff', '--cached', '--name-only', '-z']))].filter(file => sources.some(incoming => overlaps(file, incoming))))];
  const collisions = (await untrackedCollisions(dir, checked, sources)).filter(file => !held.has(key(file)));
  if (collisions.length) throw new CheckoutRefusal('Untracked source paths would be overwritten', collisions);
  const deleted = records(await checked(['diff', '--name-only', '--diff-filter=D', '-z']));
  const fetchedEntries = retained.length || deleted.length || options.journaled || options.heldBackup ? treeEntries(await checked(['ls-tree', '-rz', target])) : [];
  // Git may restore an unstaged deletion. Preserve it, but allow a deletion already adopted by upstream.
  const deletedConflicts = deleted.filter(file => !held.has(key(file)) && sources.includes(file) && fetchedEntries.some(entry => entry.file === file));
  if (deletedConflicts.length) throw new CheckoutRefusal('Incoming source would restore locally deleted files', deletedConflicts);
  await options.ensureUnchanged();
  let needsProjection = false;
  const incoming = new Set(fetchedEntries.map(entry => entry.file));
  for (const file of retained) {
    const same = incoming.has(file) ? (await run(['diff', '--quiet', '--no-ext-diff', '--no-textconv', target, '--', file])).code === 0
      : !await fs.lstat(path.join(dir, file)).then(() => true, error => !['ENOENT', 'ENOTDIR'].includes(error.code));
    if (!same) { needsProjection = true; break; }
  }
  // Matching working bytes alone are not enough: a different staged personal value must also survive.
  if (!needsProjection && retained.length && (await run(['read-tree', '-n', '-m', '-u', before, target])).code !== 0) needsProjection = true;
  if (!needsProjection && !options.journaled && !options.heldBackup) {
    line('Checkout: ordinary Git fast-forward (local work preserved).');
    let streamed = false;
    const result = await git(['-c', 'merge.autostash=false', 'merge', '--ff-only', '--no-edit', '--no-overwrite-ignore', target], dir,
      { onLine: text => { streamed = true; line(text); } });
    if (result.code) {
      throw new CheckoutRefusal(result.output, await localSources(), streamed);
    }
    return retained;
  }

  line(needsProjection ? 'Checkout: protected-data fast-forward; incoming defaults are not written over local user data.'
    : 'Checkout: recoverable fast-forward; cancellation retains a safe retry journal.');
  const { index, root } = await transactionPaths(dir, git);
  await regular(index);
  const birth = await ownProcessBirth();
  const prep = await fs.mkdtemp(`${root}.prepare-${process.pid}-${birth ? `p${birth}-` : ''}`);
  try {
    const original = path.join(prep, 'original.index'), final = path.join(prep, 'final.index');
    await fs.copyFile(index, original);
    const baseEntries = treeEntries(await checked(['ls-tree', '-rz', before])), projection = path.join(prep, 'projection.index');
    const oldEntries = await stagedEntries(dir, git, original);
    if (fetchedEntries.some(entry => held.has(key(entry.file)) && !regularModes.has(entry.mode)))
      throw new CheckoutRefusal('A held path has a non-regular incoming version');
    await commands(dir, git, projection).checked(['read-tree', target]);
    await replaceEntries(dir, git, projection, baseEntries, protect);
    const projected = (await commands(dir, git, projection).checked(['write-tree'])).trim();
    await fs.copyFile(original, final);
    if (held.size) await replaceEntries(dir, git, final, baseEntries, file => held.has(key(file)));
    const dry = await commands(dir, git, final).run(['read-tree', '-n', '-m', held.size ? '-i' : '-u', before, projected]);
    if (dry.code) {
      throw new CheckoutRefusal(dry.output, await localSources());
    }
    await commands(dir, git, final).checked(['read-tree', '-m', ...(held.size ? ['-i'] : []), before, projected]);
    await fs.copyFile(final, path.join(prep, 'projected.index'));
    const base = new Map(baseEntries.map(entry => [entry.file, `${entry.mode} ${entry.oid}`]));
    const old = new Map(oldEntries.map(entry => [entry.file, `${entry.mode} ${entry.oid}`]));
    const staged = new Set([...base.keys(), ...old.keys()].filter(file => (protect(file) || held.has(key(file))) && base.get(file) !== old.get(file)));
    // A staged edit that also takes the incoming change keeps the person's staged lines merged with it, so committing it never reverts the incoming lines.
    const owed = new Set(options.merged), stagedEdits = new Map(oldEntries.filter(entry => staged.has(entry.file) && owed.has(entry.file)).map(entry => [entry.file, entry]));
    const remerged = stagedEdits.size ? await mergeIntoWorkingCopy(dir, git, before, target, [...stagedEdits.keys()], false, stagedEdits) : null;
    if (remerged?.clashed.length) throw new CheckoutRefusal('Staged edits clash with the incoming change', remerged.clashed);
    const rewritten = new Map((remerged?.staged ?? []).map(entry => [entry.file, entry]));
    await replaceEntries(dir, git, final, [...fetchedEntries.filter(entry => !staged.has(entry.file)),
      ...oldEntries.filter(entry => staged.has(entry.file)).map(entry => rewritten.get(entry.file) ?? entry)], file => protect(file) || held.has(key(file)) && staged.has(file));
    const followed = options.followed?.length ? options.followed : undefined, merged = options.merged?.length ? options.merged : undefined;
    const journal: Journal = { version: options.heldBackup ? 5 : options.adopted ? 4 : followed || merged ? 3 : 2, before, target, branch, projected, workspaceLock: options.workspaceLock, workspaceData: options.workspace,
      ...(followed ? { followed } : {}), ...(merged ? { merged } : {}), ...(options.adopted ? { adopted: options.adopted.ref, ...(options.adopted.prs.length ? { adoptedPrs: options.adopted.prs } : {}), ...(options.adopted.carried ? { carried: options.adopted.carried } : {}) } : {}), ...(options.heldBackup ? { heldBackup: options.heldBackup } : {}) };
    await options.ensureUnchanged();
    parseJournal(JSON.stringify(journal));
    await durableWrite(path.join(prep, 'journal.json'), JSON.stringify(journal));
    await fs.rename(prep, root); // all recovery inputs become visible together, never a partially written journal
    const landed = await finishTransaction(dir, git, index, root, journal, line);
    return retained.filter(file => !landed.includes(file));
  } finally { if (await exists(prep)) await fs.rm(prep, { recursive: true, force: true }); }
}
