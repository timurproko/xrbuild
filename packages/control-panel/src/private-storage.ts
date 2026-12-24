// Private local state under a selected XR Build home: plain parents, Git exclusion without touching tracked files,
// and current-user-only permissions. Shared by the development identity store and the cleanup ledger.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomUUID } from 'node:crypto';

const exec = promisify(execFile);

/** The selected original home: configured XRB_HOME, otherwise the user's `.xrbuild`. */
export function originalXrbuildHome(env: NodeJS.ProcessEnv = process.env): string {
  return path.resolve(env.XRB_HOME || path.join(os.homedir(), '.xrbuild'));
}

/** Rejects linked or special parents from the volume root down to `file` (missing tail parts are allowed). */
export async function plainDirectoryParents(file: string): Promise<void> {
  const absolute = path.resolve(file), base = path.parse(absolute).root;
  let current = base;
  for (const part of absolute.slice(base.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
    if (!stat) return;
    if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error(`Private storage must have plain directory parents: ${current}`);
  }
}

/** Git without repository selectors or injected configuration inherited from a caller. */
export function cleanGitEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const clean = { ...env };
  for (const key of Object.keys(clean)) if (/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|CEILING_DIRECTORIES|DISCOVERY_ACROSS_FILESYSTEM|CONFIG.*|EXEC_PATH|TEMPLATE_DIR)$/i.test(key)) delete clean[key];
  return clean;
}
async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await exec('git', ['-C', cwd, ...args], { env: cleanGitEnvironment(), windowsHide: true, maxBuffer: 1024 * 1024 });
  return stdout;
}
async function containingWorktree(dir: string): Promise<string | null> {
  for (let current = path.resolve(dir); ; current = path.dirname(current)) {
    if (await fs.lstat(path.join(current, '.git')).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return false; throw e; })) return current;
    if (path.dirname(current) === current) return null;
  }
}

export interface GitProtection { repository: string | null; excludeFile?: string }
/**
 * Keeps one private subtree of the selected home out of Git, without touching anything Git tracks: outside a working
 * tree there is nothing to do; inside one, no path below the subtree may be tracked or indexed, an anchored rule is
 * added to that repository's local `info/exclude` unless Git already ignores it, and `check-ignore --no-index` must confirm the subtree and future
 * entries are excluded. Never stages, commits, edits a tracked `.gitignore` or untracks anything. Refuses otherwise.
 * Run it before every secret write, so a later `git init` or tracking cannot bypass it.
 */
export async function protectFromGit(home: string, subtree: string, probes: readonly string[]): Promise<GitProtection> {
  const target = path.resolve(subtree), within = path.relative(path.resolve(home), target);
  if (!within || within.startsWith('..') || path.isAbsolute(within)) throw new Error('Private storage must be inside its selected home');
  const existing = await nearestExisting(target);
  const repository = await containingWorktree(existing);
  if (!repository) return { repository: null };
  const relative = path.relative(repository, target).split(path.sep).join('/');
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Private storage cannot be a Git working tree root');
  let tracked: string;
  try { tracked = await git(['ls-files', '--cached', '--', relative], repository); }
  catch { throw new Error('Could not inspect Git tracking of private storage; nothing was written.'); }
  if (tracked.trim()) throw new Error('Private storage is tracked by Git; preserve it and remove it from version control first. Nothing was written.');
  const ignored = async () => {
    for (const probe of ['identity-probe', ...probes]) {
      try { await git(['check-ignore', '--no-index', '-q', '--', `${relative}/${probe}`], repository); }
      catch { return false; }
    }
    return true;
  };
  // Already excluded (for example by a parent rule): nothing to add.
  if (await ignored()) return { repository };
  let excludeFile: string;
  try { excludeFile = path.resolve(repository, (await git(['rev-parse', '--git-path', 'info/exclude'], repository)).trim()); }
  catch { throw new Error('Could not locate the local Git exclude file for private storage; nothing was written.'); }
  const rule = `/${relative}/`;
  const contents = await fs.readFile(excludeFile, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return ''; throw e; });
  // Appended last so an earlier negation cannot re-admit it; verification below is the actual proof.
  if (!contents.split(/\r?\n/).includes(rule)) {
    await fs.mkdir(path.dirname(excludeFile), { recursive: true });
    await fs.appendFile(excludeFile, `${contents && !contents.endsWith('\n') ? '\n' : ''}${rule}\n`);
  }
  if (!await ignored()) throw new Error('Could not exclude private storage from Git; nothing was written.');
  return { repository, excludeFile };
}
async function nearestExisting(file: string): Promise<string> {
  for (let current = path.resolve(file); ; current = path.dirname(current)) {
    if (await fs.lstat(current).then(() => true, () => false)) return current;
    if (path.dirname(current) === current) return current;
  }
}

/**
 * The check read the storage and found another owner or access for someone else. A check that could not run throws a
 * plain Error instead, so callers never treat an unverified folder as proven open.
 */
export class NotPrivateError extends Error {
  constructor() { super('Private storage must be owned by and accessible only to the current user'); this.name = 'NotPrivateError'; }
}

/** Restricts (create) or verifies a private file or folder; the default is current-user-only ACL or 0700/0600. */
export type PrivateRestriction = (file: string, options?: { create?: boolean }) => Promise<void>;
export const privateRestriction: PrivateRestriction = async (file, { create = false } = {}) => {
  const stat = await fs.lstat(file);
  if (stat.isSymbolicLink() || !stat.isDirectory() && !stat.isFile() || stat.isFile() && stat.nlink !== 1) throw new Error('Private storage must be plain and unlinked');
  const directory = stat.isDirectory();
  if (process.platform === 'win32') {
    const quoted = `'${file.replaceAll("'", "''")}'`, kind = directory ? 'Directory' : 'File';
    // Writing the owner needs the take-ownership right even when it is unchanged. A standard user lacks it under a
    // volume root that grants only Modify (a second NTFS drive's default), so the owner is written only when it differs.
    const script = `$ErrorActionPreference='Stop'; $p=${quoted}; $sid=[System.Security.Principal.WindowsIdentity]::GetCurrent().User;
$item=[System.IO.${kind}Info]::new($p);
${create ? `$a=[System.Security.AccessControl.${kind}Security]::new(); if($item.GetAccessControl('Owner').GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){$a.SetOwner($sid)}; $a.SetAccessRuleProtection($true,$false); $r=[System.Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl',${directory ? "'ContainerInherit,ObjectInherit','None'," : ''}'Allow'); $a.AddAccessRule($r); $item.SetAccessControl($a);` : ''}
$a=$item.GetAccessControl(); if($a.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value){exit 2};
foreach($r in $a.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier])){if($r.AccessControlType -eq 'Allow' -and $r.IdentityReference.Value -ne $sid.Value -and $r.IdentityReference.Value -ne 'S-1-5-18' -and $r.IdentityReference.Value -ne 'S-1-5-32-544'){exit 3}}`;
    try {
      await exec(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true });
    } catch (e) {
      // Exit 2 and 3 are the script's own verdicts (another owner, access for others); anything else left it unchecked.
      const code = (e as { code?: unknown }).code;
      throw code === 2 || code === 3 ? new NotPrivateError() : new Error('Private storage must be owned by and accessible only to the current user');
    }
  } else {
    if (create) await fs.chmod(file, directory ? 0o700 : 0o600);
    const after = await fs.stat(file);
    if (after.uid !== process.getuid!() || (after.mode & 0o077) !== 0) throw new NotPrivateError();
  }
};


// ---- Exclusive lock files for short private-state transactions ----------------------------------------------------

interface LockOwner { pid: number; token: string; started: string }
const lockAlive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };
/** A complete lock or takeover file, published at once by hard-linking a fully written private temporary file. */
async function publishOwner(file: string, owner: LockOwner): Promise<'created' | 'exists'> {
  const temporary = `${file}.${owner.pid}.${owner.token.slice(0, 8)}.new`;
  await fs.writeFile(temporary, JSON.stringify(owner), { flag: 'wx', mode: 0o600 });
  try { await fs.link(temporary, file); return 'created'; }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') return 'exists'; throw e; }
  finally { await fs.unlink(temporary).catch(() => {}); } // our own temporary; the published name holds the bytes
}
/** Name, identity and bytes of the current lock, or null when absent. */
async function observe(file: string): Promise<{ key: string; owner: LockOwner | null; ageMs: number } | null> {
  const stat = await fs.lstat(file, { bigint: true }).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`Lock is not a plain file: ${file}`);
  const text = await fs.readFile(file, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (text === null) return null;
  let owner: LockOwner | null = null;
  // Older writers recorded only their process; liveness still decides for them.
  try { const value = JSON.parse(text); if (Number.isSafeInteger(value?.pid) && value.pid > 0) owner = value; } catch { /* incomplete creation from an older writer */ }
  return { key: `${stat.dev}:${stat.ino}:${stat.mtimeNs}:${text}`, owner, ageMs: Date.now() - Number(stat.mtimeMs) };
}
/** An empty or torn lock (interrupted older creation) is abandoned once no live writer can still be completing it. */
const INCOMPLETE_LOCK_MS = 30_000;
const abandoned = (seen: { owner: LockOwner | null; ageMs: number }) => seen.owner ? !lockAlive(seen.owner.pid) : seen.ageMs > INCOMPLETE_LOCK_MS;
const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/**
 * Takes over an abandoned lock. Every takeover of one exact abandoned lock goes through a takeover file named after
 * that lock's identity and bytes, so exactly one live writer may remove it; a takeover whose writer died is itself
 * superseded by a deeper takeover file. The winner re-checks the lock is still the same abandoned one before removing it.
 */
async function takeOver(file: string, stale: string, self: LockOwner): Promise<void> {
  let name = `${file}.takeover-${hash(stale)}`;
  const superseded: string[] = [];
  for (let depth = 0; depth < 32; depth++) {
    if (await publishOwner(name, { ...self, token: randomUUID() }) === 'created') {
      try {
        const now = await observe(file);
        if (now?.key === stale) await fs.unlink(file);
        // Takeover files of writers that died during this same takeover are now meaningless.
        for (const old of superseded) { const holder = await observe(old).catch(() => null); if (holder && abandoned(holder)) await fs.unlink(old).catch(() => {}); }
      } finally { await fs.unlink(name).catch(() => {}); } // our own takeover file
      return;
    }
    const holder = await observe(name);
    if (!holder) continue;              // finished meanwhile: retry the same name
    if (!abandoned(holder)) return;     // a live writer is taking over: wait for it
    superseded.push(name);
    name = `${file}.takeover-${hash(stale + holder.key)}`;
  }
}

export interface ExclusiveLock { release(): Promise<void> }
/**
 * Takes `file` exclusively, publishing complete ownership metadata atomically, and recovers a lock whose writer is no
 * longer running (or an incomplete one left by an interrupted creation). A live owner's lock is never removed: after
 * `waitMs` this fails with a named error. Release removes the lock only while it is still this writer's.
 */
export async function takeExclusiveLock(file: string, { waitMs = 10_000, describe = 'Private state' }: { waitMs?: number; describe?: string } = {}): Promise<ExclusiveLock> {
  const self: LockOwner = { pid: process.pid, token: randomUUID(), started: new Date().toISOString() };
  const directory = path.dirname(file), base = path.basename(file);
  // Temporaries of interrupted writers are named by their process; the published lock is unaffected by them.
  for (const name of await fs.readdir(directory).catch(() => [] as string[])) {
    const match = name.startsWith(`${base}.`) && /\.(\d+)\.[0-9a-f]{8}\.new$/.exec(name);
    if (match && Number(match[1]) !== process.pid && !lockAlive(Number(match[1]))) await fs.unlink(path.join(directory, name)).catch(() => {});
  }
  const deadline = Date.now() + waitMs;
  for (;;) {
    let seen: Awaited<ReturnType<typeof observe>> = null, busy: string | undefined;
    try {
      if (await publishOwner(file, self) === 'created') break;
      seen = await observe(file);
      if (seen && abandoned(seen)) {
        await takeOver(file, seen.key, self);
        // A live takeover writer may not have released the abandoned lock. It must not bypass the deadline/backoff.
        if (!await observe(file)) continue;
      }
    } catch (e) {
      // On Windows a lock that another writer is releasing (delete pending) or still creating refuses to be opened,
      // linked over or read for a moment: that is contention, decided again after the backoff within the deadline.
      if (!transientLockError(e)) throw e;
      busy = (e as NodeJS.ErrnoException).code;
    }
    if (Date.now() >= deadline) throw new Error(seen?.owner ? `${describe} is in use by process ${seen.owner.pid}: ${file}` : `${describe} is being locked by another writer${busy ? ` (${busy})` : ''}: ${file}`);
    await new Promise(resolve => setTimeout(resolve, 20 + Math.random() * 40));
  }
  const mine = await fs.lstat(file, { bigint: true });
  return {
    async release() {
      // A waiter reading the lock can briefly refuse its removal too; the release retries that, bounded, so a live
      // writer's lock is not left behind for the others' whole wait.
      for (let attempt = 0; ; attempt++) {
        try {
          const now = await observe(file);
          const current = await fs.lstat(file, { bigint: true }).catch(() => null);
          if (now?.owner?.token === self.token && current?.ino === mine.ino && current.dev === mine.dev) await fs.unlink(file);
          return;
        } catch (e) {
          if (!transientLockError(e) || attempt >= 50) throw e;
          await new Promise(resolve => setTimeout(resolve, 20));
        }
      }
    },
  };
}
const transientLockError = (e: unknown) => process.platform === 'win32' && ['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException)?.code ?? '');
