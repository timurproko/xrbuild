import { fetchUpdateSources, loadedUpdateRevisions, pendingUpdateWorkspace, runUpdate, updateStatus, type LoadedUpdateRevisions, type UpdateDeps, type UpdateResult, type UpdateStatus } from '../../update.ts';
import type { Job } from '../../jobs.ts';
import { HttpError } from '../../http.ts';
import type { UpdateActivation, UpdateFeaturePorts, UpdateRoutePort } from './contracts.ts';

export class UpdateFeature implements UpdateRoutePort {
  private readonly ports: UpdateFeaturePorts;
  private startup: Promise<LoadedUpdateRevisions> | null = null;
  private lastStatus: UpdateStatus | null = null;
  private statusRead: Promise<UpdateStatus> | null = null;
  private activation: { jobId: number; message: string; notBefore: number } | null = null;
  private activationTimer: NodeJS.Timeout | null = null;
  private queued = false;
  private queuedHeldReview: string | null = null;
  private queuedRetry: NodeJS.Timeout | null = null;
  private heldReviewReads = new Set<Promise<unknown>>();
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

  async start(): Promise<{ status: number; body: unknown }> {
    if (await this.ports.desktopSetupBusy()) throw new HttpError(409, 'Wait for desktop setup to finish before updating');
    if (this.ports.appHoldsHost()) return { status: 202, body: this.queueUpdate() };
    const job = this.startUpdateJob();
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
    this.activation = { jobId, message: changed.length ? `Updated ${changed.join(' and ')}.` : 'Update installed.', notBefore: Date.now() + 900 };
    this.ports.emit('update-activation', this.updateActivation());
    if (this.activationTimer) return;
    const check = () => {
      this.activationTimer = null;
      if (this.ports.restartPending() || this.ports.restartPreparing() || !this.activation) return;
      if (Date.now() >= this.activation.notBefore && !this.ports.maintenanceActivity().length) this.ports.beginRestart();
      else this.activationTimer = setTimeout(check, 250).unref();
    };
    this.activationTimer = setTimeout(check, 250).unref();
  }

  startUpdateJob(heldReviewToken?: string): Job {
    return this.ports.startJob('update', null, 'Update', async ctx => {
      // A status read already in flight must drain before this job mutates either clone.
      await this.statusRead?.catch(() => {});
      await Promise.allSettled([...this.heldReviewReads]);
      return runUpdate(this.ports.workspace, ctx, { core: this.ports.repo, ...this.ports.deps(), activation: await this.updateActivationOrigin(), heldReviewToken });
    });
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

  queueUpdate(heldReviewToken?: string): { queued: true } {
    this.ports.refuseCaptureConflict();
    if (this.ports.restartPending()) throw new HttpError(409, 'The panel is restarting');
    if (this.ports.handsBusy()) throw new HttpError(409, 'Hands owns capture. Stop it before changing runtime files.');
    if (this.queued) {
      if (heldReviewToken && heldReviewToken !== this.queuedHeldReview) throw new HttpError(409, 'A different Update is already queued');
      return { queued: true };
    }
    this.queuedHeldReview = heldReviewToken ?? null;
    this.setUpdateQueued(true);
    this.ports.fetchSources();
    return { queued: true };
  }

  startQueuedUpdate(): void {
    if (!this.queued || this.ports.appHoldsHost() || this.ports.restartPending() || this.ports.quitPending() || this.ports.isDisposing()) return;
    try { this.startUpdateJob(this.queuedHeldReview ?? undefined); this.setUpdateQueued(false); this.queuedHeldReview = null; }
    catch (error) {
      this.ports.log(`[update] queued Update waits: ${(error as Error).message}`);
      this.queuedRetry ??= setTimeout(() => { this.queuedRetry = null; this.startQueuedUpdate(); }, this.ports.queuedRetryMs()).unref();
    }
  }

  disposeActivation(): void {
    if (this.activationTimer) clearTimeout(this.activationTimer);
    this.activationTimer = null;
    this.activation = null;
  }

  async waitForReads(): Promise<void> {
    await Promise.all([this.statusRead?.catch(() => {}), ...[...this.heldReviewReads].map(read => read.catch(() => {}))]);
  }
}
