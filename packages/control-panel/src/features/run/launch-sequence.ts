import { HttpError } from '../../http.ts';
import type { Job } from '../../jobs.ts';
import type { LaunchProgress } from '../../host-status.ts';

export type LaunchPlatform = 'Browser' | 'Desktop' | 'Headset';

/** The reasons a page reads off a launch refusal to stay silent: the person pressed Play twice, or pressed Stop. */
export const LAUNCH_IN_PROGRESS = 'launch-in-progress';
export const LAUNCH_STOPPED = 'launch-stopped';

/** The platform a Play press asks for, read from the decoded path segments of a POST to an app's preview, Headset run or Desktop run; null for any other request. */
export function launchPlatformOf(method: string, segments: readonly string[]): LaunchPlatform | null {
  if (method !== 'POST' || segments[0] !== 'api' || segments[1] !== 'projects') return null;
  // The projects router's own reading: an archive prefix takes the next segment as the project's name, so the action is what follows it.
  const archived = segments.length >= 4 && /^(?:bundled:|workspace:)?archive$/.test(segments[2]!);
  const rest = segments.slice(archived ? 4 : 3);
  const action = rest.length === 1 && segments.length > 3 ? rest[0] : undefined;
  return action === 'preview' ? 'Browser' : action === 'headset-run' ? 'Headset' : action === 'run' ? 'Desktop' : null;
}

/** What makes two Browser or Headset Plays the same Play. A named attempt is one-use, so its Play never matches another. */
export function browserLaunchKey(b: { runMode: string; token?: unknown; connection?: unknown; lane?: unknown; attempt?: string }, unique: () => string): string {
  return [b.runMode, b.token, b.connection, b.lane, b.attempt === undefined ? '' : unique()].join('\0');
}

/** What makes two Desktop Plays the same Play; `eyeMarker` is the marker as admitted, not as asked. */
export function desktopLaunchKey(b: { jobKey?: unknown; cameraView?: unknown; versionFrom?: unknown }, eyeMarker: boolean): string {
  return [b.jobKey, b.cameraView, b.versionFrom, eyeMarker].map(String).join('\0');
}

export class LaunchStopped extends HttpError {
  constructor(message = 'The launch was stopped') { super(409, message, { reason: LAUNCH_STOPPED }); }
}

export interface LaunchSequencePorts {
  /** Holds the activity other panel work reads as "an app is being prepared"; the returned function releases it. */
  hold(platform: LaunchPlatform): () => void;
  /** Runs once after every release, with the lock already free. */
  released(): void;
  jobs: { wait(job: Job): Promise<Job>; cancel(id: number): unknown; activeIds(): number[]; /** Whether the job still waits in the queue and was not cancelled. */ isQueued(id: number): boolean };
  log(line: string): void;
  now?(): number;
}

/**
 * The one launch a Play press runs: lock, admit, prepare, start, wait until visible. It is the only owner of the launch lock,
 * of Stop's reach into a launch, and of the one failure line, so each is decided here and nowhere else.
 */
export class LaunchSequence {
  private active: Launch | null = null;
  /** Play requests that reached the panel and are not at the door yet; Stop cancels them, so no launch starts after it. */
  private readonly waiting = new Set<object>();
  private readonly cancelled = new WeakSet<object>();
  /** The launch a press arrived beside, for presses that may only attach to it. */
  private readonly overlaps = new WeakMap<object, Launch>();
  /** What a press that has not reached the door was for, so a refusal before the door still writes its one line. */
  private readonly arrivals = new WeakMap<object, { app: string; platform: LaunchPlatform; at: number }>();
  private readonly ports: LaunchSequencePorts;
  constructor(ports: LaunchSequencePorts) { this.ports = ports; }

  /**
   * Notes a Play request at the panel's first dispatch, before any wait: a second press while another is still on its way
   * to the door, or while a launch is running and not queued, is answered here at once. The returned function ends the note.
   */
  expect(request: object, platform?: LaunchPlatform, app = ''): () => void {
    if (this.waiting.size || (this.active && platform && this.active.platform !== platform) || (this.active && !(this.active.jobId !== null && this.ports.jobs.isQueued(this.active.jobId)))) throw new HttpError(409, 'An app is already being launched', { reason: LAUNCH_IN_PROGRESS });
    // A press that arrived beside a queued launch may only attach to it: if that launch ends while the press waits, it is refused, never started as a new Play.
    if (this.active) this.overlaps.set(request, this.active);
    this.waiting.add(request);
    if (platform) this.arrivals.set(request, { app, platform, at: (this.ports.now ?? performance.now.bind(performance))() });
    return () => { this.waiting.delete(request); };
  }

  /** A press refused before its door (discovery, project lookup): the one failure line, with the time spent waiting for it. */
  refused(request: object, error: unknown): void {
    const arrival = this.arrivals.get(request);
    if (!arrival || !this.waiting.has(request) || this.cancelled.has(request) || error instanceof LaunchStopped) return;
    if (((error as HttpError)?.details as { reason?: unknown } | undefined)?.reason === LAUNCH_IN_PROGRESS) return;
    this.waiting.delete(request); this.arrivals.delete(request);
    const ms = Math.round((this.ports.now ?? performance.now.bind(performance))() - arrival.at);
    this.ports.log(failureLine(`[panel] ${arrival.platform} launch of ${label(arrival.app)} failed at dispatch (dispatch ${ms} ms): `, error, []));
  }

  /** The queued launch this press arrived beside, if any. */
  holderOf(request: object): Launch | undefined { return this.overlaps.get(request); }
  isCancelled(request: object): boolean { return this.cancelled.has(request); }
  /** A press Stop already cancelled is answered as stopped, whatever later step would have refused it. */
  throwIfCancelled(request: object): void { if (this.cancelled.has(request)) throw new LaunchStopped(); }

  /** Cancels the Play requests that have not reached the door; Stop calls it at dispatch, before it waits for anything. */
  cancelWaiting(): void {
    // A cancelled Play may be inside the plugin scan it joined; that scan (and only that one) is kept here, because Stop's own call comes after this one emptied the set.
    for (const request of this.waiting) { const scan = this.requestScans.get(request); if (scan) this.sharedScans.push(scan); this.cancelled.add(request); }
    this.waiting.clear();
  }
  private sharedScans: Promise<void>[] = [];
  private readonly requestScans = new WeakMap<object, Promise<void>>();
  /** A press that joined the plugin scan before its door: Stop and the press's stopped reply wait for that scan, not for any other. */
  joinScan(request: object, scan: Promise<void>): void { this.requestScans.set(request, scan.catch(() => {})); }
  scanOf(request: object): Promise<void> | undefined { return this.requestScans.get(request); }

  /** Takes the lock at the door; a launch already running is answered at once, starting nothing. */
  begin(app: string, platform: LaunchPlatform, request?: object): Launch {
    if (request) { this.waiting.delete(request); if (this.cancelled.has(request)) throw new LaunchStopped(); }
    if (this.active || (request && this.overlaps.has(request))) throw new HttpError(409, 'An app is already being launched', { reason: LAUNCH_IN_PROGRESS });
    const launch = new Launch(app, platform, this.ports, () => { if (this.active === launch) this.active = null; this.ports.released(); });
    this.active = launch;
    return launch;
  }

  get current(): Launch | null { return this.active; }

  /** The job this app's launch on this platform was handed to, if it waits in the queue. */
  queuedJobOf(app: string, platform: LaunchPlatform): number | null { return this.active?.app === app && this.active.platform === platform ? this.active.jobId : null; }

  /** Stop: cancels Play requests not yet at the door, ends the launch at whatever step it is in, and resolves once all its own work ended. The lock is let go after the shutdown that called it (`Launch.after`). */
  async stop(): Promise<void> {
    this.cancelWaiting();
    // The admitted launch is told first, so the scan wait below never delays its cancellation.
    const launch = this.active;
    launch?.stop();
    // A Play cancelled before its door may have started the shared plugin scan; Stop answers once that scan is over.
    const scans = this.sharedScans; this.sharedScans = [];
    await Promise.all(scans);
    await launch?.unwound;
  }

  /** Ends when the plugin scans of the Plays Stop cancelled before their door have ended; a Stop that joins another shutdown waits for it too. */
  scansSettled(): Promise<void> { return Promise.all([...this.sharedScans]).then(() => {}); }
}

export class Launch {
  readonly app: string;
  readonly platform: LaunchPlatform;
  jobId: number | null = null;
  /** Resolves when the launch's own work ended; `finished` when the lock was given up, after the shutdown tails. */
  readonly finished: Promise<void>;
  readonly unwound: Promise<void>;
  /** What the launch was asked to do, so a repeated press attaches only to the same action. */
  action = '';
  private readonly tails = new Set<Promise<unknown>>();
  private unwind!: () => void;
  private readonly abort = new AbortController();
  private readonly stopHooks = new Set<() => void>();
  private readonly times: { step: string; ms: number }[] = [];
  private step: { name: string; since: number } | null = null;
  private failedLogged = false;
  private failure: unknown = null;
  /** The last output lines of a build or queued job that failed, for the one failure line. */
  private evidence: string[] = [];
  private done = false;
  private handedOver = false;
  private unhold: (() => void) | null = null;
  private finish!: () => void;

  private readonly ports: LaunchSequencePorts;
  private readonly free: () => void;
  constructor(app: string, platform: LaunchPlatform, ports: LaunchSequencePorts, free: () => void) {
    this.app = app; this.platform = platform; this.ports = ports; this.free = free;
    // The door's own work (reading the request) is timed from the lock, like every later step.
    this.step = { name: 'door', since: this.now() };
    this.finished = new Promise<void>(resolve => { this.finish = resolve; });
    this.unwound = new Promise<void>(resolve => { this.unwind = resolve; });
  }

  private now(): number { return (this.ports.now ?? performance.now.bind(performance))(); }
  get stopped(): boolean { return this.abort.signal.aborted; }
  /** What a runner start is lent: whether Stop came, and the step to record. */
  get progress(): LaunchProgress { return { stopped: () => this.stopped, enter: name => this.enter(name) }; }
  /** Whether the launch reserved the runner (passed its busy check), so that Stop and Jobs Cancel have to stop it. */
  startedRunner = false;
  get currentStep(): string { return this.step?.name ?? 'door'; }

  throwIfStopped(): void { if (this.stopped) throw new LaunchStopped(); }

  /** Moves to the next step; the time spent in the one before is kept for the failure line. */
  enter(name: string): void {
    this.throwIfStopped();
    this.leave();
    this.step = { name, since: this.now() };
  }
  private leave(): void {
    if (this.step) this.times.push({ step: this.step.name, ms: Math.round(this.now() - this.step.since) });
  }

  /** For reads only: waits for them, or for Stop if it comes first. Work that changes anything is awaited to its end and checks `throwIfStopped` itself. */
  async guard<T>(pending: T | Promise<T>): Promise<T> {
    const work = Promise.resolve(pending);
    work.catch(() => {});
    this.throwIfStopped();
    let release = () => {};
    const stopped = new Promise<never>((_, reject) => { release = this.onStop(() => reject(new LaunchStopped())); });
    try { const result = await Promise.race([work, stopped]); this.throwIfStopped(); return result; }
    finally { release(); }
  }

  /**
   * For work that changes shared state (a plugin service update): waits for it to end, as Stop cannot take it back. A launch
   * stopped meanwhile is answered as stopped, whether the work ended well or failed late.
   */
  async join<T>(work: T | Promise<T>, settled?: () => Promise<unknown>): Promise<T> {
    let result: T | undefined, failure: unknown, failed = false;
    try { result = await work; } catch (error) { failed = true; failure = error; }
    // The work's own deadline can pass while the scan it waited for goes on: a stopped launch ends only when that scan did.
    try { this.throwIfStopped(); } catch (stopped) { await settled?.().catch(() => {}); throw stopped; }
    if (failed) throw failure;
    return result as T;
  }

  /** Starts a web build and waits for it. Stop cancels a build this launch started; a build already running on its own is only left, never cancelled. */
  async build(start: () => Job): Promise<Job> {
    const before = new Set(this.ports.jobs.activeIds()), job = start(), owned = !before.has(job.id);
    const off = owned ? this.onStop(() => { try { this.ports.jobs.cancel(job.id); } catch { /* it ended meanwhile */ } }) : () => {};
    try {
      const done = await this.guardedWait(job, owned);
      if (done.state === 'failed') this.evidence = done.lines.slice(-12);
      return done;
    } finally { off(); }
  }
  private async guardedWait(job: Job, owned: boolean): Promise<Job> {
    const done = this.ports.jobs.wait(job);
    // A borrowed build keeps running after Stop; the launch does not wait for it.
    return owned ? done : this.guard(done);
  }

  /** Wraps the work of a queued job so the failure summary has its original error, not only the job's message. */
  captured<T>(work: () => Promise<T>): () => Promise<T> {
    return async () => {
      // The job's own body begins here, after its queue wait and its prerequisites: what follows is the launch's own work.
      if (this.step?.name === 'queue' && !this.stopped) { this.leave(); this.step = { name: 'body', since: this.now() }; }
      try { return await work(); } catch (error) { this.failure = error; throw error; }
    };
  }

  /** What Stop also has to end (a queued job, a build): called once at Stop, or at once if Stop already came. */
  onStop(hook: () => void): () => void {
    if (this.stopped) { hook(); return () => {}; }
    this.stopHooks.add(hook);
    return () => { this.stopHooks.delete(hook); };
  }

  stop(): void {
    if (this.stopped) return;
    this.abort.abort();
    for (const hook of [...this.stopHooks]) { try { hook(); } catch { /* it ended meanwhile */ } }
  }

  /** From here other panel work reads the app as being prepared. Taken once; released with the lock. */
  holdPreparing(): void {
    if (!this.unhold && !this.done) this.unhold = this.ports.hold(this.platform);
  }

  /** The launch goes on in a queued job: the lock is kept until the job ends, whatever way it ends. */
  handOver(job: Job): Job {
    this.handedOver = true; this.jobId = job.id;
    const cancel = this.onStop(() => { try { this.ports.jobs.cancel(job.id); } catch { /* it ended meanwhile */ } });
    void this.ports.jobs.wait(job).then(done => {
      cancel();
      if (done.state === 'failed') {
        // The time before the job began running was the queue; what followed until its body began (or, if it never did, until it
        // failed) was its prerequisites. The body's first step closed the whole span as one entry, which is split here.
        const waited = done.queuedMs !== null && done.startedMs !== null ? Math.max(0, done.startedMs - done.queuedMs) : 0;
        const closed = this.times.findIndex(t => t.step === 'queue');
        if (closed >= 0) {
          const span = this.times[closed]!.ms, queue = Math.min(Math.round(waited), span);
          this.times.splice(closed, 1, { step: 'queue', ms: queue }, { step: 'prerequisites', ms: span - queue });
        } else if (!this.failure && this.step?.name === 'queue') {
          const queue = Math.min(waited, this.now() - this.step.since);
          if (queue) { this.times.push({ step: 'queue', ms: Math.round(queue) }); this.step.since += queue; }
          this.step.name = 'prerequisites';
        }
        this.evidence = done.lines.slice(-12);
        this.fail(this.failure ?? new Error(done.error ?? 'The job failed'));
      }
      this.release();
    });
    return job;
  }

  /** The owner of the launch calls this last, however it ended: a launch handed to a job is released by the job. */
  settle(): void { if (!this.handedOver) this.release(); }

  /** One line per failed launch: app, platform, step, time in each step and the failing step's evidence. */
  fail(error: unknown): void {
    if (this.failedLogged || this.stopped || error instanceof LaunchStopped) return;
    this.failedLogged = true;
    this.leave();
    const steps = this.times.map(t => `${t.step} ${t.ms} ms`).join(', ');
    this.ports.log(failureLine(`[panel] ${this.platform} launch of ${label(this.app)} failed at ${this.currentStep} (${steps || 'no step finished'}): `, error, this.evidence));
    this.step = null;
  }

  /** The shutdown that follows a Stop: the lock stays until it has ended, so a replacement cannot enter while it still cleans up. */
  after(work: Promise<unknown>): void {
    this.tails.add(work);
  }

  /** The only place the lock is given up. */
  private release(): void {
    if (this.done) return;
    this.done = true;
    this.unwind();
    void (async () => {
      while (this.tails.size) { const tails = [...this.tails]; await Promise.allSettled(tails); for (const tail of tails) this.tails.delete(tail); }
      this.unhold?.(); this.unhold = null;
      this.free();
      this.finish();
    })();
  }
}

function oneLine(text: string): string { return String(text ?? "").replace(/\s+/g, ' ').trim(); }

/** The longest a failure line gets; the decoded app label and the step list are clipped first, so the cause and the last evidence always fit. */
const LINE_LIMIT = 2000;
const label = (app: string) => clip(oneLine(app), 120);
const clip = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1)}…` : text;

function failureLine(prefix: string, error: unknown, output: string[]): string {
  const head = prefix.length > 700 ? `${prefix.slice(0, 350)}…${prefix.slice(prefix.length - 340)}` : prefix;
  return head + evidenceOf(error, output, LINE_LIMIT - head.length);
}

function evidenceOf(error: unknown, output: string[], limit: number): string {
  const message = (error as Error)?.message ?? String(error), details = (error as HttpError)?.details;
  const reason = typeof details === 'object' && details && typeof (details as { reason?: unknown }).reason === 'string' ? `${(details as { reason: string }).reason}: ` : '';
  const lines = typeof details === 'string' ? details : typeof details === 'object' && details && typeof (details as { log?: unknown }).log === 'string' ? (details as { log: string }).log : '';
  const kept = lines ? lines.split(/\r?\n/).filter(Boolean).slice(-12) : output;
  // The cause comes first and the end of the evidence (its last lines) is kept: a long output is cut at its start.
  const head = `${reason}${message}`.replace(/\s+/g, ' ').slice(0, Math.min(400, limit)), tail = kept.join(' | ').replace(/\s+/g, ' ');
  const room = limit - head.length - 3;
  return tail && room > 1 ? `${head} | ${tail.length > room ? `…${tail.slice(tail.length - room + 1)}` : tail}` : head;
}
