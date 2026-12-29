import type { ServerResponse } from 'node:http';
import { HttpError, sendJson } from '../../http.ts';
import { throwIfJobCancelled, type JobContext, type JobRunner } from '../../jobs.ts';

export type ActivityKind =
  | 'savingHands'
  | 'preparingNativeRun'
  | 'preparingPreview'
  | 'changingPlugins'
  | 'maintainingCache'
  | 'restartPending'
  | 'pluginConsumers'
  | 'settingsWrites';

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
