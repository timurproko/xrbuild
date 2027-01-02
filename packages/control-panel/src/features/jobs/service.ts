import { HttpError } from '../../http.ts';
import { JobFailure, JobRefused, throwIfJobCancelled, type Job, type JobContext, type JobRunner } from '../../jobs.ts';
import type { PreparationRequest } from '../../preparations.ts';
import { rebuildSummaryLine, type StepDuration } from '../../step-timing.ts';
import { ActivityRegistry } from '../../platform/jobs/activity.ts';
import { log } from '../../env.ts';

export interface CaptureOwner { label: string; }

export class CaptureRegistry {
  private current: CaptureOwner | null = null;

  get owner(): CaptureOwner | null { return this.current; }

  acquire(label: string, busy: () => boolean): () => void {
    if (this.current) throw new HttpError(409, `${this.current.label} owns capture. Stop it first.`);
    if (busy()) throw new HttpError(409, 'Another app or panel operation owns acquisition. Stop it first.');
    const owner = { label };
    this.current = owner;
    let released = false;
    return () => { if (!released && this.current === owner) this.current = null; released = true; };
  }
}

export async function cancellableLaunch<T>(ctx: JobContext, launch: () => Promise<T>, stop: () => void): Promise<T> {
  ctx.signal?.addEventListener('abort', stop, { once: true });
  try {
    const result = await launch();
    throwIfJobCancelled(ctx);
    return result;
  } finally { ctx.signal?.removeEventListener('abort', stop); }
}

export async function withSettingsWrite<T>(
  activities: ActivityRegistry,
  track: () => () => void,
  write: () => Promise<T>,
): Promise<T> {
  const release = activities.hold('settingsWrites'), untrack = track();
  try { return await write(); }
  finally { release(); untrack(); }
}

export function restartFileWriteRefusal(restartPending: boolean, restartPreparing: boolean): void {
  if (restartPending) throw new HttpError(409, 'The panel is restarting');
  if (restartPreparing) throw new HttpError(409, 'Wait for the panel restart before changing runtime files');
}

export async function withRestartFileWrite<T>(
  work: (check: () => void) => Promise<T>,
  track: (controller: AbortController, done: Promise<void>) => () => void,
): Promise<T> {
  const controller = new AbortController();
  const check = () => controller.signal.throwIfAborted();
  const done = Promise.resolve().then(() => { check(); return work(check); });
  const release = track(controller, done.then(() => {}, () => {}));
  try { return await done; } finally { release(); }
}

export function captureConflictRefusal(owner: CaptureOwner | null): void {
  if (owner) throw new HttpError(409, `${owner.label} owns capture. Stop it first.`);
}

export function updateAdmissionRefusal(jobs: Pick<JobRunner, 'active'>): void {
  if (jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before running');
}

export interface LaunchAdmissionPort<T> {
  refuseDuringUpdate(): void;
  refuseCaptureConflict(): void;
  waitForPluginChange(): Promise<void>;
  refuseIfLaunchBlocked(): void;
  captureRunSettings(): T | Promise<T>;
}

export async function admitLaunch<T>(settings: T | null | undefined, port: LaunchAdmissionPort<T>): Promise<T> {
  if (settings) return settings;
  port.refuseDuringUpdate();
  port.refuseCaptureConflict();
  await port.waitForPluginChange();
  port.refuseIfLaunchBlocked();
  return await port.captureRunSettings();
}

export const RUNTIME_FILE_JOBS: ReadonlySet<string> = new Set(['update', 'host-rebuild', 'cache-cleanup', 'desktop-setup', 'mesh-setup', 'voice-model-download', 'tool-setup', 'headset-runtime', 'packager-setup', 'publisher-setup']);

export interface JobAdmissionPort<D = unknown> {
  activities: Pick<ActivityRegistry, 'busy' | 'count'>;
  jobs: Pick<JobRunner, 'start' | 'wait' | 'running'>;
  state: {
    refuseCaptureConflict(): void;
    refuseRestartFileWrite(): void;
    quitPending(): boolean;
    runnerBusy(): boolean;
    handsBusy(): boolean;
    servicesPending(): boolean;
    servicesRefusal(message: string): Error;
    preparingRebuild(): boolean;
    settingsWritesBusy(): boolean;
  };
  preparation: {
    prepareFor(ctx: JobContext, request: PreparationRequest<D>, only: readonly string[] | undefined, steps?: StepDuration[]): Promise<boolean>;
    takePluginReload(ctx: JobContext): string[] | null;
    withBundledProject<T>(projectId: string, kind: string, work: () => Promise<T>): Promise<T>;
  };
}

export function admitJob<D>(
  port: JobAdmissionPort<D>,
  preparation: PreparationRequest<D> | null,
  only: readonly string[] | undefined,
  args: Parameters<JobRunner['start']>,
): Job {
  const activities = port.activities, state = port.state;
  state.refuseCaptureConflict();
  if (activities.busy(['restartPending'])) throw new HttpError(409, 'The panel is restarting');
  const [kind, projectId] = args;
  if (RUNTIME_FILE_JOBS.has(kind)) state.refuseRestartFileWrite();
  if (kind === 'publication' && state.quitPending()) throw new HttpError(409, 'The panel is quitting');
  if (kind === 'source-export' && (state.runnerBusy() || activities.busy(['preparingNativeRun']) || activities.busy(['preparingPreview']))) throw new HttpError(409, 'Stop the running or starting app before exporting source');
  if (state.handsBusy() && ['host-rebuild', 'update', 'cache-cleanup', 'desktop-setup'].includes(kind)) throw new HttpError(409, 'Hands owns capture. Stop it before changing runtime files.');
  const originalWork = args[3];
  const work: typeof originalWork = async ctx => {
    // Rebuild timing belongs in the job log even when its work fails or is cancelled.
    const steps: StepDuration[] | undefined = kind === 'host-rebuild' ? [] : undefined, start = performance.now();
    try {
      const restartRequired = !!preparation && await port.preparation.prepareFor(ctx, preparation, only, steps);
      throwIfJobCancelled(ctx);
      const result = await originalWork(ctx);
      // A matching service swap is reported in this job result instead of asking the person to restart.
      const reloaded = port.preparation.takePluginReload(ctx);
      const marked = reloaded && !restartRequired && result && typeof result === 'object' ? { ...result, pluginsReloaded: reloaded } : result;
      return restartRequired && marked && typeof marked === 'object' ? { ...marked, restartRequired: true } : marked;
    } catch (error) {
      if (error instanceof HttpError && typeof error.details === 'object' && error.details !== null)
        throw new JobFailure(error.message, error.details, error.message);
      throw error;
    } finally { if (steps) ctx.line(rebuildSummaryLine(performance.now() - start, steps)); }
  };
  args[3] = work;
  // These jobs own explicit preparation; ordinary input staleness must not veto their logs.
  const prepares = ['host-rebuild', 'run', 'preview-run', 'web-build', 'icon-render', 'package'].includes(kind);
  // Desktop setup installs what Rebuild needs, so it remains admitted while plugin discovery is stale.
  if (state.servicesPending() && kind !== 'update' && kind !== 'project-refresh' && kind !== 'desktop-setup' && !prepares) throw state.servicesRefusal('Plugin discovery is awaiting refresh');
  // A package can wait behind a running Rebuild because it reads the host only when its job starts.
  if (state.preparingRebuild() && !(kind === 'package' && port.jobs.running().some(job => job.kind === 'host-rebuild'))) throw new HttpError(409, 'Rebuild is preparing application components; wait for it to finish.');
  if (activities.busy(['changingPlugins'])) throw new HttpError(409, 'Plugin services are changing; retry after the update');
  if (kind === 'update') {
    if (activities.busy(['preparingNativeRun']) || state.runnerBusy()) throw new HttpError(409, 'stop the running or starting host first: its exe must not overlap an update');
    if (activities.busy(['preparingPreview'])) throw new HttpError(409, 'stop the starting browser preview before updating');
    if (activities.busy(['maintainingCache']) || activities.count('pluginConsumers') || activities.busy(['savingHands']) || state.settingsWritesBusy())
      throw new HttpError(409, 'Wait for cache, plugin or settings work to finish before updating');
  }
  try {
    // Resolve and lock an embedded project when queued work starts, not when it is admitted.
    if (projectId?.startsWith('bundled:') && !['cache-cleanup', 'run', 'preview-run', 'voice-model-download'].includes(kind)) {
      args[3] = ctx => port.preparation.withBundledProject(projectId, kind, () => work(ctx));
    }
    const job = port.jobs.start(...args);
    log(`[job ${job.id}] ${job.title}`);
    void port.jobs.wait(job).then(j => log(`[job ${j.id}] ${j.state}${j.error ? `: ${j.error}` : ''}`));
    return job;
  } catch (error) {
    if (error instanceof JobRefused) throw new HttpError(409, error.message);
    throw error;
  }
}

export interface ProjectAdmissionJob {
  kind: string;
  projectId: string | null;
  title: string;
  state: string;
}

export interface ProjectAdmissionPort {
  active(): ProjectAdmissionJob[];
  runnerProjectId(): string | null;
}

export function projectAdmissionRefusal(id: string, port: ProjectAdmissionPort): void {
  if (port.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
  if (port.runnerProjectId() === id) throw new HttpError(409, `${id} is running: stop it first`);
  const busy = port.active().find(job => job.projectId === id && job.kind !== 'voice-model-download');
  if (busy) throw new HttpError(409, `${busy.title} is ${busy.state} for this project`);
}
