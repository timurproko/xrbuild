// Update both independent checkouts to freshly fetched origin default-branch commits, without discarding work.
// One repository's refusal never prevents the other's attempt; partial success is a failed job, not all-green.
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { JobCancelled, JobFailure, LineSplitter, killTree, throwIfJobCancelled, type JobContext } from './jobs.ts';
import { rebuildUpdatedSources, rebuildUpdatedServices, setupUpdatedCore, updatedSourceOutputsReady } from './update-runtime.ts';
import { backupRef, checkoutFetchedCommit, resumeProtectedCheckout, CheckoutRefusal, keptWorkspacePath } from './update-checkout.ts';
import { heldContents } from './update-backup.ts';
import { finishUpdateWork, type BuildScope, type FollowupStep } from './update-followup.ts';
import { adoptMergedWork, type Adoption, type Reach } from './update-adopt.ts';
import { mergeFetched, planWorkingCopy, type ProjectPlan } from './update-live.ts';
import { compactUpdateResult, keptOnBranch, unfinishedSteps } from './update-result.ts';
import type { RemoteTip } from './remote-updates.ts';

export interface GitResult { code: number; output: string }
/** Runs `git <args>` in a folder; streamed lines go to onLine. Injectable so tests can stub `git lfs`. */
export type GitRunner = (args: string[], cwd: string, opts?: { onLine?: (line: string) => void; env?: NodeJS.ProcessEnv; raw?: boolean; input?: string; signal?: AbortSignal }) => Promise<GitResult>;

export const runGit: GitRunner = (args, cwd, opts = {}) => new Promise((resolve, reject) => {
  if (opts.signal?.aborted) { reject(new JobCancelled()); return; }
  const lines: string[] = [], stdout: string[] = [];
  const onLine = (line: string) => { lines.push(line); opts.onLine?.(line); };
  let child;
  try {
    child = spawn('git', args, { cwd, detached: process.platform !== 'win32', windowsHide: true, stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...opts.env } });
  } catch (e) {
    resolve({ code: 127, output: (e as Error).message });
    return;
  }
  let killing: Promise<void> | undefined;
  const cancel = () => { killing ??= killTree(child.pid); };
  opts.signal?.addEventListener('abort', cancel, { once: true });
  if (opts.input !== undefined) { child.stdin!.on('error', () => {}); child.stdin!.end(opts.input); }
  const out = new LineSplitter(onLine), err = new LineSplitter(onLine);
  // Raw answers can be large and NUL-separated: unless a caller streams them, never accumulate one unterminated "line".
  const unstreamed = !!opts.raw && !opts.onLine;
  child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout.push(d); if (!unstreamed) out.push(d); });
  child.stderr!.setEncoding('utf8').on('data', (d: string) => err.push(d));
  child.on('error', (e) => { lines.push(e.message); });
  child.on('close', async (code) => {
    opts.signal?.removeEventListener('abort', cancel); await killing;
    if (unstreamed && code !== 0) out.push(stdout.join(''));
    out.flush(); err.flush();
    if (opts.signal?.aborted) reject(new JobCancelled());
    else resolve({ code: code ?? 127, output: opts.raw && code === 0 ? stdout.join('') : lines.join('\n') });
  });
});

/** All Git, including checkout helpers, shares the job's cancellation boundary. */
const cancellableGit = (runner: GitRunner, ctx: JobContext): GitRunner => async (args, cwd, opts) => {
  throwIfJobCancelled(ctx);
  const result = await runner(args, cwd, { ...opts, signal: ctx.signal });
  throwIfJobCancelled(ctx);
  return result;
};

/** Which of the two repositories of an update a folder is. */
export type RepoRole = 'core' | 'workspace';

export interface RepoStatus {
  dir: string;
  role: RepoRole;
  /** The repository can be fast-forwarded: a Git clone of its own, on a branch with an upstream, and Git LFS when required. */
  available: boolean;
  /** Why the repository cannot be updated, or null. */
  reason: string | null;
  branch: string | null;
  upstream: string | null;
  /** Local commits not on the upstream, as of the last fetch. */
  ahead: number;
  /** Upstream commits not in the repository, as of the last fetch. */
  behind: number;
  /** Uncommitted or untracked paths. */
  dirty: number;
  /** When the remote was last fetched (FETCH_HEAD), or null when it never was. Status never fetches. */
  checkedMs: number | null;
  /** An earlier update pulled new commits but its rebuild did not succeed: Update finishes it. */
  unfinished: boolean;
  /** The last Update left this branch as it was because merging origin's default into it conflicts in these files; only while HEAD is unchanged since. */
  held?: string[];
  /** Why the held branch needs the person: `merge` (origin's default conflicts with it), `unsaved` (their unsaved edits clash with the move) or `commit` (a local commit clashes with the fetched commit). */
  heldReason?: HeldReason;
  /** The workspace is the core checkout the panel runs from: one repository, updated as the core, never twice. */
  sameAsCore?: boolean;
}
/** The workspace's status. */
export type WorkspaceUpdateStatus = RepoStatus;
export type HeldReason = 'merge' | 'unsaved' | 'commit';

export interface RepoStatusOptions {
  role: RepoRole;
  /** Git LFS is required to update the workspace; the core uses none, so it is optional there. */
  lfs: 'required' | 'optional';
  git?: GitRunner;
  /** The resume marker under the Git folder, when this repository has one. */
  marker?: string;
}

const unavailable = (dir: string, role: RepoRole, reason: string, extra: Partial<RepoStatus> = {}): RepoStatus =>
  ({ dir, role, available: false, reason, branch: null, upstream: null, ahead: 0, behind: 0, dirty: 0, checkedMs: null, unfinished: false, ...extra });

async function canonicalPath(p: string): Promise<string> {
  const real = path.resolve(await fs.realpath(p).catch(() => p));
  return process.platform === 'win32' ? real.toLowerCase() : real;
}
export async function samePath(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([canonicalPath(a), canonicalPath(b)]);
  return x === y;
}

// Activation is latched per serving instance (or CLI process), separately from resumable build markers.
// Repeating Update in the same instance is not a restart.
const restartNeeded = new Set<string>();

const firstLine = (text: string) => text.split('\n').map((l) => l.trim()).find(Boolean) ?? '';

/** Read-only Git: no optional locks, so `git status` does not refresh and rewrite the index while others use it. */
const readOnly = (git: GitRunner): GitRunner => (args, cwd, opts = {}) => git(args, cwd, { ...opts, env: { ...opts.env, GIT_OPTIONAL_LOCKS: '0' } });

/** Credentials in a remote URL (`https://user:token@host`, `https://token@host`) never reach the job output. */
export function redactRemote(line: string): string {
  return line.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, '$1[redacted]@');
}

/** The marker an update leaves under the workspace's Git folder after pulling, until its rebuild succeeds. */
export const WORKSPACE_MARKER = 'xrb-workspace-update';
export const CORE_MARKER = 'xrb-core-update';
/** Written under the Git folder when Update holds a workspace branch for a conflict; read by status for the Update tooltip. */
export const HELD_MARKER = 'xrb-update-held';
/** Last dependency inputs successfully prepared, not the original commit of a pending update. */
export const CORE_DEPENDENCIES_MARKER = 'xrb-core-dependencies';
/** What Git keeps under its folder while a merge, cherry-pick, revert, rebase, sequence or bisect is unfinished. */
const OPERATION_FILES = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START'];
async function markerPath(dir: string, git: GitRunner, marker: string): Promise<string | null> {
  const found = await git(['rev-parse', '--git-path', marker], dir);
  return found.code === 0 ? path.resolve(dir, firstLine(found.output)) : null;
}
async function readMarker(file: string | null): Promise<{ from: string } | null> {
  if (!file) return null;
  try {
    const value = JSON.parse(await fs.readFile(file, 'utf8')) as { from?: unknown };
    return { from: typeof value.from === 'string' && /^[0-9a-f]{7,64}$/.test(value.from) ? value.from : '' };
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? null : { from: '' };
  }
}

/** The held files stay on offer while the branch is the one that was held and the fetched default is still not part of it: checkpoint commits do not clear them. */
async function readHeld(file: string | null, dir: string, git: GitRunner, branch: string): Promise<{ files: string[]; reason: HeldReason } | null> {
  if (!file) return null;
  try {
    const value = JSON.parse(await fs.readFile(file, 'utf8')) as { branch?: unknown; target?: unknown; files?: unknown; reason?: unknown };
    if (value.branch !== branch || typeof value.target !== 'string' || !/^[0-9a-f]{40,64}$/.test(value.target)
      || !Array.isArray(value.files) || !value.files.length || !value.files.every(item => typeof item === 'string')) return null;
    return (await git(['merge-base', '--is-ancestor', value.target, 'HEAD'], dir)).code === 1
      ? { files: value.files as string[], reason: value.reason === 'unsaved' || value.reason === 'commit' ? value.reason : 'merge' } : null;
  } catch { return null; }
}

const CORE_NOT_A_CHECKOUT = 'The core is not a Git checkout: it updates with a new package.';
const REASONS: Record<RepoRole, { missing: string; notClone: string; detached: string }> = {
  workspace: { missing: 'The workspace folder does not exist.', notClone: 'The workspace is not a Git clone.', detached: 'The workspace is not on a branch (detached HEAD).' },
  core: { missing: CORE_NOT_A_CHECKOUT, notClone: CORE_NOT_A_CHECKOUT, detached: 'The core is not on a branch (detached HEAD).' },
};

/** Whether a repository can be fast-forwarded and how far it is from its upstream as of the last fetch. Writes nothing. */
export async function repoUpdateStatus(dir: string, options: RepoStatusOptions): Promise<RepoStatus> {
  const { role } = options, git = readOnly(options.git ?? runGit), why = REASONS[role];
  if (!await fs.stat(dir).then((s) => s.isDirectory(), () => false)) return unavailable(dir, role, why.missing);
  const top = await git(['rev-parse', '--show-toplevel'], dir);
  if (top.code === 127) return unavailable(dir, role, 'Git is not installed.');
  // A folder inside another clone (such as a workspace inside the core checkout) is not a clone of its own: never update that one.
  if (top.code !== 0 || !await samePath(firstLine(top.output), dir)) return unavailable(dir, role, why.notClone);
  const branch = await git(['symbolic-ref', '-q', '--short', 'HEAD'], dir);
  if (branch.code !== 0) return unavailable(dir, role, why.detached);
  const name = firstLine(branch.output);
  // A live branch need not track anything, so the held files are reported with or without an upstream.
  const heldFile = options.marker === WORKSPACE_MARKER ? await markerPath(dir, git, HELD_MARKER) : null;
  const held = await readHeld(heldFile, dir, git, name);
  const upstream = await git(['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'], dir);
  if (upstream.code !== 0) return unavailable(dir, role, `The branch ${name} has no upstream to update from.`, { branch: name, ...(held ? { held: held.files, heldReason: held.reason } : {}) });
  const counts = await git(['rev-list', '--left-right', '--count', 'HEAD...@{u}'], dir);
  if (counts.code !== 0 || !/^\d+\s+\d+$/.test(counts.output.trim())) return unavailable(dir, role, 'Cannot compare Git history; inspect the checkout before updating.', { branch: name });
  const [ahead, behind] = counts.output.trim().split(/\s+/).map(Number);
  const status = await git(['status', '--porcelain', '--untracked-files=all'], dir);
  if (status.code !== 0) return unavailable(dir, role, 'Cannot read Git status; inspect the checkout before updating.', { branch: name });
  const fetchHead = await git(['rev-parse', '--git-path', 'FETCH_HEAD'], dir);
  const fetchFile = path.resolve(dir, firstLine(fetchHead.output));
  const checkedMs = fetchHead.code === 0 ? (await fs.stat(fetchFile).catch(() => null))?.mtimeMs ?? null : null;
  const unfinished = options.marker ? !!await readMarker(await markerPath(dir, git, options.marker)) : false;
  const base = { branch: name, upstream: firstLine(upstream.output), ahead: ahead ?? 0, behind: behind ?? 0, dirty: status.output.split('\n').filter((l) => l.trim()).length, checkedMs, unfinished };
  if (options.lfs === 'required' && behind > 0 && (await git(['lfs', 'version'], dir)).code !== 0) return unavailable(dir, role, 'Git LFS is not installed.', base);
  return { dir, role, available: true, reason: null, ...base, ...(held ? { held: held.files, heldReason: held.reason } : {}) };
}

/** Status never fetches; both repositories are eligible for an explicit Update. */
export async function coreUpdateStatus(core: string, runner: GitRunner = runGit): Promise<RepoStatus> {
  return repoUpdateStatus(core, { role: 'core', lfs: 'optional', git: runner, marker: CORE_MARKER });
}

/**
 * Whether Update can run and how far the workspace is from its upstream as of the last fetch. Writes nothing.
 * `core` is the core checkout the panel runs from: a workspace at the same path is that one repository.
 */
export async function workspaceUpdateStatus(workspace: string, runner: GitRunner = runGit, core?: string): Promise<WorkspaceUpdateStatus> {
  if (core && await samePath(workspace, core)) return { ...await coreUpdateStatus(core, runner), role: 'workspace', sameAsCore: true };
  return repoUpdateStatus(workspace, { role: 'workspace', lfs: 'required', git: runner, marker: WORKSPACE_MARKER });
}

export type UpdateStep = 'check' | 'fetch' | 'lfs' | 'pull' | 'setup' | 'rebuild';
export const STEP_TITLES: Record<UpdateStep, string> = { check: 'Check', fetch: 'Fetch', lfs: 'LFS', pull: 'Pull', setup: 'Dependencies', rebuild: 'Rebuild' };

/** A refusal or failure at one step; the message says what happened and what to do. */
type RecoveryBlock = 'uncommitted-work' | 'local-commits';

export class UpdateError extends Error {
  fetched = false;
  defaultBranch: string | null = null;
  recoveryBlock?: RecoveryBlock;
  readonly step: UpdateStep;
  /** Full repository-relative paths, separate from the compact failure message. */
  readonly blockingFiles?: string[];
  constructor(step: UpdateStep, message: string, blockingFiles?: string[]) {
    super(`${STEP_TITLES[step]}: ${message}`);
    this.step = step;
    if (blockingFiles?.length) this.blockingFiles = [...blockingFiles];
  }
}

export interface RepoOutcome {
  role: RepoRole;
  roles: RepoRole[];
  dir: string;
  state: 'updated' | 'up-to-date' | 'failed';
  from: string | null;
  to: string | null;
  /** Original commit of a pending update, if setup/build is being resumed. */
  updateFrom: string | null;
  commits: number;
  fetched: boolean;
  defaultBranch: string | null;
  error: string | null;
  step: UpdateStep | null;
  pending: boolean;
  marker: string | null;
  retained?: string[];
  held?: string[];
  heldReason?: HeldReason;
  heldBackup?: { ref: string; files: string[] };
  merged?: { branch: string; commit: string };
  blockingFiles?: string[];
  recoveryBlock?: RecoveryBlock;
  verifiedTip?: RemoteTip;
}

export interface UpdateResult {
  state: 'updated' | 'up-to-date' | 'failed' | 'pending-activation';
  repositories: RepoOutcome[];
  coreDependencies: 'unchanged' | 'prepared' | 'failed' | 'deferred';
  rebuilt: string[];
  steps: FollowupStep[];
  restartRequired: boolean;
  lastLine: string;
  summary: string;
  title: string;
  repositoryLines: string[];
  nextAction: string;
}

export class UpdateFailure extends JobFailure {
  declare readonly result: UpdateResult;
  constructor(result: UpdateResult) { super(result.title, result, undefined, true); }
}

export interface UpdateDeps {
  git?: GitRunner;
  /** The core checkout the panel runs from; an identical workspace is updated only once. */
  core?: string;
  /** True when the core host is built and current, so only plugins need a rebuild. */
  coreHostCurrent?: () => Promise<boolean>;
  /** Injectable build boundary; production invokes the fetched recipe in a fresh Node process. */
  rebuild?: (pluginsOnly: boolean, ctx: JobContext, scope?: BuildScope) => Promise<string[]>;
  /** Injectable installer boundary; production uses the existing frozen public-core installer in a fresh process. */
  setupCore?: (core: string, ctx: JobContext) => Promise<void>;
  setupServices?: (core: string, workspace: string, ctx: JobContext) => Promise<void>;
  /** Test boundary; production verifies current outputs through the fresh recipe in the selected workspace. */
  outputsReady?: (scope: BuildScope) => Promise<boolean>;
  /** Only a serving panel can hand unfinished workspace follow-up to a replacement instance. */
  activation?: { instanceId: string; endpoint: string; loaded?: LoadedUpdateRevisions };
  /** The held snapshot the person explicitly chose to update. */
  heldReviewToken?: string;
  /** The commit of each checkout the person reviewed before pressing Update; a checkout without one updates to the fetched tip. */
  reviewed?: { core?: string; workspace?: string };
}

export interface LoadedUpdateRevisions { core: string | null; workspace: string | null }

/** Plugin ids from rebuilt native projects: a plugin's `<id>/runtime` subproject is the same plugin. */
export function rebuiltPluginNames(plugins: ReadonlyArray<{ dir: string }>): string[] {
  return [...new Set(plugins.map((plugin) => plugin.dir.split('/')[0]!))];
}

/**
 * Git LFS writes a progress update per chunk (each carriage return becomes a line). Keep one line per 5 % of progress,
 * and every other line as it is, so the job output stays readable.
 */
export function lfsProgressFilter(onLine: (line: string) => void): (line: string) => void {
  let last = -1, label = '';
  return (line) => {
    const progress = /^(.*?):\s+(\d{1,3})%/.exec(line);
    if (!progress) { onLine(line); return; }
    const percent = Number(progress[2]);
    if (progress[1] !== label) { label = progress[1]!; last = -1; }
    if ((percent === 100 && last !== 100) || last < 0 || percent >= last + 5) { last = percent; onLine(line); }
  };
}

/** Paths Git lists under "... would be overwritten by merge/checkout:" (tab-indented lines). */
export function overwrittenFiles(output: string): string[] {
  const files: string[] = [];
  let inList = false;
  for (const line of output.split('\n')) {
    if (/would be (overwritten|removed) by/.test(line)) { inList = true; continue; }
    if (inList && /^\s+\S/.test(line)) files.push(line.trim());
    else if (inList && line.trim()) inList = false;
  }
  return [...new Set(files)];
}

export interface FastForwardOptions {
  git?: GitRunner;
  role: RepoRole;
  lfs: 'required' | 'optional';
  /** The resume marker written after the fast-forward, until the caller's update finishes. */
  marker: string;
  /** The core can also be the selected user workspace; protect data for either workspace role. */
  workspaceData?: boolean;
  /** What Update does with local commits that no merged pull request carries; defaults to `full`. */
  reach?: Reach;
  /** Inspect a new held choice without moving the branch, index or working files. */
  reviewOnly?: boolean;
  /** The commit the person reviewed: Update lands exactly it, and leaves anything origin gained since for the next Update. */
  reviewed?: string;
}

export interface FastForwardResult {
  /** HEAD at the start of this attempt, distinct from the original pending update. */
  before: string;
  defaultBranch: string;
  fetched: true;
  verifiedTip: RemoteTip;
  /** Where the repository was before this update, or before the unfinished update it resumes. */
  from: string;
  to: string;
  commits: number;
  /** Local commits not on the upstream, when nothing was behind. */
  ahead: number;
  /** An earlier update moved this repository but did not finish. */
  pending: boolean;
  /** The marker file to remove once the update finishes, or null. */
  marker: string | null;
  retained: string[];
  /** The workspace branch was left as it was because merging the fetched default into it conflicts in these files. */
  held?: string[];
  heldReason?: HeldReason;
  /** The fetched default was merged into this workspace branch by a merge commit. */
  merged?: { branch: string; commit: string };
}

/** Freshly discover/fetch origin's default branch and bring that exact commit into the current branch: a fast-forward, a move past local
 * commits that a merged pull request already carries, or for a branch with other commits of its own a merge commit built from objects only. Unsafe local state is refused or the branch held
 * on a conflict. LFS downloads precede checkout; an update marker keeps post-pull work retryable. No stash, reset or forced refs.
 */
export async function fastForward(dir: string, ctx: JobContext, options: FastForwardOptions): Promise<FastForwardResult> {
  const git = cancellableGit(options.git ?? runGit, ctx);
  const prefix = options.role === 'core' ? 'Core: ' : 'Workspace: ';
  let defaultBranch: string | null = null, fresh = false;
  const fail = (at: UpdateStep, message: string, blockingFiles?: string[]) => Object.assign(new UpdateError(at, `${prefix}${message}`, blockingFiles), { fetched: fresh, defaultBranch });
  const step = (id: UpdateStep) => ctx.line(`step ${id}`);
  const quiet = (args: string[]) => readOnly(git)(args, dir);
  const out = (line: string) => ctx.line(redactRemote(line));
  const loud = (args: string[], env?: NodeJS.ProcessEnv, onLine: (line: string) => void = out) => { ctx.line(`> git ${args.join(' ')}`); return git(args, dir, { onLine, env }); };
  const checked = async (args: string[], at: UpdateStep = 'check', raw = false) => {
    const result = await readOnly(git)(args, dir, { raw });
    if (result.code !== 0) throw fail(at, `Git could not inspect ${args[0]}; check git status and retry Update.`);
    return raw ? result.output : result.output.trim();
  };
  const head = async () => {
    const sha = await checked(['rev-parse', '--verify', 'HEAD^{commit}']);
    if (!/^[0-9a-f]{40,64}$/.test(sha)) throw fail('check', 'Cannot read HEAD; repair the checkout before retrying Update.');
    return sha;
  };
  const top = await quiet(['rev-parse', '--show-toplevel']);
  if (top.code === 127) throw fail('check', 'Git is unavailable; install Git before retrying Update.');
  if (top.code !== 0) throw fail('check', options.role === 'core'
    ? 'The core is not a Git checkout; install a newer package instead of using Update.'
    : 'The workspace is not a Git clone; select an independent clone before retrying Update.');
  if (!await samePath(top.output.trim(), dir)) throw fail('check', 'This is not an independent clone; select its checkout root before retrying Update.');
  const attemptBefore = await head();
  let retained: string[] = [];
  if (options.reviewOnly) {
    const journal = await checked(['rev-parse', '--git-path', 'xrb-update-checkout']);
    if (await fs.lstat(path.resolve(dir, journal)).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; }))
      throw fail('check', 'An interrupted checkout needs Update recovery before review.');
  } else retained = await resumeProtectedCheckout(dir, git, out);
  const sourceStart = await head();
  let before = sourceStart;
  const marker = await markerPath(dir, readOnly(git), options.marker);
  if (!marker) throw fail('check', 'Cannot locate the update marker; check Git permissions and retry Update.');
  const pending = await readMarker(marker);
  if (pending) ctx.line(`${prefix}finishing the earlier update's setup and rebuild`);

  step('fetch');
  const advertised = await loud(['ls-remote', '--symref', 'origin', 'HEAD', 'refs/heads/*']);
  if (advertised.code !== 0) throw fail('fetch', 'Cannot discover origin default branch; check remote access and retry Update.');
  const defaults = [...advertised.output.matchAll(/^ref: refs\/heads\/(.+)\tHEAD\r?$/gm)].map(match => match[1]!);
  if (defaults.length !== 1) throw fail('fetch', 'Origin has no unambiguous default branch; repair its HEAD setting and retry Update.');
  defaultBranch = defaults[0]!;
  if ((await quiet(['check-ref-format', `refs/heads/${defaultBranch}`])).code !== 0
    || !advertised.output.split(/\r?\n/).some(line => new RegExp(`^[0-9a-f]{40,64}\\t`).test(line) && line.endsWith(`\trefs/heads/${defaultBranch}`)))
    throw fail('fetch', 'Origin default branch is invalid or missing; repair its HEAD setting and retry Update.');

  // Explicit refspec: neither a stale upstream nor a narrow configured fetch refspec can choose the target.
  // No '+' or force: a rewritten remote-tracking branch is an attention case, not permission to discard history.
  const fetched = await loud(['fetch', '--no-tags', '--no-recurse-submodules', 'origin', `refs/heads/${defaultBranch}:refs/remotes/origin/${defaultBranch}`]);
  if (fetched.code !== 0) throw fail('fetch', /\(non-fast-forward\)/i.test(fetched.output)
    ? 'The remote branch history changed; reconcile the branch manually before retrying Update.'
    : 'Could not fetch the remote branch; check your connection and remote access, then retry Update.');
  const fetchedTip = await checked(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'], 'fetch');
  if (!/^[0-9a-f]{40,64}$/.test(fetchedTip)) throw fail('fetch', 'Cannot read the fetched commit; inspect the checkout and retry Update.');
  fresh = true;
  let target = fetchedTip;
  if (options.reviewed && options.reviewed !== fetchedTip) {
    // A rewritten history no longer holds what was reviewed: refuse with the same words as a rewritten remote branch.
    const kept = await quiet(['merge-base', '--is-ancestor', options.reviewed, fetchedTip]);
    if (kept.code !== 0) throw fail('fetch', 'The remote branch history changed; reconcile the branch manually before retrying Update.');
    const later = Number((await checked(['rev-list', '--count', `${options.reviewed}..${fetchedTip}`], 'fetch')) || 0);
    target = options.reviewed;
    ctx.line(`${prefix}origin/${defaultBranch} is ${later} commit${later === 1 ? '' : 's'} past the list you reviewed; Update applies ${target.slice(0, 7)} and leaves ${later === 1 ? 'that commit' : 'those commits'} for the next Update.`);
  }
  const checkedMs = Date.now();

  const defaultRef = `refs/heads/${defaultBranch}`;
  const readBranch = async () => {
    const ref = await quiet(['symbolic-ref', '-q', 'HEAD']);
    return ref.code === 0 && ref.output.trim().startsWith('refs/heads/') ? ref.output.trim().slice('refs/heads/'.length) : '';
  };
  let branch = await readBranch();
  const recovery = `preserve local work, switch safely to ${defaultBranch} tracking origin/${defaultBranch}, then retry Update.`;
  if (!branch) throw fail('check', `Detached HEAD; ${recovery}`);
  const hasDefaultTracking = async (name: string) => {
    const remote = await quiet(['config', '--get', `branch.${name}.remote`]);
    const merge = await quiet(['config', '--get-all', `branch.${name}.merge`]);
    if (![remote.code, merge.code].every(code => code === 0 || code === 1))
      throw fail('check', 'Cannot inspect branch tracking; check Git configuration and retry Update.');
    return remote.code === 0 && merge.code === 0 && remote.output.trim() === 'origin' && merge.output.trim() === defaultRef;
  };
  // Where Git keeps each operation's file, asked once per Update: the checkout's Git folder does not move while it runs, and
  // every Git start can take a few hundred milliseconds on Windows. Whether each file exists is still read before every step.
  let operationFiles: string[] | undefined;
  const ensureUnchanged = async () => {
    if (await readBranch() !== branch || await head() !== before)
      throw fail('check', 'HEAD changed during Update; finish other Git work and retry Update.');
    if (!operationFiles) {
      // One rev-parse names every operation's file, a line each in the order asked.
      const files = (await checked(['rev-parse', ...OPERATION_FILES.flatMap(state => ['--git-path', state])], 'check', true)).trimEnd().split('\n');
      if (files.length !== OPERATION_FILES.length) throw fail('check', 'Cannot inspect other Git operations; inspect Git status and retry Update.');
      operationFiles = files.map(file => path.resolve(dir, file.trim()));
    }
    for (const file of operationFiles) {
      const exists = await fs.lstat(file).then(() => true, error => {
        if (error.code === 'ENOENT') return false;
        throw fail('check', 'Cannot inspect other Git operations; inspect Git status and retry Update.');
      });
      if (exists) throw fail('check', 'Another Git operation is in progress; finish or abort it yourself before retrying Update.');
    }
  };
  const downloaded = new Set<string>();
  const prepareLfs = async (commit: string) => {
    if (downloaded.has(commit)) return;
    // Optional LFS still must not silently check out pointers from a commit that tracks LFS files.
    const attributes = await quiet(['grep', '-l', 'filter=lfs', commit, '--', '.gitattributes', '**/.gitattributes']);
    if (attributes.code !== 0 && attributes.code !== 1) throw fail('lfs', 'Cannot inspect LFS attributes; check the fetched tree and retry Update.');
    if (options.lfs === 'required' || attributes.output.trim()) {
      if ((await quiet(['lfs', 'version'])).code !== 0) throw fail('lfs', 'Git LFS is required; install it and retry Update.');
      step('lfs');
      // Git LFS shows no progress when its output is not a terminal unless forced.
      const lfs = await loud(['lfs', 'fetch', 'origin', commit], { GIT_LFS_FORCE_PROGRESS: '1' }, lfsProgressFilter(out));
      if (lfs.code !== 0) throw fail('lfs', 'Could not download LFS files; check LFS remote access and retry Update.');
    }
    downloaded.add(commit);
  };
  let marked = !!pending;
  const markSourceChange = async () => {
    // A branch switch can change sources before the fast-forward begins.
    if (!marked) await fs.writeFile(marker, `${JSON.stringify({ from: sourceStart })}\n`);
    marked = true;
  };
  const discardUnusedMarker = async () => {
    if (marked && !pending && await head() === sourceStart) await fs.rm(marker, { force: true });
  };

  let landing = target, plan: ProjectPlan | null = null, held: string[] | null = null, heldReason: HeldReason = 'merge', createdMerge = false, mergedInto: string | null = null;
  let plannedLanding = target, plannedEdited: string[] | null = null;
  const rememberEdited = (files: string[]) => { plannedEdited = files; };
  const taken: { adopted: Extract<Adoption, { kind: 'adopt' }> | null } = { adopted: null };
  const reach = options.reach ?? 'full';
  type Hold = { landing: string; plan: null; held: string[]; merge: false; reason: HeldReason };
  // A conflict in the core is a refusal naming the files, never a success that leaves the old core to be built.
  const hold = (files: string[], reason: HeldReason, message: string, refuseCore = true): Hold => {
    if (refuseCore && options.role === 'core') throw fail('check', `Branch ${branch} was left as it is: ${message}`, files);
    const detail = reason === 'unsaved' ? `your unsaved edits clash with origin/${defaultBranch} in ${files.map(file => JSON.stringify(file)).join(', ')}.`
      : message.replace(/\. (?:Merge origin\/|Save or undo |Resolve that commit ).*$/, '.');
    ctx.line(`${prefix}branch ${branch} was left as it is: ${detail} Review the conflicting files in Update.`);
    return { landing: before, plan: null, held: files, merge: false, reason };
  };
  const quote = (files: string[]) => files.map(file => JSON.stringify(file)).join(', ');
  const holdWorkspace = (files: string[], refuseCore = true) => hold(files, 'merge', `origin/${defaultBranch} conflicts with it in ${quote(files)}. Merge origin/${defaultBranch} into ${branch} yourself, then run Update again.`, refuseCore);
  const holdUnsaved = (files: string[]) => hold(files, 'unsaved', `moving it to origin/${defaultBranch} clashes with your unsaved edits in ${quote(files)}. Save or undo that line in each file, then run Update again.`);
  // Local commits that a squash-merged pull request already carries move aside instead of colliding with their own squash.
  const adoptFirst = async (): Promise<Adoption & { held?: Hold }> => {
    const found = await adoptMergedWork({ dir, git, before, target, reach, line: out }).catch(mergeFailure);
    if (found.kind === 'adopt') taken.adopted = found;
    if (found.kind === 'refused') {
      const one = found.leftovers.length === 1, names = found.leftovers.map(commit => `${commit.sha.slice(0, 7)} ${commit.subject}`).join('; ');
      throw fail('fetch', `${found.leftovers.length} local commit${one ? ' is' : 's are'} not in merged ${found.prs.join(', ')} and Update will not carry ${one ? 'it' : 'them'}: ${names}. Push or move ${one ? 'it' : 'them'} off ${branch}, then retry Update.`);
    }
    if (found.kind !== 'hold') return found;
    return { ...found, held: hold(found.files, 'commit', `your commit ${found.commit.sha.slice(0, 7)} (${found.commit.subject}) is not in merged ${found.prs.join(', ')} and clashes with origin/${defaultBranch} in ${quote(found.files)}. Resolve that commit yourself, then run Update again.`) };
  };
  const bringIntoBranch = async (): Promise<{ landing: string; plan: ProjectPlan | null; held: string[] | null; merge: boolean; reason?: HeldReason }> => {
    const [mine, theirs] = (await checked(['rev-list', '--left-right', '--count', `${before}...${target}`], 'fetch')).split(/\s+/).map(Number);
    if (!theirs) return { landing: before, plan: null, held: null, merge: false };
    // Nothing of its own: the branch simply moves up, keeping its name and tracking.
    let commit = target;
    if (mine) {
      const found = await adoptFirst();
      if (found.kind === 'hold') return found.held!;
      if (found.kind === 'adopt') commit = found.landing;
      else {
        const message = `Merge origin/${defaultBranch} into ${branch}`;
        const merged = await mergeFetched(dir, git, before, target, message);
        if ('conflicts' in merged) return holdWorkspace(merged.conflicts);
        commit = merged.commit;
      }
    } else ctx.line(`${prefix}${branch} has no commits of its own; moving it to origin/${defaultBranch}.`);
    plannedLanding = commit;
    const projects = await planWorkingCopy(dir, git, before, commit, false, !!taken.adopted, false, rememberEdited);
    if (projects.conflicts.length) return taken.adopted ? holdUnsaved(projects.conflicts) : holdWorkspace(projects.conflicts);
    return { landing: commit, plan: projects, held: null, merge: commit !== target && !taken.adopted };
  };
  const mergeFailure = (error: unknown) => {
    if (error instanceof UpdateError || error instanceof JobCancelled) throw error;
    const detail = error instanceof CheckoutRefusal ? error.output || error.message : (error as Error).message;
    throw fail('check', `Could not merge origin/${defaultBranch} into ${branch}: ${redactRemote(detail).split('\n')[0]}`);
  };
  await ensureUnchanged();
  if (branch !== defaultBranch || !await hasDefaultTracking(branch)) {
    if (options.role !== 'workspace') throw fail('check', `Branch ${branch} has a missing, removed or non-default upstream; ${recovery}`);
    const keep = (kind: RecoveryBlock, message: string) => Object.assign(fail('check', message), { recoveryBlock: kind });
    // Git status cannot prove that paths marked assume-unchanged or skip-worktree are clean.
    const ensureVisible = async () => {
      if ((await checked(['ls-files', '-v', '-z'], 'check', true)).split('\0').some(entry => /^[a-zS] /.test(entry)))
        throw fail('check', `Git is hiding some tracked paths from status; ${recovery}`);
    };
    const ensureClean = async () => {
      if (await checked(['status', '--porcelain=v1', '--untracked-files=normal', '--ignore-submodules=none']))
        throw keep('uncommitted-work', `Branch ${branch} has uncommitted changes and was left in place; ${recovery}`);
      await ensureVisible();
    };
    const requireContained = async (commit: string, name: string) => {
      const ancestry = await quiet(['merge-base', '--is-ancestor', commit, target]);
      if (ancestry.code === 1) throw keep('local-commits', `Branch ${name} contains commits not on origin/${defaultBranch} and was left in place; ${recovery}`);
      if (ancestry.code !== 0) throw fail('check', `Cannot prove that branch ${name} is included in origin/${defaultBranch}; ${recovery}`);
    };
    const readDefault = async () => (await checked(['for-each-ref', '--format=%(objectname) %(refname)', defaultRef]))
      .split('\n').find(line => line.endsWith(` ${defaultRef}`))?.split(' ')[0];
    // A branch with its own commits or uncommitted work takes the fetched default in place; a clean branch already inside it returns to the default.
    const dirty = branch !== defaultBranch && !!await checked(['status', '--porcelain=v1', '--untracked-files=normal', '--ignore-submodules=none']);
    const insideDefault = branch !== defaultBranch && !dirty ? (await quiet(['merge-base', '--is-ancestor', before, target])).code : 0;
    if (insideDefault > 1) throw fail('check', `Cannot prove that branch ${branch} is included in origin/${defaultBranch}; ${recovery}`);
    if (branch !== defaultBranch && (dirty || insideDefault === 1)) {
      await ensureVisible();
      const outcome = await bringIntoBranch().catch(mergeFailure);
      landing = outcome.landing; plan = outcome.plan; held = outcome.held; createdMerge = outcome.merge; if (outcome.reason) heldReason = outcome.reason;
    } else {
    await ensureClean();
    await requireContained(before, branch);
    if (options.reviewOnly) {
      const heldMarker = await markerPath(dir, readOnly(git), HELD_MARKER);
      if (heldMarker) await fs.rm(heldMarker, { force: true });
      return { before: attemptBefore, from: sourceStart, to: before, commits: 0, ahead: 0, defaultBranch,
        fetched: true, verifiedTip: { available: false, branch: defaultBranch, tip: fetchedTip, checkedMs }, pending: !!pending, marker, retained };
    }
    const localDefault = await readDefault();
    const switchTarget = localDefault ?? before;
    if (switchTarget !== before) {
      await requireContained(switchTarget, defaultBranch);
      const changed = await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', before, switchTarget], 'check', true);
      if (changed.split('\0').some(keptWorkspacePath))
        throw fail('check', `Switching to ${defaultBranch} would change protected workspace files; ${recovery}`);
    }
    // Check and download both trees before a switch changes what the panel is serving.
    if (target !== switchTarget) await prepareLfs(target);
    if (switchTarget !== before) await prepareLfs(switchTarget);
    await ensureUnchanged();
    await ensureClean();
    if (await readDefault() !== localDefault) throw fail('check', `Branch ${defaultBranch} changed during Update; ${recovery}`);
    if (branch !== defaultBranch) {
      const fromBranch = branch;
      if (switchTarget !== before) await markSourceChange();
      const args = ['switch', '--no-guess', '--no-overwrite-ignore', '--no-recurse-submodules'];
      const switched = await loud(localDefault ? [...args, '--', defaultBranch] : [...args, '--no-track', '-c', defaultBranch, before]);
      if (switched.code !== 0) {
        await discardUnusedMarker();
        throw fail('check', `Could not switch from ${fromBranch} to ${defaultBranch} without disturbing local work; ${recovery}`);
      }
      branch = defaultBranch; before = switchTarget;
      ctx.line(`${prefix}switched from ${fromBranch} to ${defaultBranch} without moving the original branch.`);
    }
    await ensureUnchanged();
    if (!await hasDefaultTracking(branch)) {
      // The exact default was fetched even when the configured fetch refspec does not map it.
      for (const [key, value] of [['remote', 'origin'], ['merge', defaultRef]] as const) {
        if ((await loud(['config', '--local', '--replace-all', `branch.${branch}.${key}`, value])).code !== 0)
          throw fail('check', `Could not configure ${defaultBranch} to track origin/${defaultBranch}; ${recovery}`);
      }
      ctx.line(`${prefix}${defaultBranch} now tracks origin/${defaultBranch}.`);
    }
    }
  }
  await ensureUnchanged();
  const counts = await checked(['rev-list', '--left-right', '--count', `${before}...${landing}`], 'fetch');
  if (!/^\d+\s+\d+$/.test(counts)) throw fail('fetch', 'Cannot compare local and fetched history; inspect Git history before retrying Update.');
  let [ahead = 0, behind = 0] = counts.split(/\s+/).map(Number);
  // Commits a merged pull request carries are not ahead of anything: the checkout below moves the branch past them.
  if (taken.adopted) ahead = 0;
  if (ahead > 0 && behind > 0 && !plan && !held && !taken.adopted && landing === target) {
    const found = await adoptFirst();
    if (found.kind === 'adopt') { landing = found.landing; ahead = 0; }
    else if (found.kind === 'hold') { ({ landing, held, reason: heldReason } = found.held!); ahead = 0; behind = 0; }
    else if (reach === 'full') {
      // Nothing local is merged yet: the default branch takes a merge commit, as a live branch does.
      const merged = await mergeFetched(dir, git, before, target, `Merge origin/${defaultBranch} into ${branch}`).catch(mergeFailure);
      if ('conflicts' in merged) { ({ landing, held, reason: heldReason } = holdWorkspace(merged.conflicts)); ahead = 0; behind = 0; }
      else { landing = merged.commit; createdMerge = true; ahead = 0; }
    }
  }
  if (ahead > 0 && behind > 0) throw fail('fetch', `Local and remote branches have diverged; reconcile ${defaultBranch} with origin/${defaultBranch} manually before retrying Update.`);
  if (ahead > 0) ctx.line(`${prefix}${ahead} local commit${ahead === 1 ? '' : 's'} not on the remote; nothing to pull.`);
  // Planned once nothing local is ahead any more: a plain fast-forward, an adopted move or a merge commit. Commits of its own still refused are not planned, as planning would read them as incoming changes.
  const movedPast = !!taken.adopted || createdMerge;
  const keepsData = options.workspaceData ?? options.role === 'workspace';
  // An independent core keeps no workspace data, yet after an adopted move or a merge commit it plans unsaved source edits too.
  if (!plan && !held && ahead === 0 && behind > 0 && (keepsData || movedPast)) {
    // Unchanged tracked project files follow the incoming change and an edited one is merged; an adopted move or a merge commit plans source files too, as a live branch does, and a plain fast-forward keeps the checkout's own refusal for them.
    plannedLanding = landing;
    const projects = await planWorkingCopy(dir, git, before, landing, !movedPast, movedPast, !keepsData, rememberEdited).catch(mergeFailure);
    if (projects.conflicts.length) { ({ landing, held, reason: heldReason } = movedPast ? holdUnsaved(projects.conflicts) : holdWorkspace(projects.conflicts, false)); behind = 0; } else plan = projects;
  }

  if (behind > 0 && !options.reviewOnly) {
    await prepareLfs(target);
    await ensureUnchanged();
    step('pull');
    await markSourceChange();
    try {
      const kept = await checkoutFetchedCommit(dir, { git, before, target: landing, branch, followed: plan?.followed, merged: plan?.merges,
        workspace: options.workspaceData ?? options.role === 'workspace', workspaceLock: options.role === 'workspace', journaled: !!ctx.signal || !!taken.adopted || !!plan?.merges.length, adopted: taken.adopted ? { ref: backupRef(branch, before), prs: taken.adopted.prs, carried: taken.adopted.carried } : undefined, ensureUnchanged, line: out });
      retained = [...new Set([...retained, ...kept])];
      if (createdMerge) {
        mergedInto = branch;
        ctx.line(`${prefix}merged origin/${defaultBranch} into ${branch} (${landing.slice(0, 7)}).`);
      }
    } catch (error) {
      if (ctx.signal?.aborted) {
        ctx.line(`${prefix}Update cancelled. Retry Update to resume any interrupted checkout from its recovery journal; local work was not reset.`);
        throw new JobCancelled();
      }
      // A checkout journal is independent of the retryable build marker and must remain recoverable.
      const journal = await markerPath(dir, readOnly(git), 'xrb-update-checkout');
      if (!journal || !await fs.stat(journal).then(() => true, () => false)) await discardUnusedMarker();
      if (error instanceof CheckoutRefusal) { if (!error.outputLogged) out(error.output); throw fail('pull', error.message, error.files); }
      throw fail('pull', (error as Error).message);
    }
  }
  const to = await head();
  if (to !== (behind > 0 && !options.reviewOnly ? landing : before)) throw fail('pull', 'HEAD changed during Update; finish other Git work and retry Update.');
  if (pending?.from && (options.workspaceData ?? options.role === 'workspace')) {
    // A process can exit after retiring the checkout journal but before returning its notice.
    const range = await readOnly(git)(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', pending.from, to], dir, { raw: true });
    if (range.code === 0) retained = [...new Set([...retained, ...range.output.split('\0').filter(file => keptWorkspacePath(file)
      && (options.role === 'workspace' || file.toLowerCase() !== 'pnpm-lock.yaml'))])];
  }
  if (retained.length) out(`${prefix}Kept local user data: ${retained.map(file => JSON.stringify(file)).join(', ')}; upstream defaults were not applied. Inspect with git show ${target}:<path> (or git show ${target} -- <path> for deletions); adopt reviewed values through Settings or reconcile the workspace lock through explicit package preparation; copy wanted upstream project content into a separate project.`);
  const from = pending?.from || sourceStart;
  const count = await checked(['rev-list', '--count', `${from}..${to}`]);
  if (!/^\d+$/.test(count)) throw fail('check', 'Cannot read the update range; inspect Git history before retrying Update.');
  const verifiedTip = { available: false, branch: defaultBranch, tip: fetchedTip, checkedMs };
  if (held) {
    const comparison = await checked(['rev-list', '--left-right', '--count', `${before}...${plannedLanding}`], 'fetch');
    const diagnosticBehind = comparison.trim().split(/\s+/)[1] ?? 'unknown';
    ctx.line(`${prefix}held diagnostic: before=${before} landing=${landing} behind=${behind} plannedLanding=${plannedLanding} plannedBehind=${diagnosticBehind} edited=${JSON.stringify(plannedEdited)}`);
  }
  const heldMarker = await markerPath(dir, readOnly(git), HELD_MARKER);
  if (heldMarker) {
    if (held) {
      const contents = await heldContents(dir, held).catch(() => {
        ctx.line(`${prefix}could not capture held-file contents; Update must replan before replacing them.`);
        return null;
      });
      await fs.writeFile(heldMarker, `${JSON.stringify({ branch, before, target, defaultBranch, files: held, reason: heldReason, contents })}\n`);
    } else await fs.rm(heldMarker, { force: true });
  }
  return { before: attemptBefore, from, to, commits: Number(count), ahead, defaultBranch, fetched: true, verifiedTip, pending: !!pending, marker, retained,
    ...(held ? { held, heldReason } : {}), ...(mergedInto ? { merged: { branch: mergedInto, commit: to } } : {}) };
}

/**
 * Brings origin's default branch into each clone's remote-tracking ref and moves nothing else: no checkout, merge, marker or
 * file changes. A queued Update does this at once, while a running app still loads the core's and workspace's files.
 * A clone that cannot be fetched is reported on `line` and left to the Update that follows; `signal` stops it.
 */
export async function fetchUpdateSources(workspace: string, line: (text: string) => void, deps: Pick<UpdateDeps, 'core' | 'git'> & { signal?: AbortSignal }): Promise<void> {
  const git = deps.git ?? runGit, signal = deps.signal;
  const dirs = [...new Set([deps.core, workspace].filter((dir): dir is string => !!dir))];
  for (const dir of dirs) {
    if (signal?.aborted) return;
    try {
      const advertised = await git(['ls-remote', '--symref', 'origin', 'HEAD'], dir, { signal });
      const branch = /^ref: refs\/heads\/(.+)\tHEAD\r?$/m.exec(advertised.output)?.[1];
      if (advertised.code !== 0 || !branch || (await git(['check-ref-format', `refs/heads/${branch}`], dir, { signal })).code !== 0) { line(`Fetch skipped in ${dir}: origin has no usable default branch.`); continue; }
      const fetched = await git(['fetch', '--no-tags', '--no-recurse-submodules', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`], dir, { signal });
      line(fetched.code === 0 ? `Fetched origin/${branch} in ${dir}.` : `Fetch failed in ${dir}; Update retries it.`);
    } catch (error) { if (signal?.aborted) { line(`Fetch stopped in ${dir}.`); return; } line(`Fetch failed in ${dir}: ${redactRemote((error as Error).message)}`); }
  }
}

export interface UpdateStatus { core: RepoStatus; workspace: RepoStatus }

/** Both repositories of an update, read-only: the core the panel runs from and the selected workspace. */
export async function updateStatus(core: string, workspace: string, runner: GitRunner = runGit): Promise<UpdateStatus> {
  const [coreStatus, workspaceStatus] = await Promise.all([coreUpdateStatus(core, runner), workspaceUpdateStatus(workspace, runner, core)]);
  return { core: coreStatus, workspace: workspaceStatus };
}

/** Independent, index-safe HEAD inspection: a workspace folder inside core must not borrow core's HEAD. */
async function checkoutHead(dir: string, git: GitRunner): Promise<string | null> {
  const top = await readOnly(git)(['rev-parse', '--show-toplevel'], dir);
  if (top.code !== 0 || !await samePath(firstLine(top.output), dir)) return null;
  const head = await readOnly(git)(['rev-parse', '--verify', 'HEAD^{commit}'], dir);
  return head.code === 0 && /^[0-9a-f]{40,64}$/.test(head.output.trim()) ? head.output.trim() : null;
}

/** Record which sources the serving process started on, independently of any unfinished build. */
export async function loadedUpdateRevisions(core: string, workspace: string, git: GitRunner = runGit): Promise<LoadedUpdateRevisions> {
  const [coreHead, workspaceHead] = await Promise.all([checkoutHead(core, git), checkoutHead(workspace, git)]);
  return { core: coreHead, workspace: workspaceHead };
}

/** Fingerprint dependency inputs in the fetched tree independently of the pending update's original commit. */
async function coreDependencyFingerprint(core: RepoOutcome, git: GitRunner): Promise<string | null> {
  const tree = await readOnly(git)(['ls-tree', '-rz', '--full-tree', core.to!, '--',
    'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', '.npmrc', 'packages', 'tools'], core.dir);
  if (tree.code !== 0) throw new Error('Cannot inspect public core dependency inputs');
  const entries = tree.output.split('\0').filter(entry => {
    const file = entry.slice(entry.indexOf('\t') + 1);
    return /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.npmrc|(?:packages|tools)\/[^/]+\/(?:package\.json|\.npmrc))$/.test(file);
  });
  return entries.length ? createHash('sha256').update(entries.join('\0')).digest('hex') : null;
}

interface WorkspaceActivation {
  version: 1;
  instanceId: string;
  endpoint: string;
  core: string;
  workspace: string;
  coreHead: string;
  workspaceHead: string;
  workspaceFrom: string | null;
}

async function activationFile(core: string, workspace: string, git: GitRunner) {
  const key = createHash('sha256').update(await canonicalPath(workspace)).digest('hex').slice(0, 24);
  return markerPath(core, readOnly(git), `xrb-update-workspace-activation-${key}`);
}

/** Read only receipt ownership and shape here. Automatic continuation must separately check both exact revisions. */
async function readActivation(file: string, core: string, workspace: string) {
  const raw = await fs.readFile(file, 'utf8').catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  });
  if (!raw) return null;
  let value: WorkspaceActivation;
  try { value = JSON.parse(raw) as WorkspaceActivation; } catch { return null; }
  const sha = (head: unknown) => typeof head === 'string' && /^[0-9a-f]{40,64}$/.test(head);
  if (value?.version !== 1 || typeof value.instanceId !== 'string' || typeof value.endpoint !== 'string' || value.core !== await canonicalPath(core) || value.workspace !== await canonicalPath(workspace)
    || !sha(value.coreHead) || !sha(value.workspaceHead) || (value.workspaceFrom !== null && !sha(value.workspaceFrom))) return null;
  return { file, raw, value };
}

async function activationMatchesHeads(receipt: WorkspaceActivation, core: string, workspace: string, git: GitRunner): Promise<boolean> {
  return receipt.coreHead === await checkoutHead(core, git) && receipt.workspaceHead === await checkoutHead(workspace, git);
}

async function removeActivation(receipt: { file: string; raw: string }): Promise<void> {
  if (await fs.readFile(receipt.file, 'utf8').catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }) === receipt.raw) await fs.rm(receipt.file, { force: true });
}

function sourceBuildWork(core: string | undefined, workspace: string, deps: UpdateDeps, ctx: JobContext) {
  return {
    outputsReady: async (scope: BuildScope) => deps.outputsReady ? deps.outputsReady(scope)
      : core && !deps.rebuild ? updatedSourceOutputsReady(core, workspace, scope, undefined, ctx.signal) : false,
    build: async (scope: BuildScope) => {
      if (deps.rebuild) {
        const pluginsOnly = await deps.coreHostCurrent?.() ?? (scope === 'workspace' && await deps.outputsReady?.('core')) ?? false;
        ctx.line(`Native rebuild (${scope}): ${pluginsOnly ? 'plugins only (host current)' : 'host and plugins'}.`);
        return [...(pluginsOnly ? [] : ['app-host']), ...await deps.rebuild(pluginsOnly, ctx, scope)];
      }
      if (!core) throw new Error('Core checkout required for native rebuild');
      return rebuildUpdatedSources(core, workspace, ctx, undefined, scope);
    },
  };
}

/** A startup may claim the one exact workspace-only continuation. Failure leaves an explicit Update retry, not a loop. */
export async function pendingUpdateWorkspace(core: string, workspace: string, replacement: NonNullable<UpdateDeps['activation']>, deps: UpdateDeps) {
  const git = deps.git ?? runGit;
  const file = await activationFile(core, workspace, git);
  const receipt = file && await readActivation(file, core, workspace);
  if (!receipt || receipt.value.instanceId === replacement.instanceId || receipt.value.endpoint !== replacement.endpoint
    || (replacement.loaded && (replacement.loaded.core !== receipt.value.coreHead || replacement.loaded.workspace !== receipt.value.workspaceHead))
    || !await activationMatchesHeads(receipt.value, core, workspace, git)) return null;
  return async (ctx: JobContext) => {
    const checkedGit = cancellableGit(git, ctx), retry = `${receipt.file}.retry`;
    if ((await readActivation(receipt.file, core, workspace))?.raw !== receipt.raw
      || !await activationMatchesHeads(receipt.value, core, workspace, checkedGit)) return;
    // Claim by moving the same receipt: concurrent replacements cannot both claim it, and interrupted work can be retried explicitly.
    try { await fs.rename(receipt.file, retry); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; throw error; }
    if ((await readActivation(retry, core, workspace))?.raw !== receipt.raw
      || !await activationMatchesHeads(receipt.value, core, workspace, checkedGit)) return;
    ctx.line('Finishing workspace plugins after Update activation…');
    const work = sourceBuildWork(core, workspace, deps, ctx);
    try {
      if (!await work.outputsReady('workspace')) await work.build('workspace');
      throwIfJobCancelled(ctx);
      if ((await readActivation(retry, core, workspace))?.raw !== receipt.raw
        || !await activationMatchesHeads(receipt.value, core, workspace, checkedGit))
        throw new Error('source changed while finishing workspace plugins');
      if (receipt.value.workspaceFrom) {
        const marker = await markerPath(workspace, readOnly(checkedGit), WORKSPACE_MARKER);
        if (marker && (await readMarker(marker))?.from === receipt.value.workspaceFrom) await fs.rm(marker, { force: true });
      }
      await removeActivation({ file: retry, raw: receipt.raw });
      ctx.line('Workspace plugins are ready.');
    } catch (error) {
      throwIfJobCancelled(ctx);
      throw new Error(`Could not finish workspace plugins: ${redactRemote((error as Error).message)}. Retry Update.`);
    }
  };
}

/** Both attempts finish before the aggregate result fails; nothing rolls back an already advanced repository. */
export async function runUpdate(workspace: string, ctx: JobContext, deps: UpdateDeps): Promise<UpdateResult> {
  const git = cancellableGit(deps.git ?? runGit, ctx);
  const repositories: RepoOutcome[] = [];
  const targets: Array<{ role: RepoRole; roles: RepoRole[]; dir: string }> = [];
  const identical = !!deps.core && await samePath(workspace, deps.core);
  if (deps.core) targets.push({ role: 'core', roles: identical ? ['core', 'workspace'] : ['core'], dir: deps.core });
  if (!identical) targets.push({ role: 'workspace', roles: ['workspace'], dir: workspace });
  for (const target of targets) {
    ctx.line('step check');
    ctx.line(`${target.roles.join('/')} checkout: ${target.dir}`);
    const outcome: RepoOutcome = { ...target, state: 'failed', from: await checkoutHead(target.dir, git).catch(() => null), to: null,
      updateFrom: null, commits: 0, fetched: false, defaultBranch: null, error: null, step: null, pending: false, marker: null };
    repositories.push(outcome);
    try {
      const accepted = deps.heldReviewToken && target.role === 'workspace'
        ? await (await import('./update-held.ts')).applyHeldUpdate(target.dir, ctx, git, deps.heldReviewToken) : null;
      const moved = await fastForward(target.dir, ctx, { git, role: target.role, lfs: target.role === 'core' ? 'optional' : 'required',
        marker: target.role === 'core' ? CORE_MARKER : WORKSPACE_MARKER, workspaceData: target.roles.includes('workspace'), reviewed: deps.reviewed?.[target.role] });
      Object.assign(outcome, { state: moved.commits || moved.pending || accepted ? 'updated' : 'up-to-date', from: accepted?.before ?? moved.before, to: moved.to,
        updateFrom: moved.from, commits: moved.commits, fetched: true, defaultBranch: moved.defaultBranch, verifiedTip: moved.held ? undefined : moved.verifiedTip,
        pending: moved.pending || moved.before !== moved.to || !!accepted, marker: moved.marker, retained: moved.retained, held: moved.held, heldReason: moved.heldReason, merged: moved.merged,
        ...(accepted ? { heldBackup: { ref: accepted.backup, files: accepted.files } } : {}) });
    } catch (e) {
      throwIfJobCancelled(ctx);
      outcome.to = await checkoutHead(target.dir, git).catch(() => null);
      outcome.error = redactRemote((e as Error).message);
      outcome.step = e instanceof UpdateError ? e.step : 'check';
      if (e instanceof UpdateError) {
        outcome.fetched = e.fetched; outcome.defaultBranch = e.defaultBranch;
        if (e.blockingFiles) outcome.blockingFiles = e.blockingFiles;
        if (e.recoveryBlock) outcome.recoveryBlock = e.recoveryBlock;
      }
      ctx.line(outcome.error);
    }
  }

  const core = repositories.find(repo => repo.role === 'core');
  const workspaceRepo = repositories.find(repo => repo.role === 'workspace');
  const readyPair = core?.state === 'updated' && core.from !== core.to && !!core.to && !!workspaceRepo?.to && workspaceRepo.state !== 'failed';
  const file = deps.core && workspaceRepo && core?.state !== 'failed' && workspaceRepo.state !== 'failed' ? await activationFile(deps.core, workspace, git) : null;
  const activation = deps.activation;
  // Explicit Update already freshly checked both repositories. A receipt belongs to the checkouts, even if a
  // different port or revision made automatic continuation unsafe. Build only from the newly checked inputs.
  const unclaimed = file && deps.core ? await readActivation(file, deps.core, workspace) : null;
  const claimed = file && deps.core ? await readActivation(`${file}.retry`, deps.core, workspace) : null;
  const retries = [unclaimed, claimed].filter(receipt => receipt !== null);
  const activateWorkspace = activation && readyPair && file ? async () => {
    const value: WorkspaceActivation = { version: 1, instanceId: activation.instanceId, endpoint: activation.endpoint,
      core: await canonicalPath(core.dir), workspace: await canonicalPath(workspace),
      coreHead: core.to!, workspaceHead: workspaceRepo.to!, workspaceFrom: workspaceRepo.pending ? workspaceRepo.updateFrom : null };
    if (value.coreHead !== await checkoutHead(core.dir, git) || value.workspaceHead !== await checkoutHead(workspace, git))
      throw new Error('Source changed before workspace plugin activation could be recorded');
    const tmp = `${file}.${randomUUID()}.tmp`;
    try { await fs.writeFile(tmp, `${JSON.stringify(value)}\n`, { flag: 'wx' }); await fs.rename(tmp, file); }
    finally { await fs.rm(tmp, { force: true }); }
  } : undefined;
  const { coreDependencies, rebuilt, steps } = await finishUpdateWork(repositories, ctx, {
    sanitize: redactRemote, ...sourceBuildWork(deps.core, workspace, deps, ctx), activateWorkspace, retryWorkspace: retries.length > 0,
    prepareCore: async core => {
      const fingerprint = await coreDependencyFingerprint(core, git);
      const receipt = await markerPath(core.dir, readOnly(git), CORE_DEPENDENCIES_MARKER);
      if (!receipt) throw new Error('Cannot locate the core dependency receipt');
      let installed: unknown = null;
      try {
        const value: unknown = JSON.parse(await fs.readFile(receipt, 'utf8'));
        if (value && typeof value === 'object' && 'fingerprint' in value) installed = value.fingerprint;
      } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
      if (fingerprint && installed !== fingerprint) {
        await fs.writeFile(receipt, '{}\n');
        await (deps.setupCore ?? setupUpdatedCore)(core.dir, ctx);
        await fs.writeFile(receipt, `${JSON.stringify({ fingerprint })}\n`);
        return 'prepared';
      }
      ctx.line(fingerprint ? 'Core dependency inputs match the last successful preparation; no package install needed.'
        : 'No public core dependency inputs; no package install needed.');
      return 'unchanged';
    },
    prepareComponents: async () => {
      if (!deps.core || !await fs.access(path.join(deps.core, 'embedded')).then(() => true, () => false)) return;
      ctx.line('Rebuild: check application components…');
      await (deps.setupServices ?? rebuildUpdatedServices)(deps.core, workspace, ctx);
    },
  });
  const pendingActivation = steps.some(step => step.state === 'pending-activation');
  if (!pendingActivation && !workspaceRepo?.pending && steps.some(step => step.id === 'workspace-build' && ['unchanged', 'completed'].includes(step.state)))
    for (const receipt of retries) await removeActivation(receipt);
  const componentsPending = steps.some(step => step.id === 'components' && ['failed', 'deferred'].includes(step.state));
  const followUp = steps.filter(step => ['failed', 'deferred'].includes(step.state));
  const buildError = unfinishedSteps(repositories, steps)
    .map(step => `${step.label}: ${step.state} — ${redactRemote(step.reason ?? 'retry Update')}`).join('; ') || null;
  const restartKey = async (dir: string) => JSON.stringify([activation?.instanceId ?? null, await canonicalPath(dir)]);
  for (const repo of repositories) {
    // Build markers record where unfinished work began, not the revision this instance started on. A replacement
    // can already be running newer code even when its automatic workspace receipt was too old to claim.
    const alreadyLoaded = !!repo.to && activation?.loaded?.[repo.role] === repo.to;
    if ((repo.from && repo.to && repo.from !== repo.to) || (!alreadyLoaded && repo.updateFrom && repo.updateFrom !== repo.to))
      restartNeeded.add(await restartKey(repo.dir));
  }
  // Another panel may have moved the core and cleared its build marker before this instance recovered the receipt.
  const loadedCore = activation?.loaded?.core;
  if (retries.length && loadedCore && core?.to && core.state !== 'failed' && loadedCore !== core.to)
    restartNeeded.add(await restartKey(core.dir));
  const restartRequired = (await Promise.all(targets.map(target => restartKey(target.dir)))).some(key => restartNeeded.has(key));
  const failed = !!buildError || repositories.some(repo => repo.state === 'failed' && !keptOnBranch(repo));
  const activationLine = restartRequired
    ? activation && !failed ? 'Restart required: the panel will restart when idle.'
      : 'Restart required: restart the panel to load the updated code; Update did not restart the panel.'
    : 'No repository code changed in this run; no restart needed.';
  const lastLine = componentsPending ? `Application components still need Rebuild; retry Update. ${activationLine}` : activationLine;
  const descriptions = repositories.map(repo => {
    const label = repo.roles.map(role => role === 'core' ? 'Core' : 'Workspace').join('/');
    const range = `${repo.from ?? 'unknown'} → ${repo.to ?? 'unknown'}`;
    return `${label}: ${range}; ${repo.state === 'failed' ? repo.error?.replace(/\.$/, '') : repo.state === 'up-to-date'
      ? repo.held?.length ? `left as it is: origin/${repo.defaultBranch} conflicts with your copies in ${repo.held.join(', ')}; review the conflicting files in Update` : `nothing to pull after fresh fetch of origin/${repo.defaultBranch}` : `fetched origin/${repo.defaultBranch}, ${repo.commits} commit(s) in update${repo.pending ? ', setup/build pending' : ''}`}.`;
  });
  const setupSummary = `Core dependencies: ${coreDependencies}.`;
  const buildSummary = followUp.length ? `Follow-up: ${steps.map(step => `${step.label} ${step.state}`).join('; ')}.`
    : `Rebuilt: ${rebuilt.length ? rebuilt.join(', ') : 'nothing'}.`;
  const presentation = compactUpdateResult(repositories, steps, restartRequired);
  const result: UpdateResult = { state: failed ? 'failed' : pendingActivation ? 'pending-activation' : repositories.some(repo => repo.state === 'updated') ? 'updated' : 'up-to-date',
    repositories, coreDependencies, rebuilt, steps, restartRequired, lastLine, ...presentation };
  ctx.line(`Update result: ${presentation.title}.`);
  for (const description of descriptions) ctx.line(description);
  ctx.line(setupSummary);
  ctx.line(buildSummary);
  ctx.line(lastLine);
  if (failed) throw new UpdateFailure(result);
  return result;
}

/** CLI boundary retains partial results and the required last-line restart instruction after a failure. */
export async function runUpdateCommand(workspace: string, ctx: JobContext, deps: UpdateDeps): Promise<number> {
  try { await runUpdate(workspace, ctx, deps); return 0; }
  catch (error) {
    if (!(error instanceof UpdateFailure)) ctx.line(`Update failed: ${redactRemote((error as Error).message)}`);
    return 1;
  }
}
