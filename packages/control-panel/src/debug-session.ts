import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolvedHostFreshness, rebuildHost } from './host-build.ts';
import type { HostRunner } from './host-runner.ts';
import type { Job, JobContext, JobRunner } from './jobs.ts';
import { HttpError, readJson, sendJson } from './http.ts';

export const DEBUG_SESSION_ID = 'debug:background';
export interface DebugSessionStatus { owned: boolean; blocked: boolean; state: unknown }
export interface DebugSessionDeps {
  runner: HostRunner;
  jobs: JobRunner;
  acquire(): () => void;
  publish(status: DebugSessionStatus): void;
  prepareHost?(ctx: JobContext): Promise<{ exe: string }>;
  platform?: NodeJS.Platform;
}

/** Owns only the dedicated empty diagnostic run, never an app selected by the user. */
export class DebugSession {
  private pending: { cancelled: boolean; job: Job | null } | null = null;
  private closed = false;
  private readonly core: string;
  private readonly workspace: string;
  private readonly origin: string;
  private readonly deps: DebugSessionDeps;
  private readonly changed = () => this.deps.publish(this.status());
  constructor(core: string, workspace: string, origin: string, deps: DebugSessionDeps) {
    this.core = core; this.workspace = workspace; this.origin = origin; this.deps = deps;
    deps.runner.on('state', this.changed);
  }
  status(): DebugSessionStatus {
    const actual = this.deps.runner.state();
    const owned = !!this.pending || actual.projectId === DEBUG_SESSION_ID;
    const state = this.pending ? { ...actual, projectId: DEBUG_SESSION_ID, projectName: 'Debug background', phase: this.pending.cancelled ? 'stopping' : 'starting' } : actual;
    const supported = (this.deps.platform ?? process.platform) === 'win32';
    return { owned, blocked: !supported || !owned && this.deps.runner.busy, state };
  }
  start(): Job {
    if (this.closed) throw new HttpError(409, 'Debug is closing');
    if ((this.deps.platform ?? process.platform) !== 'win32') throw new HttpError(409, 'Background diagnostics require the Windows host');
    if (this.pending || this.deps.runner.busy) throw new HttpError(409, 'Stop the existing session or app before starting Debug');
    const acquired = this.deps.acquire(), pending = { cancelled: false, job: null as Job | null };
    let released = false;
    const finish = () => {
      if (this.pending === pending) this.pending = null;
      if (!released) { released = true; acquired(); }
      this.changed();
    };
    this.pending = pending; this.changed();
    try {
      const job = this.deps.jobs.start('run', DEBUG_SESSION_ID, 'Start Debug background', async ctx => {
        try {
          if (pending.cancelled || this.closed) throw new Error('Debug Start cancelled');
          const prepare = this.deps.prepareHost ?? (async (context: JobContext) => {
            const current = await resolvedHostFreshness(this.core, this.workspace, true);
            if (current.exists && !current.outdated && !current.hostProblem) return current;
            context.line('Preparing the input-free background host only; no app or plugin services are built.');
            return rebuildHost(this.core, this.workspace, context, { coreOnly: true });
          });
          const host = await prepare(ctx);
          if (pending.cancelled || this.closed) throw new Error('Debug Start cancelled');
          const app = path.join(this.core, 'packages/control-panel/ui/features/debug/debug-background');
          await this.deps.runner.start({ projectId: DEBUG_SESSION_ID, projectName: 'Debug background', mode: 'built', hostExe: host.exe,
            projectDir: app, entryDir: app, builtUrl: new URL('/features/debug/debug-background/index.html', this.origin).href, flat: true,
            hostArgs: ['--background=on', '--view=2d', '--input=none', '--display=desktop', '--platform=none', '--window=256x256', '--eye-res=256x256',
              '--plugin.desktop.fullscreen=false', `--config=${path.join(app, 'config.json')}`] });
          if (pending.cancelled || this.closed) await this.deps.runner.stop();
          return this.deps.runner.state();
        } finally { finish(); }
      });
      pending.job = job;
      // Admission can fail before the work body runs; ownership must still drain exactly once.
      void this.deps.jobs.wait(job).then(finish);
      return job;
    } catch (error) { finish(); throw error; }
  }
  async stop() {
    if (!this.pending && this.deps.runner.busy && this.deps.runner.projectId !== DEBUG_SESSION_ID)
      throw new HttpError(409, 'Debug cannot stop an ordinary app');
    const pending = this.pending;
    if (pending) { pending.cancelled = true; this.changed(); }
    if (this.deps.runner.projectId === DEBUG_SESSION_ID) await this.deps.runner.stop();
    if (pending?.job) await this.deps.jobs.wait(pending.job);
    return this.status();
  }
  async handle(req: IncomingMessage, res: ServerResponse) {
    const pathname = new URL(req.url ?? '/', this.origin).pathname;
    if (req.method === 'GET' && pathname === '/api/debug/session') return sendJson(res, 200, this.status());
    if (req.method !== 'POST') throw new HttpError(405, 'Debug session operation not allowed');
    const body = await readJson<unknown>(req);
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length) throw new HttpError(400, 'Debug session takes no app or provider configuration');
    if (pathname === '/api/debug/session/start') return sendJson(res, 202, { ...this.start(), lines: undefined });
    if (pathname === '/api/debug/session/stop') return sendJson(res, 200, await this.stop());
    throw new HttpError(404, 'Unknown Debug session operation');
  }
  async close() {
    this.closed = true;
    try { if (this.pending || this.deps.runner.projectId === DEBUG_SESSION_ID) await this.stop(); }
    finally { this.deps.runner.off('state', this.changed); }
  }
}
