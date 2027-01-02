import { fastForward, fetchUpdateSources, loadedUpdateRevisions, pendingUpdateWorkspace, runGit, runUpdate, updateStatus, WORKSPACE_MARKER, type LoadedUpdateRevisions, type UpdateDeps, type UpdateResult, type UpdateStatus } from '../../update.ts';
import type { Job, JobContext } from '../../jobs.ts';
import { readBackupDiff, readHeldDiff, readHeldReview, type HeldDiffLine, type HeldReview } from '../../update-held-review.ts';
import { HttpError } from '../../http.ts';
import { readIncoming, type IncomingRead, type PullNumbers } from '../../update-incoming.ts';
import type { RemoteUpdateStatus } from '../../remote-updates.ts';
import type { UpdateActivation, UpdateFeaturePorts, UpdateRoutePort } from './contracts.ts';

/** The commit of each checkout the person reviewed; only well-formed object names reach Git. */
export type ReviewedCommits = { core?: string; workspace?: string };
const OBJECT_NAME = /^[0-9a-f]{40,64}$/;

export function reviewedCommits(value: unknown): ReviewedCommits | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'object') throw new HttpError(400, 'reviewed must name a commit per checkout');
  const entries = value as Record<string, unknown>, out: ReviewedCommits = {};
  for (const role of ['core', 'workspace'] as const) {
    const sha = entries[role];
    if (sha === undefined) continue;
    if (typeof sha !== 'string' || !OBJECT_NAME.test(sha)) throw new HttpError(400, `reviewed ${role} commit is not a Git object name`);
    out[role] = sha;
  }
  return out;
}

/**
 * Whether `read` lists every checkout `offer` says is behind: read up to the commit the offer names, or after the offer
 * found it, and after the last Update that moved a checkout the read compared against ended.
 */
export function listCovers(read: IncomingRead | null, offer: RemoteUpdateStatus, updateMovedMs = 0): read is IncomingRead {
  if (!read || read.checkedMs <= updateMovedMs) return false;
  return (['core', 'workspace'] as const).every(role => {
    const found = offer[role];
    return !found?.available || read.repositories.some(repo => repo.roles.includes(role) && repo.state === 'ok'
      && (repo.tip === found.tip || read.checkedMs >= found.checkedMs));
  });
}

export class UpdateFeature implements UpdateRoutePort {
  private readonly ports: UpdateFeaturePorts;
  private startup: Promise<LoadedUpdateRevisions> | null = null;
  private lastStatus: UpdateStatus | null = null;
  private statusRead: Promise<UpdateStatus> | null = null;
  private activation: { jobId: number; message: string; notBefore: number } | null = null;
  private activationTimer: NodeJS.Timeout | null = null;
  private readonly heldPages = new Set<string>();
  private queued = false;
  private queuedHeldReview: string | null = null;
  private queuedRetry: NodeJS.Timeout | null = null;
  private heldReviewReads = new Set<Promise<unknown>>();
  private readonly queuedFetches = new Set<{ work: Promise<void>; stop: AbortController }>();
  private lastIncoming: IncomingRead | null = null;
  /** The newest read that covered an offer: a later read that failed does not take the list an offer opens. */
  private listed: IncomingRead | null = null;
  private updateMovedMs = 0;
  private replans = 0;
  private incomingRead: { work: Promise<IncomingRead>; stop: AbortController; waiting: number } | null = null;
  private readonly pullNumbers: PullNumbers = new Map();
  private queuedReviewed: ReviewedCommits | undefined;
  finishingPlugins = false;

  constructor(ports: UpdateFeaturePorts) { this.ports = ports; }

  get updateQueued(): boolean { return this.queued; }
  get pendingActivation(): { jobId: number; message: string; notBefore: number } | null { return this.activation; }

  available(): unknown { return this.ports.remoteStatus(); }

  async status(): Promise<Partial<UpdateStatus> & { updating: boolean; queued: boolean }> {
    const updating = this.ports.jobs.active().some(job => job.kind === 'update');
    if (!updating) {
      const scan = this.statusRead ??= updateStatus(this.ports.repo, this.ports.workspace, this.ports.deps().git);
      try { this.lastStatus = await scan; }
      finally { if (this.statusRead === scan) this.statusRead = null; }
    }
    return { ...this.lastStatus, updating: this.ports.jobs.active().some(job => job.kind === 'update'), queued: this.queued };
  }

  /**
   * The list the offered Update opens at once, marked `ready`; with no offer or no read covering it, the last read (null
   * before the first one), which the dialog only falls back to while it checks again.
   */
  incoming(): (IncomingRead & { ready?: true }) | null {
    const offer = this.ports.remoteStatus();
    const ready = offer.available ? [this.lastIncoming, this.listed].find(read => listCovers(read, offer, this.updateMovedMs)) : undefined;
    return ready ? { ...ready, ready: true } : this.lastIncoming;
  }

  /**
   * Reads the list a found offer opens, unless a read already covers it; true once one does. The offer stays unpublished
   * until then. It joins a dialog's read in progress; a job's start aborts `signal`, which stops a read no dialog waits for.
   */
  async prepareOffer(offer: RemoteUpdateStatus, signal: AbortSignal): Promise<boolean> {
    const covering = [this.lastIncoming, this.listed].find(read => listCovers(read, offer, this.updateMovedMs));
    if (covering) { this.listed = covering; return true; }
    if (signal.aborted) return false;
    try {
      const read = await this.readUntil(signal);
      if (read && listCovers(read, offer, this.updateMovedMs)) { this.listed = read; return true; }
    } catch { /* Offline, or refused while an Update runs: the offer waits for a later read. */ }
    return false;
  }

  /**
   * Joins the shared read as one more reader until `signal` aborts (null then). A read no dialog waits for stops, and its Git
   * processes end before this resolves, so the job that aborted `signal` never overlaps them; a dialog's read goes on.
   */
  private readUntil(signal: AbortSignal): Promise<IncomingRead | null> {
    let leave = () => {};
    const work = this.readIncoming(stop => { leave = stop; });
    // readIncoming joins synchronously: this is the read just joined, unless it refused.
    const joined = this.incomingRead;
    const left = new Promise<null>(resolve => signal.addEventListener('abort', () => {
      leave();
      if (joined?.stop.signal.aborted) void work.then(() => resolve(null), () => resolve(null));
      else resolve(null);
    }, { once: true }));
    return Promise.race([work, left]);
  }

  /**
   * Reads again from origin, never while an Update job runs. Readers share one read; it stops when the last of them leaves,
   * so closing the dialog ends the Git processes.
   */
  async readIncoming(leave: (stop: () => void) => void): Promise<IncomingRead> {
    if (this.ports.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'An Update is running');
    if (this.ports.restartPending()) throw new HttpError(409, 'The panel is restarting');
    let read = this.incomingRead;
    // A read its last reader stopped stays here until its Git processes end, and it can only answer "cancelled": a reader
    // arriving meanwhile (the dialog closed while checking and opened again) starts a read of its own.
    if (!read || read.stop.signal.aborted) {
      const stop = new AbortController();
      const work = readIncoming(this.ports.repo, this.ports.workspace, { git: this.ports.deps().git ?? runGit, signal: stop.signal, numbers: this.pullNumbers })
        .then(result => this.lastIncoming = result);
      read = this.incomingRead = { work, stop, waiting: 0 };
      void work.catch(() => {}).finally(() => { if (this.incomingRead?.work === work) this.incomingRead = null; });
    }
    const mine = read;
    mine.waiting++;
    leave(() => { if (--mine.waiting === 0) mine.stop.abort(); });
    return mine.work;
  }

  async start(reviewed?: ReviewedCommits): Promise<{ status: number; body: unknown }> {
    if (await this.ports.desktopSetupBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before updating');
    if (this.ports.appHoldsHost()) return { status: 202, body: this.queueUpdate(undefined, reviewed) };
    const job = this.startUpdateJob(undefined, reviewed);
    return { status: 202, body: { ...job, lines: undefined } };
  }

  rememberUpdateStartup(): Promise<LoadedUpdateRevisions> {
    return this.startup ??= loadedUpdateRevisions(this.ports.repo, this.ports.workspace, this.ports.deps().git);
  }

  private async updateActivationOrigin() {
    const origin = this.ports.panelOrigin();
    return origin ? { ...origin, loaded: await this.rememberUpdateStartup() } : undefined;
  }

  async resumeActivatedWorkspace(): Promise<void> {
    const replacement = await this.updateActivationOrigin();
    if (!replacement) return;
    const work = await pendingUpdateWorkspace(this.ports.repo, this.ports.workspace, replacement, this.ports.deps());
    if (!work) return;
    const job = this.ports.startJob('update', null, 'Finish workspace plugins after Update', work);
    this.finishingPlugins = true;
    void this.ports.jobs.wait(job).then(async result => {
      if (result.state !== 'done' || this.ports.isDisposing()) return;
      // A scan begun during Update saw the old generation, so rescan after its outputs commit.
      await this.ports.waitForServices();
      await this.ports.checkServices();
    }).finally(() => { this.finishingPlugins = false; });
  }

  updateActivation(): UpdateActivation | null {
    const pending = this.activation;
    if (!pending) return null;
    return { instanceId: this.ports.instanceId(), jobId: pending.jobId, message: pending.message, ...this.ports.activationState() };
  }

  queueUpdateActivation(jobId: number, result: UpdateResult): void {
    if (this.ports.restartPending()) return;
    const changed = result.repositories.flatMap(repo => repo.updateFrom && repo.to && repo.updateFrom !== repo.to
      ? [`${repo.role === 'core' ? 'core' : 'workspace'} ${repo.updateFrom.slice(0, 7)} → ${repo.to.slice(0, 7)}`] : []);
    this.heldPages.clear();
    this.activation = { jobId, message: changed.length ? `Updated ${changed.join(' and ')}.` : 'Update installed.', notBefore: Date.now() + 900 };
    this.ports.emit('update-activation', this.updateActivation());
    if (this.activationTimer) return;
    this.activationTimer = setTimeout(() => this.checkActivation(), 250).unref();
  }

  /** The restart goes once the grace passed, or once every connected page confirmed it holds its reads; never during maintenance work. */
  private checkActivation(): void {
    if (this.activationTimer) clearTimeout(this.activationTimer);
    this.activationTimer = null;
    if (this.ports.restartPending() || this.ports.restartPreparing() || !this.activation) return;
    if ((Date.now() >= this.activation.notBefore || this.allPagesHold()) && !this.ports.maintenanceActivity().length) this.ports.beginRestart();
    else this.activationTimer = setTimeout(() => this.checkActivation(), 250).unref();
  }

  private allPagesHold(): boolean {
    const pages = this.ports.connectedPages?.() ?? [];
    return pages.length > 0 && pages.every(page => this.heldPages.has(page));
  }

  /** A connected page says it heard this Update's announcement and holds its reads. */
  acknowledgeHold(page: string, jobId: number): void {
    if (!this.activation || this.activation.jobId !== jobId || !this.ports.connectedPages?.().includes(page)) return;
    this.heldPages.add(page);
    if (this.allPagesHold()) this.checkActivation();
  }

  startUpdateJob(heldReviewToken?: string, reviewed?: ReviewedCommits): Job {
    return this.ports.startJob('update', null, 'Update', async ctx => {
      // A status read already in flight must drain before this job mutates either clone.
      await this.statusRead?.catch(() => {});
      await Promise.allSettled([...this.heldReviewReads]);
      // A list read still running (the quiet refresh of the dialog whose Update was pressed) fetches the same ref: it ends
      // before this job fetches. A new one is refused while the job runs.
      const listing = this.incomingRead;
      listing?.stop.abort();
      await listing?.work.catch(() => {});
      // The fetch queued with this Update writes the same remote-tracking refs as the job's own fetch: it ends first.
      await Promise.all([...this.queuedFetches].map(fetch => fetch.work));
      return runUpdate(this.ports.workspace, ctx, { core: this.ports.repo, ...this.ports.deps(), activation: await this.updateActivationOrigin(), heldReviewToken, reviewed });
    });
  }

  /**
   * An Update job ended. One that moved either checkout leaves the list read before it out of date, so no read covers an
   * offer until the list is read anew; one that moved nothing leaves that list as true as it was. True when one moved.
   */
  updateEnded(result: UpdateResult | undefined): boolean {
    // A failed checkout's `to` is its head read again after the failure, so a move before the failure still counts.
    const moved = !!result?.repositories.some(repo => repo.from !== repo.to);
    if (moved) { this.updateMovedMs = Date.now(); this.listed = null; }
    return moved;
  }

  /** A held review's replan is running: passive discovery waits, as its list read fetches the ref the replan fetches. */
  get replanning(): boolean { return this.replans > 0; }

  /**
   * Runs a held review's replan, which fetches the workspace's tracking ref as the list read does, and Git refuses a second
   * fetch of one ref while the first runs. `pause` stops passive discovery, and the list read no dialog waits for with it; a
   * dialog's read is waited for. Discovery then waits, through its busy check, until the replan is done. The other held
   * review reads only read local refs, and an Update click makes one of them, so they leave discovery alone.
   */
  async replan<T>(pause: () => Promise<void> | undefined, work: () => Promise<T>): Promise<T> {
    this.replans++;
    try {
      await pause();
      await this.incomingRead?.work.catch(() => {});
      return await work();
    } finally { this.replans--; }
  }

  /** A held review's read: refused while an Update runs, and tracked so shutdown waits for it. */
  private async readReview<T>(read: () => Promise<T>): Promise<T> {
    if (this.ports.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'Wait for Update to finish before reviewing conflicts');
    const reading = read();
    this.trackHeldRead(reading);
    return reading;
  }

  private get git() { return this.ports.deps().git ?? runGit; }

  async heldReview(): Promise<HeldReview> {
    try { return await this.readReview(() => readHeldReview(this.ports.workspace, this.git)); }
    catch { throw new HttpError(409, 'The held update changed; run Update again'); }
  }

  async replanHeldReview(): Promise<{ review: HeldReview | null; lines: string[] }> {
    const lines: string[] = [];
    const context: JobContext = { line: text => lines.push(text), run: async () => { throw new Error('Review cannot run a build'); } };
    try {
      const review = await this.readReview(() => this.replan(() => this.ports.pauseRemoteChecks(), async () => {
        const git = this.git;
        const result = await fastForward(this.ports.workspace, context, { git, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER, reviewOnly: true });
        return result.held?.length ? readHeldReview(this.ports.workspace, git) : null;
      }));
      return { review, lines };
    } catch { throw new HttpError(409, 'Could not safely replan Update; inspect the workspace and try again'); }
    // A check the replan held back runs now.
    finally { void this.ports.resumeRemoteChecks(); }
  }

  async heldDiff(token: string, file: string): Promise<HeldDiffLine[]> {
    try { return await this.readReview(() => readHeldDiff(this.ports.workspace, this.git, token, file)); }
    catch { throw new HttpError(409, 'The held update changed; run Update again'); }
  }

  async backupDiff(ref: string, file: string): Promise<HeldDiffLine[]> {
    try { return await this.readReview(() => readBackupDiff(this.ports.workspace, this.git, ref, file)); }
    catch { throw new HttpError(409, 'Could not compare the saved copy'); }
  }

  /** Starts the Update a held review's token names, or queues it while an app holds the host. */
  async startReviewed(token: unknown): Promise<{ status: number; body: unknown }> {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) throw new HttpError(400, 'A reviewed Update is required');
    if (await this.ports.desktopSetupBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before updating');
    if (this.ports.appHoldsHost()) return { status: 202, body: this.queueUpdate(token) };
    return { status: 202, body: { ...this.startUpdateJob(token), lines: undefined } };
  }

  trackHeldRead(reading: Promise<unknown>): void {
    this.heldReviewReads.add(reading);
    void reading.finally(() => this.heldReviewReads.delete(reading)).catch(() => {});
  }

  setUpdateQueued(queued: boolean): void {
    if (this.queued === queued) return;
    this.queued = queued;
    this.ports.emit('update-queued', { queued });
  }

  queueUpdate(heldReviewToken?: string, reviewed?: ReviewedCommits): { queued: true } {
    this.ports.refuseCaptureConflict();
    if (this.ports.restartPending()) throw new HttpError(409, 'The panel is restarting');
    if (this.ports.handsBusy()) throw new HttpError(409, 'Hands owns capture. Stop it before changing runtime files.');
    if (this.queued) {
      if (heldReviewToken && heldReviewToken !== this.queuedHeldReview) throw new HttpError(409, 'A different Update is already queued');
      return { queued: true };
    }
    this.queuedHeldReview = heldReviewToken ?? null;
    this.queuedReviewed = reviewed;
    this.setUpdateQueued(true);
    this.fetchQueuedSources();
    return { queued: true };
  }

  /** The fetch writes into both clones' .git while the app runs, so the panel owns it until its Git exits. */
  private fetchQueuedSources(): void {
    // Disposal may already have collected the fetches it stops: one started now could outlive the panel's close.
    if (this.ports.isDisposing()) return;
    const stop = new AbortController(), fetch = { work: this.ports.fetchSources(stop.signal).catch(() => {}), stop };
    this.queuedFetches.add(fetch);
    void fetch.work.finally(() => this.queuedFetches.delete(fetch));
  }

  /** Stops every queued Update fetch; settles once their Git has exited, so nothing writes the clones after the panel closes. */
  async stopFetches(): Promise<void> {
    const fetches = [...this.queuedFetches];
    for (const fetch of fetches) fetch.stop.abort();
    await Promise.all(fetches.map(fetch => fetch.work));
  }

  startQueuedUpdate(): void {
    if (!this.queued || this.ports.appHoldsHost() || this.ports.restartPending() || this.ports.quitPending() || this.ports.isDisposing()) return;
    try { this.startUpdateJob(this.queuedHeldReview ?? undefined, this.queuedReviewed); this.setUpdateQueued(false); this.queuedHeldReview = null; this.queuedReviewed = undefined; }
    catch (error) {
      this.ports.log(`[update] queued Update waits: ${(error as Error).message}`);
      this.queuedRetry ??= setTimeout(() => { this.queuedRetry = null; this.startQueuedUpdate(); }, this.ports.queuedRetryMs()).unref();
    }
  }

  disposeActivation(): void {
    if (this.activationTimer) clearTimeout(this.activationTimer);
    this.activationTimer = null;
    this.activation = null;
    this.heldPages.clear();
  }

  async waitForReads(): Promise<void> {
    await Promise.all([this.statusRead?.catch(() => {}), ...[...this.heldReviewReads].map(read => read.catch(() => {}))]);
  }
}
