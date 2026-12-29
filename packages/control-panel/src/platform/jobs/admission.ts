import type { ServerResponse } from 'node:http';
import { HttpError, sendJson } from '../../http.ts';
import { launchBlocker, type LaunchBlocker, type LaunchState } from '../../launch-blockers.ts';
import { JobFailure, JobRefused, throwIfJobCancelled, type Job, type JobContext, type JobRunner } from '../../jobs.ts';
import type { PreparationRequest } from '../../preparations.ts';
import { rebuildSummaryLine, type StepDuration } from '../../step-timing.ts';

export type ActivityKind =
  | 'savingHands'
  | 'preparingNativeRun'
  | 'preparingPreview'
  | 'changingPlugins'
  | 'maintainingCache'
  | 'restartPending'
  | 'pluginConsumers'
  | 'settingsWrites';

export interface CaptureOwner { label: string; }

export class CaptureRegistry {
  private current: CaptureOwner | null = null;

  get owner(): CaptureOwner | null { return this.current; }

  acquire(label: string, handBusy: () => boolean, otherBusy: () => boolean): () => void {
    if (handBusy()) throw new HttpError(409, this.current ? `${this.current.label} owns capture. Stop it first.` : 'Another app or panel operation owns acquisition. Stop it first.');
    if (this.current) throw new HttpError(409, `${this.current.label} owns capture. Stop it first.`);
    if (otherBusy()) throw new HttpError(409, 'Another app or panel operation owns acquisition. Stop it first.');
    const owner = { label };
    this.current = owner;
    let released = false;
    return () => { if (!released && this.current === owner) this.current = null; released = true; };
  }
}

export class ActivityRegistry {
  private readonly holds = new Map<ActivityKind, Set<symbol>>();

  hold(kind: ActivityKind): () => void {
    const token = Symbol(kind);
    const active = this.holds.get(kind) ?? new Set<symbol>();
    active.add(token);
    this.holds.set(kind, active);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active.delete(token);
      if (!active.size) this.holds.delete(kind);
    };
  }

  busy(kinds: readonly ActivityKind[]): boolean {
    return kinds.some(kind => (this.holds.get(kind)?.size ?? 0) > 0);
  }

  count(kind: ActivityKind): number {
    return this.holds.get(kind)?.size ?? 0;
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

export function restartFileWriteRefusal(restartPending: boolean, restartPreparing: boolean): string | null {
  if (restartPending) return 'The panel is restarting';
  if (restartPreparing) return 'Wait for the panel restart before changing runtime files';
  return null;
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

export function captureConflictRefusal(owner: CaptureOwner | null): string | null {
  return owner ? `${owner.label} owns capture. Stop it first.` : null;
}

export function updateAdmissionRefusal(jobs: Pick<JobRunner, 'active'>): string | null {
  return jobs.active().some(job => job.kind === 'update') ? 'wait for the update to finish before running' : null;
}

export function launchAdmissionBlocker(state: LaunchState, settingsSaving: boolean): LaunchBlocker | null {
  return launchBlocker({ ...state, settingsSaving });
}

export interface LaunchAdmissionPort<T> {
  refuseDuringUpdate(): void;
  refuseCaptureConflict(): void;
  waitForPluginChange(): Promise<void>;
  refuseIfLaunchBlocked(): void;
  captureRunSettings(): T;
}

export async function admitLaunch<T>(settings: T | null | undefined, port: LaunchAdmissionPort<T>): Promise<T> {
  if (settings) return settings;
  port.refuseDuringUpdate();
  port.refuseCaptureConflict();
  await port.waitForPluginChange();
  port.refuseIfLaunchBlocked();
  return port.captureRunSettings();
}

export function handleJobsItemRoute(method: string, api: string[], jobs: JobRunner, res: ServerResponse): boolean {
  if (method === 'POST' && api.length === 3 && api[0] === 'jobs' && api[2] === 'cancel' && /^[1-9]\d*$/.test(api[1]!)) {
    try {
      const job = jobs.cancel(Number(api[1]));
      if (job.background) job.cancelledByPerson = true;
      sendJson(res, 200, job);
    } catch (error) { throw new HttpError(409, (error as Error).message); }
    return true;
  }
  if (method === 'GET' && api.length === 2 && api[0] === 'jobs' && /^[1-9]\d*$/.test(api[1]!)) {
    const job = jobs.get(Number(api[1]));
    if (!job) throw new HttpError(404, 'Job is no longer available');
    sendJson(res, 200, job);
    return true;
  }
  return false;
}

export function handleJobsCollectionRoute(key: string, jobs: JobRunner, res: ServerResponse, revision: number): boolean {
  if (key === 'GET jobs') {
    sendJson(res, 200, { jobs: jobs.list(), latestMaintenance: jobs.latestMaintenance(), revision });
    return true;
  }
  if (key === 'POST jobs/clear') {
    sendJson(res, 200, { removed: jobs.clearFinished(), jobs: jobs.list(), latestMaintenance: jobs.latestMaintenance() });
    return true;
  }
  return false;
}

export const RUNTIME_FILE_JOBS: ReadonlySet<string> = new Set(['update', 'host-rebuild', 'cache-cleanup', 'desktop-setup', 'mesh-setup', 'tool-setup', 'headset-runtime', 'packager-setup', 'publisher-setup']);

export interface JobAdmissionPort<D = unknown> {
  refuseCaptureConflict(): void;
  restartPending(): boolean;
  refuseRestartFileWrite(): void;
  isRuntimeFileJob(kind: string): boolean;
  quitPending(): boolean;
  runnerBusy(): boolean;
  preparingNativeRun(): boolean;
  preparingPreview(): boolean;
  handsBusy(): boolean;
  prepareFor(ctx: JobContext, preparation: PreparationRequest<D>, only: readonly string[] | undefined, steps?: StepDuration[]): Promise<boolean>;
  takePluginReload(ctx: JobContext): string[] | null;
  servicesPending(): boolean;
  servicesRefusal(message: string): Error;
  preparingRebuild(): boolean;
  changingPlugins(): boolean;
  maintainingCache(): boolean;
  pluginConsumers(): number;
  savingHands(): boolean;
  settingsWritesBusy(): boolean;
  jobs: Pick<JobRunner, 'start' | 'wait' | 'running'>;
  log(line: string): void;
  withBundledProject<T>(projectId: string, kind: string, work: () => Promise<T>): Promise<T>;
}

export function admitJob<D>(
  port: JobAdmissionPort<D>,
  preparation: PreparationRequest<D> | null,
  only: readonly string[] | undefined,
  args: Parameters<JobRunner['start']>,
): Job {
  port.refuseCaptureConflict();
  if (port.restartPending()) throw new HttpError(409, 'The panel is restarting');
  const [kind, projectId] = args;
  if (port.isRuntimeFileJob(kind)) port.refuseRestartFileWrite();
  if (kind === 'publication' && port.quitPending()) throw new HttpError(409, 'The panel is quitting');
  if (kind === 'source-export' && (port.runnerBusy() || port.preparingNativeRun() || port.preparingPreview())) throw new HttpError(409, 'Stop the running or starting app before exporting source');
  if (port.handsBusy() && ['host-rebuild', 'update', 'cache-cleanup', 'desktop-setup'].includes(kind)) throw new HttpError(409, 'Hands owns capture. Stop it before changing runtime files.');
  const originalWork = args[3];
  const work: typeof originalWork = async ctx => {
    // Rebuild timing belongs in the job log even when its work fails or is cancelled.
    const steps: StepDuration[] | undefined = kind === 'host-rebuild' ? [] : undefined, start = performance.now();
    try {
      const restartRequired = !!preparation && await port.prepareFor(ctx, preparation, only, steps);
      throwIfJobCancelled(ctx);
      const result = await originalWork(ctx);
      // A matching service swap is reported in this job result instead of asking the person to restart.
      const reloaded = port.takePluginReload(ctx);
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
  if (port.servicesPending() && kind !== 'update' && kind !== 'project-refresh' && kind !== 'desktop-setup' && !prepares) throw port.servicesRefusal('Plugin discovery is awaiting refresh');
  // A package can wait behind a running Rebuild because it reads the host only when its job starts.
  if (port.preparingRebuild() && !(kind === 'package' && port.jobs.running().some(job => job.kind === 'host-rebuild'))) throw new HttpError(409, 'Rebuild is preparing application components; wait for it to finish.');
  if (port.changingPlugins()) throw new HttpError(409, 'Plugin services are changing; retry after the update');
  if (kind === 'update') {
    if (port.preparingNativeRun() || port.runnerBusy()) throw new HttpError(409, 'stop the running or starting host first: its exe must not overlap an update');
    if (port.preparingPreview()) throw new HttpError(409, 'stop the starting browser preview before updating');
    if (port.maintainingCache() || port.pluginConsumers() || port.savingHands() || port.settingsWritesBusy())
      throw new HttpError(409, 'Wait for cache, plugin or settings work to finish before updating');
  }
  try {
    // Resolve and lock an embedded project when queued work starts, not when it is admitted.
    if (projectId?.startsWith('bundled:') && !['cache-cleanup', 'run', 'preview-run'].includes(kind)) {
      args[3] = ctx => port.withBundledProject(projectId, kind, () => work(ctx));
    }
    const job = port.jobs.start(...args);
    port.log(`[job ${job.id}] ${job.title}`);
    void port.jobs.wait(job).then(j => port.log(`[job ${j.id}] ${j.state}${j.error ? `: ${j.error}` : ''}`));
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

export function projectAdmissionRefusal(id: string, port: ProjectAdmissionPort): string | null {
  if (port.active().some(job => job.kind === 'update')) return 'wait for the update to finish before changing projects';
  if (port.runnerProjectId() === id) return `${id} is running: stop it first`;
  const busy = port.active().find(job => job.projectId === id);
  return busy ? `${busy.title} is ${busy.state} for this project` : null;
}
