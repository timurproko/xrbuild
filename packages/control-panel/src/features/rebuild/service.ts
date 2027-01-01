// Rebuild: the host and workspace apps are brought up to date, and the background keeper does it while the panel is idle.
// The panel reaches it through RebuildPort (contracts.ts).
import fs from 'node:fs/promises';
import path from 'node:path';
import { BackgroundKeeper, backgroundRebuildEnabled, readBackgroundRebuildSetting, writeBackgroundRebuildSetting, type KeeperHost, type Piece, type PieceOutcome, type WatchRoot } from '../../background-rebuild.ts';
import { originalXrbuildHome } from '../../cleanup-pending.ts';
import { log } from '../../env.ts';
import { HttpError } from '../../http.ts';
import { throwIfJobCancelled, JobIssue, type Job, type JobContext } from '../../jobs.ts';
import { assertEditableProject } from '../../project-access.ts';
import { completeCoreCopiesInstall, copyDifference, coreCopiesOutOfDate, editedCoreCopies, refreshCoreCopies } from '../../core-copies.ts';
import { headsetStep, type HeadsetRunTiming } from '../../headset-run-timing.ts';
import { resolvedHostFreshness } from '../../host-build.ts';
import { unreadableNow } from '../../build-inputs.ts';
import { discoverProjectCatalog } from '../../extension-catalog.ts';
import { staticSourcesMatchBaseline } from '../../embedded-source-refresh.ts';
import { effectiveProjectOutput } from '../../embedded-project-output.ts';
import { receiptMatchesOutput, verifyBuildReceipt } from '../../publication.ts';
import type { Manifest, Project } from '../../projects.ts';
import { BrowserBuild } from './browser-build.ts';
import type { DesktopSetupBody, RebuildPort, RebuildPreparationRequest, RebuildRoutePort } from './contracts.ts';

/** The preparation entries the keeper rebuilds in the background, and the watched areas whose change retries them. */
const BACKGROUND_AREAS: Record<string, readonly string[]> = {
  'workspace-packages': ['workspace'], services: ['core', 'plugins', 'workspace'], native: ['core', 'plugins'],
};
/** A restart this recent already loaded the code a piece needs: another would only loop. */
const BACKGROUND_RESTART_GAP_MS = 2 * 60_000;

export interface RebuildAppsResult { rebuilt: string[]; current: string[]; failed: { name: string; error: string }[]; deferred: string[] }

interface AppStatus {
  apps: { id: string; name: string; reasons: string[] }[];
  at: number; reading: Promise<void> | null; stale: boolean; fresh: boolean; incomplete: boolean;
}

/** An app's own check and build for a background piece: its id is the piece's project. */
/** A background piece of one workspace app: its job builds that app, not the host. */
function isAppPiece(piece: Piece): piece is Piece & { project: string } { return typeof piece.project === 'string'; }

export class RebuildService implements RebuildRoutePort {
  private readonly port: RebuildPort;
  private keeper: BackgroundKeeper | null = null;
  /** The apps' folders as the last check saw them, so a changed path is credited to its app. */
  private backgroundAppDirs: string[] = [];
  private readonly backgroundNoted = new Set<string>();
  private personRequests = 0;
  /** A background job changed plugin code the running panel has not loaded: the quiet restart is owed until the panel is idle. */
  private restartOwed = false;
  /** Workspace apps that need Rebuild, for the status bar's indicator (read in the background, at most once a minute). */
  readonly appStatus: AppStatus = { apps: [], at: 0, reading: null, stale: false, fresh: false, incomplete: false };

  /** An app's browser build; publishing, packaging and a headset Run use it through this service. */
  readonly browserBuild: BrowserBuild;

  constructor(port: RebuildPort) {
    this.port = port;
    this.browserBuild = new BrowserBuild({
      paths: () => port.paths(), editableManifest: p => port.editableManifest(p), entryOf: (p, m) => port.entryOf(p, m), writableRoot: p => port.writableRoot(p),
      appRunning: id => port.appRunning(id), ensureInstalled: (...args) => port.ensureInstalled(...args), appEnv: () => port.appEnv(),
      prepareProject: p => port.prepareProject(p), waitForJob: job => port.waitForJob(job),
      ensureBrowserBuild: (p, m, ctx) => this.ensureBrowserBuild(p, m, ctx), webBuild: p => this.webBuild(p),
    });
  }

  /** The keeper, while background rebuilds are on; for tests that check its state. */
  get backgroundKeeper(): BackgroundKeeper | null { return this.keeper; }

  private backgroundSettingFile(): string {
    const testRun = process.env.XRB_TEST_RUN && process.env.XRB_TEST_ROOT;
    return path.join(testRun ? path.join(process.env.XRB_TEST_ROOT!, 'xrb-home') : originalXrbuildHome(), 'panel-background-rebuild.json');
  }
  private backgroundMarkerFile(): string { return `${this.backgroundSettingFile()}.restarted`; }

  /** Whether background rebuilds run, and whether the environment (not the saved setting) decides it. */
  backgroundRebuildState(): { enabled: boolean; forced: boolean } {
    const forced = /^(?:0|1|off|on|true|false|yes|no)$/i.test(process.env.XRB_BACKGROUND_REBUILD?.trim() ?? '');
    return { enabled: backgroundRebuildEnabled(readBackgroundRebuildSetting(this.backgroundSettingFile())), forced };
  }

  setBackgroundRebuild(enabled: boolean): { enabled: boolean; forced: boolean } {
    writeBackgroundRebuildSetting(this.backgroundSettingFile(), enabled);
    const state = this.backgroundRebuildState();
    if (state.enabled) this.startBackgroundRebuilds(); else this.stopBackgroundRebuilds();
    return state;
  }

  /** Starts watching and checks once; nothing happens while the setting (or a test run's default) is off. */
  startBackgroundRebuilds(): void {
    if (this.keeper || this.port.disposing() || !this.backgroundRebuildState().enabled) return;
    const keeper = this.keeper = new BackgroundKeeper(this.keeperHost());
    keeper.watch(this.backgroundWatchRoots());
    keeper.schedule();
  }

  /** Tries again the pieces a background job failed on; false while the setting is off. */
  retryBackgroundRebuild(): boolean {
    if (!this.backgroundRebuildState().enabled) return false;
    if (this.keeper) this.keeper.retry(); else this.startBackgroundRebuilds();
    return true;
  }

  /** Closes the keeper when the panel is disposed: its watchers stop, and no check runs again. */
  closeKeeper(): void { this.keeper?.close(); this.keeper = null; }

  stopBackgroundRebuilds(): void {
    this.keeper?.close(); this.keeper = null;
    void this.port.cancelBackgroundJobs();
  }

  /** Asks the keeper for a content check after its quiet time (a job, a run or an Update ended; a setting was saved). */
  scheduleBackgroundCheck(): void { this.keeper?.schedule(); }

  /**
   * A person's request is under way until the returned function runs (once): the panel is not idle meanwhile, since the
   * request's own busy flag may not be set yet. Its end asks for a new check.
   */
  personRequestStarted(): () => void {
    this.personRequests++;
    let ended = false;
    return () => { if (ended) return; ended = true; this.personRequests--; this.scheduleBackgroundCheck(); };
  }

  /** A person's action starts: background work stops first, so no guard of the action ever sees it. */
  async yieldBackground(): Promise<void> {
    if (this.port.activeJobs().some(job => job.background)) await this.port.cancelBackgroundJobs(15_000);
  }

  private backgroundWatchRoots(): WatchRoot[] {
    const { repo, workspace, projects } = this.port.paths();
    const core = () => 'core';
    const apps = (base: string) => (relative: string): string | null => {
      const file = path.join(base, ...relative.split('/'));
      const app = this.backgroundAppDirs.find(dir => file === dir || file.startsWith(dir + path.sep));
      if (app) return this.backgroundAppArea(app);
      return /^(?:package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/.test(relative) ? 'workspace' : relative.startsWith('plugins/') ? 'plugins' : 'apps';
    };
    return [
      { dir: path.join(repo, 'native'), area: core }, { dir: path.join(repo, 'embedded'), area: core }, { dir: path.join(repo, 'packages'), area: core },
      { dir: workspace, area: apps(workspace) }, ...(projects !== workspace ? [{ dir: projects, area: apps(projects) }] : []),
    ];
  }
  private backgroundAppArea(dir: string): string { return `app:${path.relative(this.port.paths().workspace, dir).split(path.sep).join('/')}`; }

  private async backgroundIdle(): Promise<boolean> {
    return !this.backgroundBusy() && !await this.port.desktopBusy();
  }

  /** Every idle condition that reads without waiting, so a job is admitted in the same turn it was last read. */
  private backgroundBusy(): boolean {
    return this.personRequests > 0 || this.port.panelBusy();
  }

  async backgroundStale(): Promise<Piece[]> {
    const pieces: Piece[] = [];
    const restarted = await fs.stat(this.backgroundMarkerFile()).then(stat => Date.now() - stat.mtimeMs < BACKGROUND_RESTART_GAP_MS, () => false);
    for (const item of await this.port.pendingPreparations()) {
      const id = item.id;
      if (!item.preparedBy || !(id in BACKGROUND_AREAS)) continue;
      if (restarted && id !== 'native') continue;
      // Missing build tools are the person's own action to report; the keeper skips the native step without a message.
      if (id === 'native' && !(await this.port.desktopTools().then(tools => !!tools.cmake, () => false))) continue;
      pieces.push({ label: item.label, key: id, areas: BACKGROUND_AREAS[id]! });
    }
    const apps = await this.workspaceApps();
    this.backgroundAppDirs = apps.map(p => p.dir);
    for (const p of apps) {
      if (!p.manifest!.scripts?.build) continue;
      const edited: string[] = [];
      let unchecked = false;
      const reasons = await this.appRebuildReasons(p, { keepEditedCopies: true, edited }).catch(error => {
        // An app that could not be read is neither current nor stale: it keeps its holds and is looked at again, and the other pieces go on.
        unchecked = unreadableNow(error);
        return [];
      });
      if (reasons.length || unchecked) { const area = this.backgroundAppArea(p.dir); pieces.push({ label: p.manifest!.name || p.id, key: area, areas: [area, 'core', 'workspace'], project: p.id, ...(unchecked ? { unchecked } : {}) }); }
      this.noteEditedCopies(p, edited);
    }
    return pieces;
  }

  /** One log line per app and edited copy: an automatic rebuild leaves it as it is. */
  private noteEditedCopies(p: Project, folders: readonly string[]): void {
    for (const folder of folders) {
      const key = `${p.id}\0${folder}`;
      if (this.backgroundNoted.has(key)) continue;
      this.backgroundNoted.add(key);
      this.port.activity.append({ source: 'panel', level: 'info', text: `${p.manifest?.name ?? p.id}: ${folder}/ has changes of its own and was left as it is. Rebuild replaces it and keeps a backup.` });
    }
  }

  private async rebuildInBackground(piece: Piece): Promise<PieceOutcome> {
    let job: Job;
    // The staleness check took seconds: a person may have started something since idle was read.
    if (this.backgroundBusy()) return { state: 'refused' };
    try {
      const background = { background: true };
      if (isAppPiece(piece)) {
        const id = piece.project;
        job = this.port.admitJob({ action: 'browser' }, undefined, 'web-build', id, `Background: build ${piece.label}`, async ctx => {
          const result = await this.rebuildStaleApps(ctx, { only: id, background: true });
          if (result.failed.length) throw new Error(result.failed.map(item => item.error).join('; '));
          return result;
        }, null, null, null, background);
      } else {
        job = this.port.admitJob({ action: 'rebuild', native: true }, [piece.key], 'host-rebuild', null, `Background: ${piece.label}`, async () => ({}), null, null, null, background);
      }
    } catch { return { state: 'refused' }; }
    this.port.activity.append({ source: 'panel', text: `Background rebuild started: ${piece.label}.` });
    const done = await this.port.waitForJob(job);
    if (done.superseded) return { state: 'superseded' };
    if (done.state === 'done' && (done.result as { deferred?: string[] } | null)?.deferred?.length) return { state: 'refused' };
    if (done.state === 'failed') this.port.activity.append({ source: 'panel', level: 'warn', text: `Background rebuild of ${piece.label} failed: ${done.error ?? 'unknown error'}. It is tried again when its inputs change, or by Rebuild.` });
    else if (done.state === 'done') this.port.activity.append({ source: 'panel', text: `Background rebuild finished: ${piece.label}.` });
    if (done.state === 'done' && (done.result as { restartRequired?: boolean } | null)?.restartRequired) { this.restartOwed = true; await this.startOwedRestart(); }
    return { state: done.state === 'done' ? 'done' : done.state === 'failed' ? 'failed' : 'cancelled', ...(done.cancelledByPerson ? { held: true } : {}) };
  }

  private async startOwedRestart(): Promise<void> {
    if (!this.restartOwed || !await this.backgroundIdle()) return;
    this.restartOwed = false;
    await fs.mkdir(path.dirname(this.backgroundMarkerFile()), { recursive: true }).then(() => fs.writeFile(this.backgroundMarkerFile(), String(Date.now()))).catch(() => {});
    this.port.activity.append({ source: 'panel', text: 'Background rebuild: the panel restarts to load the changed code.' });
    this.port.restart();
  }

  private keeperHost(): KeeperHost {
    return {
      enabled: () => this.backgroundRebuildState().enabled,
      // The busy retry reaches an owed restart too: a piece the memo settled would otherwise never come back for it.
      idle: async () => {
        if (!await this.backgroundIdle()) return false;
        if (!this.restartOwed) return true;
        await this.startOwedRestart();
        return false;
      },
      stale: () => this.backgroundStale(),
      rebuild: piece => this.rebuildInBackground(piece),
      log: line => log(line),
    };
  }

  /**
   * A workspace app's copies of the core runtime and component libraries (core-copies.ts): Rebuild brings every copy
   * that differs to this core's version; a copy with the app's own changes is kept as a timestamped backup beside it.
   */
  private async refreshAppCoreCopies(p: Project, ctx: JobContext, options: { keepEdited?: boolean } = {}) {
    const { repo, projects } = this.port.paths();
    if (p.workingRoot || p.origin === 'bundled') return { refreshed: [], dependenciesChanged: false, backups: [] };
    assertEditableProject(repo, projects, p);
    const result = await refreshCoreCopies(repo, this.port.writableRoot(p), p, (line) => ctx.line(line), options);
    if (result.dependenciesChanged) ctx.line('The refreshed copies declare different dependencies; the package lock is updated by this install.');
    return result;
  }

  /** Whether the host and selected plugins are missing or outdated (the check before Run and Rebuild). */
  async nativeRebuildNeeded(): Promise<boolean> {
    const { repo, workspace } = this.port.paths();
    if (!await fs.access(path.join(repo, 'native/host/CMakeLists.txt')).then(() => true, () => false)) return false;
    const fresh = await resolvedHostFreshness(repo, workspace);
    return !fresh.exists || fresh.outdated;
  }

  /** Workspace apps Rebuild looks after: live (not archived), valid, not bundled or embedded working copies. */
  async workspaceApps(): Promise<Project[]> {
    const { repo, workspace, projects } = this.port.paths();
    const catalog = await discoverProjectCatalog(repo, workspace, projects);
    return catalog.projects.map(record => record.project)
      .filter(p => p.origin !== 'bundled' && !p.workingRoot && p.section !== null && p.manifest?.kind === 'app' && !p.errors.length);
  }

  /**
   * Why a workspace app needs Rebuild; empty when it is current: core copies that differ from this core (or an install
   * an interrupted Rebuild left), or browser output without a matching build receipt (never built, settings or output changed).
   */
  async appRebuildReasons(p: Project, options: { keepEditedCopies?: boolean; edited?: string[] } = {}): Promise<string[]> {
    const { repo, workspace } = this.port.paths();
    let reasons = await coreCopiesOutOfDate(repo, p);
    // An automatic rebuild leaves a copy holding the app's own changes alone, so it is no reason for one. An edited copy
    // differs from this core, so classifying only when some copy differs reads the copies once and never when all are current.
    if (options.keepEditedCopies && reasons.length) {
      const edited = await editedCoreCopies(repo, p);
      options.edited?.push(...edited);
      const differences = edited.map(copyDifference);
      reasons = reasons.filter(reason => !differences.includes(reason));
    }
    try { await verifyBuildReceipt(workspace, p.id, p.manifestMtimeMs, this.port.entryOf(p, p.manifest!), undefined, await this.browserBuild.buildInputsOf(p, p.manifest!)); }
    catch (error) {
      // Files that cannot be read now say nothing about the build: the check fails rather than ask for Rebuild.
      if (unreadableNow(error)) throw error;
      const message = (error as Error).message;
      reasons.push(message.startsWith('run Build successfully') ? 'not built yet' : message.startsWith('build inputs changed') ? message.replace(/: run Build again$/, '')
        : message.startsWith('build output changed') ? 'its build output changed' : 'its build is not current');
    }
    return reasons;
  }

  /**
   * The apps step of Rebuild and Rebuild all, after the host steps: every workspace app that needs it gets the app's own
   * Rebuild (core copies, install, browser output), one after another. A current app is skipped with a line; a failing app
   * does not stop the others and is listed in the summary and in the result.
   */
  async rebuildStaleApps(ctx: JobContext, options: { only?: string; background?: boolean } = {}): Promise<RebuildAppsResult> {
    const { repo } = this.port.paths();
    const out: RebuildAppsResult = { rebuilt: [], current: [], failed: [], deferred: [] };
    const apps = (await this.workspaceApps()).filter(p => !options.only || p.id === options.only);
    if (!apps.length) return out;
    ctx.line(`Rebuild: apps (${apps.length} in the workspace)`);
    for (const p of apps) {
      throwIfJobCancelled(ctx);
      const m = p.manifest!, name = m.name || p.id;
      const line = (text: string) => ctx.line(`${name}: ${text}`);
      try {
        // A static app (no build script) has nothing to rebuild, as the app's own Rebuild refuses it.
        if (!m.scripts?.build) { line('no build script; skipped.'); out.current.push(name); continue; }
        let reasons: string[];
        try { reasons = await this.appRebuildReasons(p, { keepEditedCopies: !!options.background }); } catch (error) {
          // Only this read is retried: a file error once the build work began stays a failure and is held like one.
          if (!options.background || !unreadableNow(error)) throw error;
          line('files cannot be read now; checked again shortly.'); out.deferred.push(name); continue;
        }
        if (!reasons.length) { line('current; skipped.'); out.current.push(name); continue; }
        line(`rebuilding (${reasons.join('; ')}).`);
        const appCtx: JobContext = { ...(ctx.signal ? { signal: ctx.signal } : {}), line, run: (cmd, args, opts) => ctx.run(cmd, args, opts) };
        const copies = await this.refreshAppCoreCopies(p, appCtx, { keepEdited: !!options.background });
        await this.browserBuild.rebuildBrowserOutput(p, this.port.editableManifest(p), appCtx, { unfrozen: copies.dependenciesChanged, refresh: copies.refreshed.length > 0 });
        await completeCoreCopiesInstall(repo, this.port.writableRoot(p), p);
        line('rebuilt.');
        out.rebuilt.push(name);
      } catch (error) {
        if (ctx.signal?.aborted || (options.background && error instanceof JobIssue && error.failureCode === 'inputs-changed')) throw error;
        const message = (error as Error).message;
        line(`Rebuild failed: ${message}`);
        out.failed.push({ name, error: message });
      }
    }
    const failed = out.failed.length ? `; failed: ${out.failed.map(item => `${item.name} (${item.error})`).join(', ')}` : '';
    ctx.line(`Apps: ${out.rebuilt.length} rebuilt, ${out.current.length} current, ${out.failed.length} failed${failed}.`);
    return out;
  }

  /**
   * Workspace apps that need Rebuild, for the status bar's indicator: read in the background, at most once a minute.
   * A finished Rebuild, app Rebuild or Update marks the list stale (`stale`); the next status read then waits for a fresh
   * list, so the indicator clears as soon as the job ends instead of a minute later.
   */
  async appsNeedingRebuild(): Promise<string[]> {
    const status = this.appStatus;
    // Filter the cached reasons only for display. Stop restores them immediately; explicit Rebuild still sees them all.
    const names = () => status.apps.filter(app => {
      const covered = this.port.liveCoreFolders(app.id).map(copyDifference);
      return app.reasons.some(reason => !covered.includes(reason));
    }).map(app => app.name);
    // A read already under way began before the job ended: let it finish, then read again. Several callers can wait on it;
    // the first to wake starts the fresh read and the others then wait for that one, never answering with the old list.
    while (status.reading && status.stale) await status.reading.catch(() => {});
    // A fresh read under way (the first, or after a job) answers every caller that comes meanwhile, never the old list.
    if (status.reading && status.fresh) { await status.reading; return names(); }
    if (!status.reading && (status.stale || Date.now() - status.at > 60_000) && !this.port.activeJobs().length) {
      // The retry of a read that missed an app is awaited like one after a job: a poll must not answer with the old reason.
      const wait = status.stale || status.at === 0 || status.incomplete;
      let incomplete = false;
      status.stale = false; status.fresh = wait;
      status.reading = (async () => {
        const apps: typeof status.apps = [];
        for (const p of await this.workspaceApps()) if (p.manifest!.scripts?.build) {
          const reasons = await this.appRebuildReasons(p).catch(error => {
            if (!unreadableNow(error)) return [];
            incomplete = true;
            return status.apps.find(app => app.id === p.id)?.reasons ?? [];
          });
          if (reasons.length) apps.push({ id: p.id, name: p.manifest!.name || p.id, reasons });
        }
        status.apps = apps;
      })().catch(() => {}).finally(() => {
        // A read that missed an app keeps its last reasons and is read again after 5 s, not after the normal minute.
        status.incomplete = incomplete;
        status.at = incomplete ? Date.now() - 60_000 + 5_000 : Date.now(); status.reading = null; status.fresh = false;
      });
      // The first list, one marked stale by a finished job and the retry of an incomplete read are awaited; an ordinary periodic re-read answers with the last list.
      if (wait) await status.reading;
    }
    return names();
  }

  /** Makes an app's browser output current: a matching receipt is reused, otherwise the app is built (or its output recorded when it has no script). */
  async ensureBrowserBuild(p: Project, m: Manifest, ctx: JobContext, requireScriptOnStale = false, timing?: HeadsetRunTiming): Promise<void> {
    const { repo, workspace } = this.port.paths();
    await headsetStep(timing, 'check build manifest', () => this.browserBuild.checkEffectiveManifest(p));
    const entry = this.port.entryOf(p, m);
    const inputs = await headsetStep(timing, 'scan build inputs', () => this.browserBuild.buildInputsOf(p, m));
    let receiptError: Error | null = null;
    try {
      await headsetStep(timing, 'verify build receipt', () => verifyBuildReceipt(workspace, p.id, p.manifestMtimeMs, entry, undefined, inputs));
      if (p.workingRoot) await headsetStep(timing, 'verify effective build output', () => effectiveProjectOutput(repo, workspace, p));
    } catch (error) {
      receiptError = error as Error;
    }
    if (!receiptError) {
      if (await this.browserBuild.finalizeBrowserOutput(p, m)) {
        await this.browserBuild.recordBrowserBuild(p, entry, inputs);
        ctx.line('Updated the current successful build with the project favicon.');
      } else ctx.line('The current successful build is unchanged; using it.');
      return;
    }
    if (!m.scripts?.build) {
      const exists = await fs.access(path.join(entry, 'index.html')).then(() => true, () => false);
      // A static app has nothing to rebuild: its recorded output is still current when only the manifest changed
      // (a publication draft, for example). Changed or unrecorded output is still refused for publication.
      if (!exists || (requireScriptOnStale && !(await receiptMatchesOutput(workspace, p.id, entry)) && !(await staticSourcesMatchBaseline(p)))) throw new Error(`A current build is required, but ${p.id} has no build script.`);
      ctx.line('No build script is configured; using and recording the existing app output.');
      if (await this.browserBuild.finalizeBrowserOutput(p, m)) ctx.line('Applied the project icon as the browser favicon.');
      await this.browserBuild.recordBrowserBuild(p, entry, inputs);
      return;
    }
    ctx.line(`The build is not current (${receiptError.message}). Building now.`);
    await headsetStep(timing, 'rebuild stale output', () => this.browserBuild.rebuildBrowserOutput(p, m, ctx));
  }

  webBuild(p: Project, timing?: HeadsetRunTiming): Job {
    const m = p.origin === 'bundled' ? this.port.manifestOf(p) : this.port.editableManifest(p);
    return this.port.startJob('web-build', p.id, `Build: ${m.name}`, async ctx => {
      timing?.mark('Built job entered');
      const effective = await headsetStep(timing, 'prepare build project', () => this.port.prepareProject(p));
      return this.ensureBrowserBuild(effective, this.port.editableManifest(effective), ctx, false, timing);
    });
  }

  rebuildApp(p: Project): Job {
    if (p.origin === 'bundled') {
      const m = this.port.manifestOf(p);
      if (!m.scripts?.build) throw new HttpError(409, `${p.id} has no build script`);
      this.port.refuseIfLaunchBlocked(p);
      // A job of this app that is active does not refuse the Rebuild: the job runner queues it behind that job.
      if (this.port.activeJobs().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before changing projects');
      if (this.port.runnerProjectId() === p.id) throw new HttpError(409, `${p.id} is running: stop it first`);
      return this.port.startJob('web-build', p.id, `Rebuild: ${m.name}`, async ctx => {
        const effective = await this.port.prepareProject(p);
        await this.browserBuild.rebuildBrowserOutput(effective, this.port.editableManifest(effective), ctx);
      });
    }
    const { repo } = this.port.paths();
    const m = this.port.editableManifest(p);
    if (m.kind !== 'app') throw new HttpError(409, `${p.id} is not an app`);
    if (!m.scripts?.build) throw new HttpError(409, `${p.id} has no build script`);
    return this.port.startJob('web-build', p.id, `Rebuild: ${m.name}`, async (ctx) => {
      const copies = await this.refreshAppCoreCopies(p, ctx);
      await this.browserBuild.rebuildBrowserOutput(p, m, ctx, { unfrozen: copies.dependenciesChanged, refresh: copies.refreshed.length > 0 });
      // Only now is the install after a refresh done; an interrupted one is repeated (unfrozen if needed) next time.
      if (!p.workingRoot && p.origin !== 'bundled') await completeCoreCopiesInstall(repo, this.port.writableRoot(p), p);
    });
  }

  // ---- Route-facing members ------------------------------------------------------------------------------------------

  /** The reason Rebuild of the host is refused now: desktop setup, Hands or a host run, or an Update. */
  async hostRebuildRefusal(): Promise<string | null> {
    if (await this.port.desktopBusy()) return 'Wait for desktop setup to finish before rebuilding';
    if (this.port.hostBusy()) return 'stop Hands and the running or starting host first: its exe must not overlap a rebuild';
    if (this.port.activeJobs().some(job => job.kind === 'update')) return 'wait for the update to finish before rebuilding';
    return null;
  }

  /** GET host: the Rebuild needed notice, the host's freshness and the apps that need Rebuild. */
  async hostStatus(): Promise<object> {
    const pending = await this.port.pendingNoticeLabels();
    const { repo, workspace } = this.port.paths();
    return { ...await resolvedHostFreshness(repo, workspace), componentsNeedRebuild: pending.length > 0, rebuildReasons: pending, appsNeedRebuild: await this.appsNeedingRebuild(), workspace };
  }

  /** Rebuild of the host: the host steps, then the workspace apps that need it. `all` prepares every entry. */
  hostRebuild(all: boolean): Job {
    const preparation: RebuildPreparationRequest = all ? { action: 'rebuild', native: true, force: true } : { action: 'rebuild', native: true };
    return this.port.startPreparedJob(preparation, 'host-rebuild', null, all ? 'Rebuild' : 'Rebuild app-host', async ctx => {
      // After the host steps, the workspace apps that need it (core copies or build output out of date).
      const apps = await this.rebuildStaleApps(ctx);
      this.appStatus.stale = true;
      ctx.line(apps.failed.length ? 'Rebuild complete; some apps need attention.' : 'Rebuild complete.');
      const { repo, workspace } = this.port.paths();
      return { ...await resolvedHostFreshness(repo, workspace), apps };
    });
  }

  desktopCheck(): Promise<unknown> { return this.port.desktopCheck(); }
  setupDesktop(body: DesktopSetupBody): Promise<Job> { return this.port.setupDesktop(body); }
}

