// Background jobs (design D10): web build, package build, host rebuild, icon render. Output is
// kept per job (last lines, so a reloaded page shows the history) and streamed to the UI.
import { execFile, spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendJobLine, isMaintenanceAttempt, JOB_LINE_QUIET_MS, lineProgress, MAX_JOB_LINES, pipelineStage, type JobProgress } from '../ui/shared/models/job-lines.ts';

export type JobKind = 'run' | 'preview-run' | 'web-build' | 'source-export' | 'package' | 'packager-setup' | 'tool-setup' | 'headset-runtime' | 'publication' | 'host-rebuild' | 'icon-render' | 'cache-cleanup' | 'desktop-setup' | 'mesh-setup' | 'update' | 'project-refresh' | 'publisher-account' | 'publisher-setup' | 'test-preparation' | 'voice-model-download';
export type JobState = 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
export type JobOperation = 'publish' | 'update' | 'activate' | 'delete-release' | 'unpublish';
export type JobFailureCode = 'inputs-changed' | 'prerequisite-failed';

export interface JobPublication {
  enabled: boolean;
  publisher: string;
  id: string;
  slug: string;
  routes?: Record<string, string>;
  versions?: Record<string, string>;
}

/** The immutable release decision a versioned publication job was queued with. */
export interface JobRelease {
  /** requested version (publish/update) */
  version?: string;
  /** retained release to deploy (activate) or remove (delete-release) */
  releaseId?: string;
  /** the catalog revision the request was validated against */
  expectedRevision: string | null;
}

export interface Job {
  id: number;
  /** Stable across queue transitions; numeric row IDs may be reused after a panel restart. */
  instance?: string;
  kind: JobKind;
  /** Fixed prerequisite action for associating desktop setup output with its checklist rows. */
  setupAction?: 'toolchain' | 'native-deps';
  projectId: string | null;
  title: string;
  state: JobState;
  queuedMs: number | null;
  startedMs: number;
  endedMs: number | null;
  exitCode: number | null;
  error: string | null;
  /** Stable reason for short notices; `error` and `lines` keep the diagnostic. */
  failureCode?: JobFailureCode;
  operation: JobOperation | null;
  publication: JobPublication | null;
  release: JobRelease | null;
  result: unknown;
  /** Cancel was requested; the job ends cancelled once its current process tree has stopped. */
  cancelling?: boolean;
  /** Whether Cancel is offered now (see JOB_CANCEL_POLICY), and why not when it is not. */
  cancellable?: boolean;
  cancelBlocked?: string | null;
  /** Terminal cancellation, after owned commands and job cleanup have stopped. */
  cancelled?: boolean;
  /** The background build never committed output because its inputs changed. It is not a failure or a person's Cancel. */
  superseded?: boolean;
  /** Update's current step (its last `step <id>` line), kept because /api/jobs sends only the last lines. */
  step?: string | null;
  /** The package pipeline stage (its last `pipeline: <stage>` line), kept apart from the trimmed lines. */
  stage?: string | null;
  /** An install's current counted step (its last `Step X of Y: name` line), kept because /api/jobs sends only the last lines. */
  counted?: string | null;
  /** The current activity's count, from its latest progress line; null once that activity is done. */
  progress?: JobProgress | null;
  /** While queued: the title of the job it waits for (it starts by itself when that one ends). */
  waitingFor?: string | null;
  /** Started by the panel's own background keeper, not by a person: it gives way to every person's job. */
  background?: boolean;
  /** A person pressed Cancel on this background job: the keeper leaves its piece alone until a file in it changes. */
  cancelledByPerson?: boolean;
  lines: string[];
}

export const MAX_LINES = MAX_JOB_LINES;
/** Progress-only changes reach pages at most this often; stage changes and ends at once. */
const PROGRESS_CHANGE_MS = 1000;

export class JobRefused extends Error {}

export class JobIssue extends Error {
  readonly failureCode: JobFailureCode;
  constructor(message: string, failureCode: JobFailureCode) { super(message); this.failureCode = failureCode; }
}

/** A failed operation can retain its partial results and a mandatory final recovery instruction. */
export class JobFailure extends Error {
  readonly result: unknown;
  readonly lastLine?: string;
  readonly outputLogged: boolean;
  constructor(message: string, result: unknown, lastLine?: string, outputLogged = false) {
    super(message); this.result = result; this.lastLine = lastLine; this.outputLogged = outputLogged;
  }
}

export interface JobProcessOptions extends SpawnOptions { cancellation?: 'ipc' }

export interface JobContext {
  readonly jobId?: number;
  /** Optional for existing callers; maintenance runners propagate it to every process boundary. */
  readonly signal?: AbortSignal;
  /** Appends a line to the job output. */
  line(text: string): void;
  /** Runs a program (no shell), streaming its output; rejects on a non-zero exit. */
  run(cmd: string, args: string[], opts?: JobProcessOptions): Promise<void>;
}

/** Removes terminal colour/control sequences (ESC [ ... letter). */
export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, '');
}

/** Splits streamed output into lines; progress written with \r counts as a line too. */
export class LineSplitter {
  private rest = '';
  private readonly onLine: (l: string) => void;
  constructor(onLine: (l: string) => void) {
    this.onLine = onLine;
  }
  push(chunk: string): void {
    const parts = (this.rest + chunk).split(/\r\n|\n|\r/);
    this.rest = parts.pop() ?? '';
    for (const p of parts) if (p.trim()) this.onLine(p);
  }
  flush(): void {
    if (this.rest.trim()) this.onLine(this.rest);
    this.rest = '';
  }
}

/**
 * Ends only this owned process tree, and waits for Windows taskkill to finish with descendants. On Windows it answers each
 * process id taskkill named: every process it ended or failed to end, and that process's parent.
 */
export async function killTree(pid: number | undefined): Promise<number[]> {
  if (!pid) return [];
  if (process.platform === 'win32') return new Promise<number[]>((resolve) => {
    let said = '';
    const kill = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [kill.stdout, kill.stderr]) stream.setEncoding('latin1').on('data', (text: string) => { said += text; });
    // Each line names a process and its parent by number, in words of the system's language.
    kill.once('error', () => resolve([])).once('close', () => resolve((said.match(/\d+/g) ?? []).map(Number)));
  });
  try { process.kill(-pid, 'SIGKILL'); } catch { try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ } }
  return [];
}

/**
 * Ends an owned child's process tree and resolves once nothing of it can hold the caller: the child has exited, a process
 * its tree left suspended has been ended, and the child's output pipes are closed. `startedMs` is Date.now() read before
 * the spawn.
 */
export async function endOwnedProcess(child: ChildProcess, startedMs: number): Promise<void> {
  // A child that did not start reports 'error' and never 'exit'.
  if (child.pid === undefined) return;
  const exited = child.exitCode !== null || child.signalCode !== null ? Promise.resolve()
    : new Promise<void>(resolve => child.once('exit', () => resolve()));
  const tree = new Set([child.pid, ...await killTree(child.pid)]);
  if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  await exited;
  await releaseLeftovers(child, { tree: [...tree], fromMs: startedMs, toMs: Date.now() });
}

/** A command's processes, and the span from its start until every one of them had been ended. */
export interface OwnedTree { tree: number[]; fromMs: number; toMs: number }

/**
 * Closes an exited child's output pipes, first ending any process its tree left suspended that still holds them.
 *
 * taskkill /T ends the processes it finds as it starts, so a child the tree creates meanwhile is missed, and one being
 * created when its parent is ended stays suspended (measured: a Git fetch ended mid-run left its
 * `git maintenance run --auto` suspended, with no CPU time, for as long as it was watched). It holds the pipes it inherited,
 * so they never reach end of file and Node's 'close' never comes; it would also keep its working folder in use. Processes
 * outside Node's job object, as every grandchild is, outlive the panel.
 */
async function releaseLeftovers(child: ChildProcess, owned: OwnedTree): Promise<void> {
  // A pipe whose last writer has exited reaches end of file in the turn that reports the exit.
  await new Promise(resolve => setImmediate(resolve));
  const held = [child.stdout, child.stderr].some(stream => stream && !stream.readableEnded && !stream.destroyed);
  if (held && process.platform === 'win32') await endSuspendedLeftovers(owned);
  child.stdout?.destroy(); child.stderr?.destroy();
}

// A suspended process whose parent has exited can never be resumed by it, so ending one takes nothing that would run.
// CreationDate has the system clock's coarse tick, hence the margins. A parent id now held by a process created later
// belongs to another process, so that parent has exited too. A process counts as the tree's only when its parent's id is
// one of the tree's and it was created within the tree's span: Windows reuses an id only once its process has exited, and
// the tree's processes were alive until they were ended within that span. Any other suspended orphan, such as a program
// of the person's own started meanwhile, is only named.
const SUSPENDED_LEFTOVERS = ({ tree, fromMs, toMs }: OwnedTree) => `$ErrorActionPreference = 'Stop'
$tree = @{}; foreach ($id in @(${tree.join(',')})) { $tree[$id] = $true }
$all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate, Name | Where-Object { $_.CreationDate })
$born = @{}; foreach ($p in $all) { $born[[int]$p.ProcessId] = ([DateTimeOffset]$p.CreationDate).ToUnixTimeMilliseconds() }
foreach ($p in $all) {
  $id = [int]$p.ProcessId; $parent = [int]$p.ParentProcessId; $at = $born[$id]
  if ($at -lt ${fromMs - 100} -or ($born.ContainsKey($parent) -and $born[$parent] -le $at)) { continue }
  $threads = @((Get-Process -Id $id -ErrorAction SilentlyContinue).Threads)
  if (-not $threads.Count -or @($threads | Where-Object { $_.ThreadState -ne 'Wait' -or $_.WaitReason -ne 'Suspended' }).Count) { continue }
  if ($tree.ContainsKey($parent) -and $at -le ${toMs + 100}) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; "ENDED $($p.Name) $id" }
  else { "LEFT $($p.Name) $id, started by $parent" }
}`;

/**
 * Ends each suspended process the owned tree created and left without its parent, and names in one log line every other
 * suspended orphan created since the tree started, which it leaves alone. A search that fails ends nothing it had not found.
 */
export function endSuspendedLeftovers(owned: OwnedTree): Promise<void> {
  return new Promise(resolve => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SUSPENDED_LEFTOVERS(owned)],
    { windowsHide: true, timeout: 30_000 }, (_error, stdout) => {
      const found = String(stdout).split(/\r?\n/);
      const named = (kind: string) => found.filter(line => line.startsWith(kind)).map(line => line.slice(kind.length)).join('; ');
      if (named('ENDED ')) console.warn(`Ended what the cancelled command's processes left suspended: ${named('ENDED ')}`);
      if (named('LEFT ')) console.warn(`Left alone, as no process of the cancelled command started them: suspended ${named('LEFT ')}`);
      resolve();
    }));
}

/**
 * The longest working folder Windows starts a program in: MAX_PATH less the trailing backslash and terminator. Long path
 * support does not lift it (measured with it on: 258 characters start, 259 fail).
 */
const WINDOWS_START_FOLDER_LIMIT = 258;

/** Node's own start error ("spawn cmd.exe ENOENT") blames the program even when its working folder is the cause. */
function startFailure(cmd: string, cwd: string | URL | undefined, error: NodeJS.ErrnoException): Error {
  const folder = cwd === undefined ? process.cwd() : path.resolve(cwd instanceof URL ? fileURLToPath(cwd) : cwd);
  const reason = !existsSync(folder) ? 'the folder does not exist'
    : process.platform === 'win32' && folder.length > WINDOWS_START_FOLDER_LIMIT
      ? `the folder is ${folder.length} characters long, and Windows starts programs only in folders of up to ${WINDOWS_START_FOLDER_LIMIT} characters; use a shorter folder`
      : error.message;
  return Object.assign(new Error(`Could not start ${cmd} in ${folder}: ${reason}`, { cause: error }),
    { code: error.code, errno: error.errno, syscall: error.syscall, path: error.path });
}

/** Streams an owned command; cooperative recipe workers stop their command before releasing locks/receipts. */
export function runProcess(cmd: string, args: string[], onLine: (l: string) => void, opts: JobProcessOptions = {}, signal?: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new JobCancelled()); return; }
    const { cancellation, ...spawnOptions } = opts;
    const startedMs = Date.now();
    const p = spawn(cmd, args, { ...spawnOptions, detached: process.platform !== 'win32', windowsHide: true,
      stdio: cancellation === 'ipc' ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'] });
    let killing: Promise<void> | undefined, fallback: ReturnType<typeof setTimeout> | undefined;
    const force = () => { killing ??= endOwnedProcess(p, startedMs); };
    const onAbort = () => {
      if (cancellation === 'ipc' && p.connected) {
        p.send({ type: 'xrb-cancel' }, error => { if (error) force(); });
        fallback = setTimeout(force, 10000);
      } else force();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    const release = () => { signal?.removeEventListener('abort', onAbort); clearTimeout(fallback); };
    const out = new LineSplitter(onLine), err = new LineSplitter(onLine);
    // A command Windows refuses to start still gets its output pipes, and reading them fails with ENOTCONN; unheard,
    // that error ends this whole process. The child's own 'error' below reports why it did not start.
    const pipeError = (error: Error) => { if (p.pid !== undefined) onLine(`Output pipe failed: ${error.message}`); };
    p.stdout!.setEncoding('utf8').on('data', (d: string) => out.push(d)).on('error', pipeError);
    p.stderr!.setEncoding('utf8').on('data', (d: string) => err.push(d)).on('error', pipeError);
    p.on('error', (error: NodeJS.ErrnoException) => {
      if (p.pid !== undefined) { reject(error); return; }
      // With an IPC channel no 'close' follows a failed start, so nothing else releases the Cancel listener.
      release();
      reject(startFailure(cmd, spawnOptions.cwd, error));
    });
    p.on('close', async (code) => {
      release();
      await killing;
      out.flush(); err.flush();
      if (signal?.aborted) reject(new JobCancelled()); else resolve(code ?? 1);
    });
  });
}

/** A job stopped by its Cancel action, distinct from an ordinary failure. */
export class JobCancelled extends Error { constructor() { super('cancelled'); } }

export function throwIfJobCancelled(ctx: Pick<JobContext, 'signal'>): void {
  if (ctx.signal?.aborted) throw new JobCancelled();
}

/** Fresh recipe workers retain their ordinary finally/receipt cleanup when the parent requests Cancel. */
export function workerJobContext(): { ctx: JobContext; dispose: () => void } {
  const abort = new AbortController();
  const cancel = (message: unknown) => { if ((message as { type?: string })?.type === 'xrb-cancel') abort.abort(); };
  const disconnect = () => abort.abort();
  process.on('message', cancel); process.on('disconnect', disconnect);
  return {
    ctx: { signal: abort.signal, line: text => console.log(text), async run(cmd, args, opts) {
      const code = await runProcess(cmd, args, text => console.log(text), opts, abort.signal);
      if (code !== 0) throw new Error(`Command exited with ${code}`);
    } },
    dispose() { process.off('message', cancel); process.off('disconnect', disconnect); if (process.connected) process.disconnect?.(); },
  };
}

/**
 * The cancel contract: every job can be cancelled unless its kind says why not (this table is exhaustive, so a new
 * kind must decide). Cancel aborts `ctx.signal`: the running `ctx.run` process tree stops, no further step starts
 * (`ctx.run` and `throwIfJobCancelled` refuse), and the job ends `cancelled` with "<Kind> cancelled", even if its body
 * returns afterwards. Bodies doing long work without `ctx.run` check `throwIfJobCancelled(ctx)` at safe points and
 * clean up what they started (a Run stops its dev server and host); partial files stay in their own fresh generations.
 * A queued job can always be cancelled: it has not started.
 */
export const JOB_CANCEL_POLICY: Record<JobKind, true | string> = {
  'run': true, 'preview-run': true, 'web-build': true, 'source-export': true, 'package': true, 'packager-setup': true,
  'tool-setup': true, 'headset-runtime': true, 'host-rebuild': true, 'icon-render': true, 'cache-cleanup': true, 'mesh-setup': true, 'voice-model-download': true,
  // Update retains its immutable checkout journal and unfinished-work receipts for a safe retry.
  'update': true, 'project-refresh': true,
  // Sign-in waits for a browser login and Install for a package manager; both stop with their process.
  'publisher-account': true, 'publisher-setup': true,
  // A Debug Test's preparation copies, builds or installs into its own test copy, package or Quest app.
  'test-preparation': true,
  // Core native-library setup only downloads into a fresh generation; the toolchain installer is decided per job below.
  'desktop-setup': true,
  'publication': 'Publishing changes a live site: once started it finishes or fails on its own.',
};
const JOB_LABELS: Partial<Record<JobKind, string>> = { 'host-rebuild': 'Rebuild', 'update': 'Update', 'desktop-setup': 'Setup', 'run': 'Run', 'preview-run': 'Run',
  'web-build': 'Build', 'package': 'Package', 'publication': 'Publication', 'source-export': 'Source export', 'icon-render': 'Icon render',
  'publisher-account': 'Sign-in', 'publisher-setup': 'Install', 'test-preparation': 'Prepare' };
/** Why this job cannot be cancelled right now, or null when it can. */
export function cancelBlockedReason(job: Pick<Job, 'kind' | 'setupAction' | 'state'>): string | null {
  if (job.state === 'queued') return null;
  if (job.kind === 'desktop-setup' && job.setupAction === 'toolchain') return 'The elevated build-tools installer cannot be stopped from the panel; use its own Cancel.';
  const policy = JOB_CANCEL_POLICY[job.kind];
  return policy === true ? null : policy;
}
export const isCancellableJob = (job: Pick<Job, 'kind' | 'setupAction' | 'state'>): boolean => cancelBlockedReason(job) === null;
/** Keeps the job's published cancel state (`cancellable`, `cancelBlocked`) current for the panel's Cancel button. */
export function publishCancelState(job: Job): void {
  const reason = cancelBlockedReason(job);
  job.cancellable = reason === null; job.cancelBlocked = reason;
}

/**
 * Jobs that conflict with an active job wait in a queue and start by themselves, in order, once nothing they conflict
 * with is active. These kinds refuse instead, and so does any job whose conflict is with one of them: an update replaces
 * the sources every job reads and ends with a restart; desktop setup runs an elevated installer; cache maintenance
 * deletes what other jobs use. Each is a deliberate maintenance step the person starts when the panel is quiet, never one
 * that should fire later on its own. A background job is the exception: any job queues behind a cancelled background job
 * instead of refusing, since the person never started it.
 */
export const JOB_REFUSES_TO_QUEUE: ReadonlySet<JobKind> = new Set(['update', 'desktop-setup', 'cache-cleanup']);
export const isQueueableJob = (kind: JobKind): boolean => !JOB_REFUSES_TO_QUEUE.has(kind);
/**
 * A queued job needs the output of an earlier job when it would use what that job makes: the app's build (same app),
 * the app's package (same app), or the host (any app). If that job fails or is cancelled, the queued one fails at once
 * with its name; otherwise a queued job runs whether the job before it succeeded or not. A background job that is
 * cancelled or fails fails nothing behind it: it was never asked for, and the queued job builds for itself.
 */
const NEEDS_OUTPUT: Partial<Record<JobKind, { kind: JobKind; sameProject: boolean }[]>> = {
  'run': [{ kind: 'web-build', sameProject: true }, { kind: 'host-rebuild', sameProject: false }],
  'preview-run': [{ kind: 'web-build', sameProject: true }],
  'package': [{ kind: 'web-build', sameProject: true }, { kind: 'host-rebuild', sameProject: false }],
  'icon-render': [{ kind: 'web-build', sameProject: true }, { kind: 'host-rebuild', sameProject: false }],
  'publication': [{ kind: 'web-build', sameProject: true }, { kind: 'package', sameProject: true }],
};
const needsOutputOf = (queued: Pick<Job, 'kind' | 'projectId'>, ended: Pick<Job, 'kind' | 'projectId'>): boolean =>
  !!NEEDS_OUTPUT[queued.kind]?.some(need => need.kind === ended.kind && (!need.sameProject || (!!queued.projectId && queued.projectId === ended.projectId)));

/** Why a new job of `kind` for `projectId` may not run alongside the active job `j`, or null when it may. */
function conflictWith(kind: JobKind, projectId: string | null, j: Pick<Job, 'kind' | 'projectId' | 'title' | 'state'>): string | null {
  if (kind === 'source-export' || j.kind === 'source-export') return `${j.title} is active: source export cannot overlap other jobs`;
  if (kind === 'desktop-setup' || j.kind === 'desktop-setup') return `${j.title} is active: desktop setup cannot overlap other jobs`;
  if (kind === 'cache-cleanup' || j.kind === 'cache-cleanup') return `${j.title} is active: cache maintenance cannot overlap other jobs`;
  if (kind === 'voice-model-download' && ['run', 'preview-run'].includes(j.kind) || j.kind === 'voice-model-download' && ['run', 'preview-run'].includes(kind)) return null;
  if (['run', 'preview-run'].includes(kind) || ['run', 'preview-run'].includes(j.kind)) return `${j.title} is active: run preparation cannot overlap other jobs`;
  // An update changes the sources every other job reads, and ends with a native rebuild.
  if (kind === 'update' || j.kind === 'update') return `${j.title} is active: an update cannot overlap other jobs`;
  if (j.kind === kind) return kind === 'publication' ? `${j.title} is ${j.state}: publications run one at a time` : `a ${kind} job is already running (${j.title})`;
  const pair = new Set([j.kind, kind]);
  if (pair.has('host-rebuild') && (pair.has('package') || pair.has('icon-render')))
    return `${j.title} is running: native rebuild cannot overlap packaging or icon rendering`;
  if (pair.has('packager-setup') && pair.has('package')) return `${j.title} is running: wait for toolchain setup or packaging to finish`;
  if (j.projectId && j.projectId === projectId && (
    (pair.has('package') && pair.has('web-build')) ||
    (pair.has('publication') && (pair.has('web-build') || pair.has('package')))
  )) return `${j.title} is ${j.state} for this project`;
  return null;
}

interface JobWork {
  ready: boolean;
  /** The same action (kind, app and title, or an explicit key): a second request attaches to this job. */
  key: string;
  body: (ctx: JobContext) => Promise<unknown>;
  ctx: JobContext;
  abort: AbortController;
}

const terminal = (job: Job) => job.state === 'done' || job.state === 'failed' || job.state === 'cancelled';

export class JobRunner extends EventEmitter {
  /** Optional admission barrier: reserve the job now, but drain passive work before running its body. */
  beforeStart: () => Promise<void> | void = () => {};
  private readonly jobs: Job[] = [];
  private maintenance: Pick<Job, 'id' | 'kind' | 'state'> | null = null;
  private readonly work = new Map<number, JobWork>();
  private nextId = 1;
  private readonly keep: number;
  /** How long a packager's per-entry lines may go without one being kept; and the clock it is measured by (tests). */
  lineQuietMs = JOB_LINE_QUIET_MS;
  now: () => number = () => Date.now();
  private changes = 0;
  /** Each job's `changes` count at its latest change or line (see changedSince). */
  private readonly changedAt = new WeakMap<Job, number>();

  constructor(keep = 30) {
    super();
    this.keep = keep;
    // Registered before any other listener, so a job's count has moved before anyone is told of the change.
    const changed = (job: Job) => { this.changedAt.set(job, ++this.changes); };
    this.on('change', changed);
    this.on('line', changed);
  }

  list(): Job[] {
    return this.jobs.map((j) => ({ ...j, lines: j.lines.slice(-200) }));
  }

  /** Moves with every change and line of any job; a list read now is at this revision. */
  get revision(): number {
    return this.changes;
  }

  /** The jobs that changed or wrote a line after `revision`, whole: every line they hold. */
  changedSince(revision: number): Job[] {
    return this.jobs.filter(j => (this.changedAt.get(j) ?? 0) > revision).map(j => ({ ...j, lines: [...j.lines] }));
  }

  /** The latest attempt survives history retention and Clear, without retaining its logs or results. */
  latestMaintenance() { return this.maintenance; }

  private recordMaintenance(job: Job): void {
    if (!isMaintenanceAttempt(job) || (this.maintenance && job.id < this.maintenance.id)) return;
    this.maintenance = { id: job.id, kind: job.kind, state: job.state };
  }

  get(id: number): Job | undefined {
    return this.jobs.find((j) => j.id === id);
  }

  running(): Job[] {
    return this.jobs.filter((j) => j.state === 'running');
  }

  active(): Job[] {
    return this.jobs.filter((j) => j.state === 'queued' || j.state === 'running');
  }

  /** Forgets finished jobs (done, failed or cancelled); queued and running ones stay. */
  clearFinished(): number {
    const before = this.jobs.length;
    for (let i = this.jobs.length - 1; i >= 0; i--) if (terminal(this.jobs[i]!)) this.jobs.splice(i, 1);
    return before - this.jobs.length;
  }

  /** Why a new job of `kind` would have to wait (or, for a kind that refuses to queue, is refused) now, or null. */
  conflict(kind: JobKind, projectId: string | null): string | null {
    for (const j of this.active()) { const why = conflictWith(kind, projectId, j); if (why) return why; }
    return null;
  }

  /** The active job of this action key, if any: a repeat of the same request attaches to it. */
  private duplicateOf(key: string): Job | undefined {
    return this.active().find(job => this.work.get(job.id)?.key === key);
  }

  private launch(job: Job): void {
    const work = this.work.get(job.id);
    if (!work?.ready) return;
    const waited = job.state === 'queued';
    job.state = 'running';
    job.startedMs = Date.now();
    job.waitingFor = null;
    publishCancelState(job);
    this.recordMaintenance(job);
    this.emit('change', job);
    if (waited) work.ctx.line(job.kind === 'publication' ? 'Starting queued publication job.' : 'Starting: the job it waited for has ended.');
    void (async () => {
      try {
        throwIfJobCancelled(work.ctx);
        job.result = await work.body(work.ctx);
        throwIfJobCancelled(work.ctx);
        job.state = 'done';
      } catch (e) {
        const aborted = work.abort.signal.aborted;
        const superseded = !aborted && !!job.background && e instanceof JobIssue && e.failureCode === 'inputs-changed';
        if (superseded) job.superseded = true;
        job.cancelled = aborted || superseded;
        job.state = job.cancelled ? 'cancelled' : 'failed';
        job.error = aborted ? `${JOB_LABELS[job.kind] ?? 'Job'} cancelled` : (e as Error).message;
        if (!job.cancelled && e instanceof JobIssue) job.failureCode = e.failureCode;
        if (e instanceof JobFailure) job.result = e.result;
        if (!(e instanceof JobFailure && e.outputLogged)) {
          work.ctx.line(`${superseded ? 'SUPERSEDED' : aborted ? 'CANCELLED' : 'FAILED'}: ${job.error}`);
          if (e instanceof JobFailure && e.lastLine) work.ctx.line(e.lastLine);
        }
      }
      job.endedMs = Date.now();
      this.work.delete(job.id);
      this.recordMaintenance(job);
      this.emit('change', job);
      this.emit('end', job);
      // A background job cancelled for a person's action is no failed output: the person's job prepares what it needs.
      if (job.state !== 'done' && !job.background) this.failDependents(job);
      this.pump();
    })();
  }

  /** Ends a queued job before it starts (Cancel, or the job whose output it needs did not succeed). */
  private endQueued(job: Job, state: 'cancelled' | 'failed', error: string): void {
    const work = this.work.get(job.id);
    work?.abort.abort();
    job.state = state; job.cancelled = state === 'cancelled'; job.error = error; job.endedMs = Date.now(); job.waitingFor = null;
    if (state === 'failed') job.failureCode = 'prerequisite-failed';
    work?.ctx.line(`${state === 'cancelled' ? 'CANCELLED' : 'FAILED'}: ${error}`);
    this.work.delete(job.id);
    publishCancelState(job);
    this.recordMaintenance(job);
    this.emit('change', job);
    this.emit('end', job);
    if (state === 'failed' && !job.background) this.failDependents(job);
  }

  private failDependents(ended: Job): void {
    for (const queued of this.jobs.filter(j => j.state === 'queued' && j.queuedMs !== null && j.queuedMs <= (ended.endedMs ?? Date.now()) && j.id > ended.id && needsOutputOf(j, ended)))
      this.endQueued(queued, 'failed', `Not started: it needs the output of "${ended.title}", which ${ended.state === 'cancelled' ? 'was cancelled' : 'failed'}. Try again.`);
  }

  /**
   * Starts every queued job, in order, that conflicts with no running job and no job queued before it (so a later job
   * never overtakes an earlier one it conflicts with). The others wait on, naming the job they wait for.
   */
  private pump(): void {
    const ahead: Job[] = [...this.running()];
    for (const job of this.jobs.filter(j => j.state === 'queued')) {
      const work = this.work.get(job.id);
      // A person's job never starts beside background work: it waits for the background job to end (it was cancelled).
      const blocker = ahead.find(other => conflictWith(job.kind, job.projectId, other) || (other.background && !job.background));
      if (!blocker && work?.ready) { this.launch(job); ahead.push(job); continue; }
      const waitingFor = blocker ? blocker.title : null;
      if (job.waitingFor !== waitingFor) {
        job.waitingFor = waitingFor;
        if (waitingFor) work?.ctx.line(`Queued: waiting for ${waitingFor}.`);
        this.emit('change', job);
      }
      ahead.push(job);
    }
  }

  /**
   * Starts a job, or queues it behind the active jobs it conflicts with (it starts by itself, in order, when they end).
   * A request for the same action as an active queueable job (same kind, app and title, or the same `key`) returns that job
   * instead of adding a second. Throws JobRefused only when the new job or a job it conflicts with refuses to queue
   * (JOB_REFUSES_TO_QUEUE). Returns at once.
   */
  start(
    kind: JobKind,
    projectId: string | null,
    title: string,
    body: (ctx: JobContext) => Promise<unknown>,
    operation: JobOperation | null = null,
    publication: JobPublication | null = null,
    release: JobRelease | null = null,
    options: { key?: string; background?: boolean } = {},
  ): Job {
    const key = options.key ?? `${kind}\0${projectId ?? ''}\0${title}`;
    // A kind that refuses to queue refuses a repeat too: a second Update is refused, never merged into the first.
    const same = isQueueableJob(kind) ? this.duplicateOf(key) : undefined;
    if (same) return same;
    const background = options.background === true;
    // Background work never refuses or delays a person's job: it is told to stop and the job queues behind its end.
    // A background job is the opposite: it starts only beside nothing a person started.
    if (background) {
      const person = this.active().find(j => !j.background);
      if (person) throw new JobRefused(`${person.title} is ${person.state}: background work waits for it`);
    } else this.cancelBackground();
    const blockers = this.active().filter(j => j.background && !background || conflictWith(kind, projectId, j));
    const refusing = blockers.find(j => !j.background && (!isQueueableJob(kind) || !isQueueableJob(j.kind)));
    if (refusing) throw new JobRefused(conflictWith(kind, projectId, refusing)!);
    const admission = this.beforeStart();
    const queued = !!admission || blockers.length > 0;
    const now = Date.now();
    const job: Job = {
      id: this.nextId++, instance: randomUUID(), kind, projectId, title, state: queued ? 'queued' : 'running', queuedMs: queued ? now : null, waitingFor: blockers[0]?.title ?? null,
      startedMs: now, endedMs: null, exitCode: null, error: null, operation, publication, release: release ? { ...release } : null, result: null, lines: [],
      ...(background ? { background: true } : {}),
    };
    let progressChangedMs = 0, progressTimer: NodeJS.Timeout | undefined;
    // The latest progress always reaches pages: a throttled one is sent when its interval ends, unless the job has.
    const sendProgress = () => { clearTimeout(progressTimer); progressTimer = undefined; progressChangedMs = Date.now(); if (!terminal(job)) this.emit('change', job); };
    const line = (raw: string) => {
      const text = stripAnsi(raw);  // tools like vite colour their output even into a pipe
      // A packager's per-entry lines keep one per whole percent; the progress below still reads every line.
      appendJobLine(job.lines, text, job.stage, MAX_LINES, this.now(), this.lineQuietMs);
      if (kind === 'update' && /^step [a-z]+$/.test(text)) job.step = text.slice('step '.length);
      if (/^Step \d+ of \d+: [a-z][a-z0-9-]*$/.test(text)) job.counted = text;
      this.emit('line', job, text);
      const stage = pipelineStage(text), progress = lineProgress(text, stage ?? job.stage);
      if (stage && stage !== job.stage) { job.stage = stage; job.progress = null; clearTimeout(progressTimer); progressTimer = undefined; this.emit('change', job); return; }
      if (progress === undefined) return;
      job.progress = progress;
      const wait = PROGRESS_CHANGE_MS - (Date.now() - progressChangedMs);
      if (!progress || progress.at === progress.total || wait <= 0) { sendProgress(); return; }
      if (!progressTimer) { progressTimer = setTimeout(sendProgress, wait); progressTimer.unref?.(); }
    };
    const abort = new AbortController();
    const ctx: JobContext = {
      jobId: job.id,
      signal: abort.signal,
      line,
      run: async (cmd, args, opts) => {
        if (abort.signal.aborted) throw new JobCancelled();
        line(`> ${[cmd, ...args].map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);
        const code = await runProcess(cmd, args, line, opts, abort.signal);
        job.exitCode = code;
        if (code !== 0) throw new Error(`exit code ${code}`);
      },
    };
    publishCancelState(job);
    this.jobs.push(job);
    this.recordMaintenance(job);
    const work: JobWork = { body, ctx, ready: !admission, abort, key };
    this.work.set(job.id, work);
    while (this.jobs.length > this.keep) {
      const i = this.jobs.findIndex(terminal);
      if (i < 0) break;
      this.jobs.splice(i, 1);
    }
    if (queued) {
      this.emit('change', job);
      if (kind === 'publication' && this.running().some(current => current.kind === 'publication')) line('Waiting for the current publication job to finish.');
      else if (job.waitingFor) line(`Queued: waiting for ${job.waitingFor}.`);
    } else this.launch(job);
    if (admission) void admission.catch(error => { work.body = async () => { throw error; }; }).then(() => {
      work.ready = true;
      if (job.state === 'queued') this.pump();
    });
    return job;
  }

  /**
   * Asks every active background job to stop; resolves once each has ended (or after `timeoutMs`, so a stuck process
   * never holds a person's action). A queued background job ends at once.
   */
  cancelBackground(timeoutMs = 0): Promise<void> {
    const jobs = this.active().filter(j => j.background);
    for (const job of jobs) { try { this.cancel(job.id); } catch { /* ended meanwhile */ } }
    if (!timeoutMs) return Promise.resolve();
    return Promise.race([Promise.all(jobs.map(job => this.wait(job))).then(() => {}), new Promise<void>(resolve => setTimeout(resolve, timeoutMs).unref())]);
  }

  /** Stops a running cancellable job: its current process tree ends and the job becomes cancelled. */
  cancel(id: number): Job {
    const job = this.get(id), work = this.work.get(id);
    if (!job || !work || terminal(job)) throw new JobRefused('That job is not running');
    const blocked = cancelBlockedReason(job);
    if (blocked) throw new JobRefused(`${job.title} cannot be cancelled: ${blocked}`);
    // A queued job has not started: it ends at once, and the jobs behind it move up.
    if (job.state === 'queued') {
      this.endQueued(job, 'cancelled', `${JOB_LABELS[job.kind] ?? 'Job'} cancelled before it started`);
      this.pump();
      return job;
    }
    if (!work.abort.signal.aborted) { work.ctx.line('Cancelling…'); job.cancelling = true; work.abort.abort(); this.emit('change', job); }
    return job;
  }

  /** Resolves when the job has ended. */
  wait(job: Job): Promise<Job> {
    if (terminal(job)) return Promise.resolve(job);
    return new Promise((resolve) => {
      const on = (j: Job) => {
        if (j.id !== job.id) return;
        this.off('end', on);
        resolve(j);
      };
      this.on('end', on);
    });
  }
}
