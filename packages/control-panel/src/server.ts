#!/usr/bin/env node
// XR Build control panel: a local server (127.0.0.1 only) with a browser UI for the
// projects in the user's workspace (projects/<section>/<project>): settings, web and package builds, runs on the
// display, live status and debug views. Start: start.vbs (no console) or `pnpm panel`.
import { launchPlatformOf, LaunchStopped } from './features/run/launch-sequence.ts';
import { uiRevision } from './ui-revision.ts';
import { IMMUTABLE_CACHE, revisionRoute, revisionedDocument } from './ui-revision-path.ts';
import { frontSupervisor, handleFrontLifetime, hiddenNodeInvocation } from './panel-front-lifecycle.ts';
export { silentRestartInvocation } from './panel-front-lifecycle.ts';
import { pluginEnvironment } from './plugin-api-location.ts';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import type { Job } from './jobs.ts';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { automaticDevLaunch } from '@xr-build/dev-panel';
import { DEFAULT_PORT, log, openLog, panelLogFile, panelPort, PANEL_DIR, projectsDir, projectsFromArgs, REPO, shortcutWorkspace, WORKSPACE, workspaceDir, workspaceSelection } from './env.ts';
import { retireOldRunPresets } from './portable-run-store.ts';
import { isUiModule, serveUiModule, serveVendorModule } from './ui-modules.ts';
import { isHeadsetConnection } from './headset-adb.ts';
import { MAX_EYE_PNG_BYTES } from './headset-eye-capture.ts';
import { HEADSET_FRAME_REPORT_LIMIT } from './headset-runtime-gateway.ts';
import { type AssetWatcher, checkRequest, EventHub, HttpError, readBody, readJson, resolveServedFile, sendJson, serveStatic, watchAssets } from './http.ts';
import { saveManifest, type Manifest, type Project, readProject } from './projects.ts';
import type { HeadsetReport } from './headset-startup.ts';
import { Panel } from './panel.ts';
import { adoptCorePublications } from './core-publication-adoption.ts';
import { publisherUnconfigured } from './publishers.ts';
import { withEmbeddedProjectLock } from './embedded-project-state.ts';
import { discoverProjectCatalog, resolvePluginCatalog, scopedProjectFolder } from './extension-catalog.ts';
import { readAppAiBody } from './app-ai.ts';
import { assertUserRoot, assertWritablePath } from './project-access.ts';
import { ManagedTools } from './managed-tools.ts';
import { createStaticFiles } from './platform/static.ts';
import { createWorkspacePort } from './features/workspace/port.ts';
import { createCalibrationPort } from './features/calibration/port.ts';
import { createPanelExtensionsPort } from './features/panel-extensions/port.ts';
import { createBrowserPolicyPort } from './features/browser-policy/port.ts';
import { createSettingsPort } from './features/settings/port.ts';
import { createProjectsPort } from './features/projects/port.ts';
import { describeProject } from './features/projects/describe.ts';
import { createPanelRoutes, type PanelFeaturePorts } from './features/index.ts';
import { servePreviewFile } from './features/run/preview-file.ts';
import { missingVoiceFiles, voiceFiles, voiceServedPath, voiceStoreRoot } from './voice-model-store.ts';
import { launchRunAction } from './features/run/launch.ts';
import { projectSettingsRoute, runSettingsProjectRoute } from './features/settings/routes.ts';
import { developmentSnapshotRefusal } from './features/update/routes.ts';
import { createDispatcher, isPassiveRequest, type RouteContext } from './platform/routes.ts';
import { EventBus } from './platform/events.ts';
import { PLUGINS_WAITING_MESSAGE } from './launch-blockers.ts';
import { within } from './plugin-reload.ts';
import { isRetiredHandsPath } from '../ui/shared/models/hands-routes.ts';
import { HandsTools } from './hands-tools.ts';
import { DebugTests } from './debug-tests.ts';
import { testPreparationPorts } from './debug-test-preparation-ports.ts';
import type { PreparationPorts } from './debug-test-preparation.ts';
import { setupReads } from './debug-test-setup-reads.ts';
import { readHandPresetsState } from './hands-presets-state.ts';
import { panelBuildPorts, type BuildPorts } from './debug-test-builds.ts';
import { requestingProgram } from './preview-browser.ts';
import { TestArchive } from './debug-test-archive.ts';
import { dataDir } from './env.ts';
import { userProfileRoot } from './screenshots.ts';
import { DebugSession } from './debug-session.ts';
import { CalibrationTools } from './calibration-tools.ts';
import { canonicalPath } from './workspace.ts';

export const APP_NAME = 'ds-control-panel';
export type WorkspaceKind = 'user' | 'repository' | 'explicit';

export interface AutoRouteSelection {
  workspace: string;
  projects: string;
  port: number;
  kind: 'user' | 'repository';
}

export interface AutoRouteOptions {
  env?: NodeJS.ProcessEnv;
  explicitProjects?: string;
  argv?: string[];
  cwd?: string;
  execPath?: string;
  select?: () => AutoRouteSelection;
  probe?: (port: number) => Promise<ProbeResult>;
  start?: (selection: AutoRouteSelection) => Promise<void> | void;
  timeoutMs?: number;
}

export interface ServerOptions {
  /** the core repo (default: the one the panel runs from) */
  repo?: string;
  /** the integration workspace (explicit CLI/API value, else XRB_HOME or ~/.xrbuild) */
  workspace?: string;
  /** the project repository root (explicit value, else the integration workspace) */
  projects?: string;
  /** Debug Tests results (default: the person's `.xrbuild/diagnostics`). */
  diagnosticsDir?: string;
  debugTestRunner?: ConstructorParameters<typeof DebugTests>[1];
  /** `null`: Debug Tests list no prerequisites, for tests of what a run does after Play in a workspace with no tools. */
  debugTestPrerequisites?: null;
  /** Reads that stand in for the panel's own when Debug Tests list what a test needs built. */
  debugTestBuilds?: Partial<BuildPorts>;
  /** Stands in for parts of Debug Tests' preparation, such as the test package's build and the Quest it is installed on. */
  debugTestPreparation?: Partial<PreparationPorts>;
  /** Where earlier versions kept Debug Tests results; set only by a real launch, so its results move once. */
  legacyDiagnosticsDir?: string;
  port?: number;
  frontPid?: number;
  workspaceKind?: WorkspaceKind;
  /** Expose developer-only navigation for this process's explicit launch mode. */
  developerMode?: boolean;
  /** Isolated development launch: refuse repository advancement (also inherited across restart). */
  devSnapshot?: boolean;
  /** Ask origin whether an Update is out: only a real launch and tests of Update itself do; other panels answer no remote question. */
  askOrigin?: boolean;
  /** Re-evaluate the Start-menu auto route on browser document refreshes. */
  autoRoute?: AutoRouteOptions;
  /** override for tests: the panel's services */
  panel?: Panel;
  /** override for tests: a disposable recordings library root, set before any service reads the default one */
  recordingsRoot?: string;
  /** override for tests: the folder the panel's browser assets are served from and, in developer mode, watched */
  uiDir?: string;
  /** override for tests: the projects feature's narrow route ports */
  projectPorts?: Partial<PanelFeaturePorts['projects']>;
}

export interface PanelServer {
  server: http.Server;
  panel: Panel;
  managedTools: ManagedTools;
  hub: EventHub;
  port: number;
  url: string;
  /** the developer-mode watcher of the panel's browser assets; null in an ordinary launch */
  assetWatcher: AssetWatcher | null;
  close(): Promise<void>;
}

export type ShortcutLaunch = 'user' | 'repository' | 'auto';

export function developerModeForLaunch(marker: ShortcutLaunch | undefined, kind: WorkspaceKind): boolean {
  return marker ? marker === 'repository' : kind === 'repository';
}

export interface ShortcutRecoveryOptions {
  marker: ShortcutLaunch;
  serverPath?: string;
  find?: (port: number, marker: ShortcutLaunch, serverPath: string) => Promise<number | null>;
  stop?: (pid: number) => Promise<void>;
  probe?: (port: number) => Promise<ProbeResult>;
  timeoutMs?: number;
  intervalMs?: number;
}

export function autoRouteSelection(env: NodeJS.ProcessEnv = process.env, repo = REPO, explicitProjects?: string): AutoRouteSelection {
  const repositoryWorkspace = shortcutWorkspace(env, repo);
  const workspace = repositoryWorkspace ?? workspaceDir(env);
  return {
    workspace,
    projects: explicitProjects ?? projectsDir(env, workspace),
    port: panelPort(repositoryWorkspace, env, explicitProjects ?? env.XRB_PROJECTS_HOME),
    kind: repositoryWorkspace ? 'repository' : 'user',
  };
}

function samePanel(found: ProbeResult, selection: AutoRouteSelection): boolean {
  const runningProjects = found.projects ?? found.workspace;
  return found.state === 'panel' && !!found.workspace && !!runningProjects
    && canonicalPath(found.workspace) === canonicalPath(selection.workspace)
    && canonicalPath(runningProjects) === canonicalPath(selection.projects);
}

export async function ensureAutoRouteTarget(
  current: { workspace: string; projects: string; port: number },
  selection: AutoRouteSelection,
  dependencies: { probe?: (port: number) => Promise<ProbeResult>; start: (selection: AutoRouteSelection) => Promise<void> | void; timeoutMs?: number },
): Promise<string | null> {
  if (current.port === selection.port && canonicalPath(current.workspace) === canonicalPath(selection.workspace)
      && canonicalPath(current.projects) === canonicalPath(selection.projects)) return null;
  const inspect = dependencies.probe ?? probePanel;
  let found = await inspect(selection.port);
  if (samePanel(found, selection)) return `http://127.0.0.1:${selection.port}/`;
  if (found.state !== 'free') throw new Error(`port ${selection.port} does not serve the selected workspace`);
  await dependencies.start(selection);
  const until = Date.now() + (dependencies.timeoutMs ?? 8_000);
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    found = await inspect(selection.port);
    if (samePanel(found, selection)) return `http://127.0.0.1:${selection.port}/`;
    if (found.state !== 'free') throw new Error(`port ${selection.port} was taken by another workspace`);
  }
  throw new Error('the selected panel did not start in time');
}

function isDocumentRefresh(method: string, req: IncomingMessage, pathname: string): boolean {
  if (method !== 'GET') return false;
  if (req.headers['sec-fetch-dest'] === 'document') return true;
  return pathname === '/' || pathname === '/plugins' || pathname === '/plugins/' || pathname === '/settings' || pathname === '/settings/';
}

function sendAutoRouteError(res: ServerResponse, message: string): void {
  const safe = message.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!);
  res.writeHead(409, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(`<!doctype html><meta charset="utf-8"><title>XR Build · Workspace unavailable</title><h1>Workspace unavailable</h1><p>${safe}</p>`);
}

/** Project for an id ("x", or "archive/x" when archived), or a 404. */
async function resolveProject(core: string, workspace: string, projects: string, id: string, scoped = false): Promise<Project> {
  const catalog = await discoverProjectCatalog(core, workspace, projects, scoped ? scopedProjectFolder(id) : undefined);
  const p = catalog.projects.find(record => record.key === id || record.project.id === id)?.project;
  if (!p) throw new HttpError(404, `no project ${id}`);
  return p;
}

/** Gives Launcher and UI Kit the identity their site already serves them under, once, in this workspace. */
export async function adoptCoreIdentities(panel: Panel): Promise<string[]> {
  const { repo, workspace, projects } = panel;
  const changed = await adoptCorePublications({
    workspace,
    publishers: () => panel.publishers.found.map(({ publisher }) => publisher).filter(publisher => typeof publisher.identities === 'function' && !publisherUnconfigured(publisher)),
    current: async (id) => {
      const p = await resolveProject(repo, workspace, projects, id).catch(() => null);
      return p?.manifest ? { publication: p.manifest.publication } : null;
    },
    async save(id, publication) {
      let p = await resolveProject(repo, workspace, projects, id);
      panel.assertProjectIdle(p);
      p = await panel.prepareProject(p);
      const fresh = await readProject(p.dir, p.id, p.section);
      if (!fresh?.manifest) throw new Error(`${id} has no readable manifest`);
      await withEmbeddedProjectLock(repo, projects, p, async () => {
        const saved = await saveManifest(p.dir, { ...fresh.manifest!, publication }, fresh.manifestMtimeMs);
        if (saved.errors.length) throw new Error(saved.errors[0]!.message);
      });
    },
    log,
  });
  if (changed.length) { log(`[publication] adopted site identities for ${changed.join(', ')}`); panel.events.emit('projects-changed', {}); }
  return changed;
}

function usable(p: Project): Manifest {
  if (!p.manifest) throw new HttpError(409, `${p.id}: the manifest has errors`, p.errors);
  return p.manifest;
}

function managedAppOrigin(value: string | undefined): string | null {
  if (value === 'https://app.local') return value;
  try {
    const origin = new URL(value ?? '');
    if (origin.origin === value && origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)) return origin.origin;
  } catch { /* not a local app */ }
  return null;
}

function testRecordingsRoot(workspace: string): string | undefined {
  const { NODE_TEST_CONTEXT, XRB_TEST_RUN, XRB_TEST_ROOT } = process.env;
  if (!NODE_TEST_CONTEXT && !XRB_TEST_RUN) return undefined;
  if (XRB_TEST_RUN && XRB_TEST_ROOT && path.isAbsolute(XRB_TEST_ROOT)) {
    const relative = path.relative(XRB_TEST_ROOT, workspace);
    if (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
      return path.join(XRB_TEST_ROOT, `rec-${randomUUID().slice(0, 8)}`);
    }
  }
  throw new Error('Test panel needs a disposable recordingsRoot; pass one or use the managed test runner with a disposable workspace.');
}

export function createServer(opts: ServerOptions = {}): PanelServer {
  const core = opts.repo ?? opts.panel?.repo ?? REPO;
  const workspace = opts.workspace ?? opts.panel?.workspace ?? WORKSPACE;
  const projects = opts.projects ?? opts.panel?.projects ?? workspace;
  assertUserRoot(core, workspace);
  assertUserRoot(core, projects);
  const recordingsRoot = opts.recordingsRoot || opts.panel?.recordingsUserRoot || testRecordingsRoot(workspace);
  const findProject = (id: string, scoped = false) => resolveProject(core, workspace, projects, id, scoped);
  const port = opts.port ?? DEFAULT_PORT;
  const url = `http://127.0.0.1:${port}/`;
  const workspaceKind = opts.workspaceKind ?? 'explicit';
  const hub = new EventHub();
  const events = opts.panel?.events ?? new EventBus();
  const panel = opts.panel ?? new Panel(core, workspace, hub, projects, workspaceKind === 'user' || workspaceKind === 'repository', events);
  if (recordingsRoot) panel.recordingsUserRoot = recordingsRoot;
  if (opts.panel) hub.forward(events);
  // An isolated development snapshot never offers Update, so it never reads (and fetches) the list one would open.
  if (opts.devSnapshot ?? !!process.env.XRB_DEV_SNAPSHOT) panel.remoteUpdates.prepare = null;
  if (!opts.askOrigin) panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  panel.panelUrl = url;
  panel.designSetupHelp = opts.developerMode === true ? async () => {
    const { prerequisiteSetupFixture } = await import('../ui/gallery/fixtures/prerequisite-setup-fixture.js');
    return { ...prerequisiteSetupFixture.helpLink };
  } : undefined;
  const uiDir = opts.uiDir ?? path.join(PANEL_DIR, 'ui');
  // Development reload: only the development panel watches its own browser assets and tells open pages what changed.
  let assetWatcher: AssetWatcher | null = null;
  let developmentRevision: () => string = () => '';
  let shownRevision = '';
  if (opts.developerMode === true) {
    try {
      // A save that leaves every file's bytes as they were (a touch, a formatter writing the same text) is not a change.
      // The baseline is read once the revision helpers below exist, so the first report compares against the start-up files.
      assetWatcher = watchAssets(uiDir, paths => {
        const revision = developmentRevision();
        if (revision === shownRevision) return;
        shownRevision = revision;
        log(`[panel] development reload: ${paths.join(', ')}`);
        events.emit('assets-changed', { paths });
      }, { log });
    } catch (e) {
      log(`[panel] development reload unavailable: ${(e as Error).message}`);
    }
  }
  let server: http.Server;
  let closing = false;
  const activeMutations = new Set<IncomingMessage>();
  // A handler outlives its connection when the page disconnects, so close() waits on these, not on server.close().
  const handlers = new Map<IncomingMessage, Promise<unknown>>();
  async function settleHandlers(requests: Iterable<IncomingMessage>, what: string): Promise<void> {
    const running = [...requests].flatMap(req => handlers.get(req) ?? []);
    if (!running.length) return;
    // Bounded like the panel's other shutdown waits, so a stuck request cannot keep Quit or Restart waiting.
    await within(Promise.allSettled(running), panel.serviceCloseMs, what).catch(error => log(`[panel] Shutdown: ${(error as Error).message}`));
  }
  const discoveryReaders = new Set<ServerResponse>();
  async function waitForPluginRead(res: ServerResponse, options?: Parameters<Panel['readPluginServices']>[0]) {
    if (res.destroyed) return null;
    let disconnect!: () => void;
    const closed = new Promise<null>(resolve => { disconnect = () => resolve(null); });
    res.once('close', disconnect);
    discoveryReaders.add(res);
    try { return await Promise.race([panel.readPluginServices(options), closed]); }
    finally { discoveryReaders.delete(res); res.off('close', disconnect); }
  }
  panel.restartActivities = () => [...activeMutations, ...managedTools.pendingActivities()];
  const managedTools = new ManagedTools({ core, workspace, projects, port, server: () => server, prepare: () => panel.prepareManagedTools(), available: () => { const status = panel.pluginServiceStatus(); return status.waiting ? PLUGINS_WAITING_MESSAGE : status.pending ? status.problem ?? 'Plugin services are changing; wait for setup/refresh to finish' : null; } });
  panel.onPluginSourcesInvalidated = () => managedTools.invalidatePluginRuntimes();
  panel.onPluginSourcesChanged = async () => { await managedTools.navigation(); };
  const handsTools = new HandsTools(core, workspace);
  const calibrationTools = new CalibrationTools(core, workspace, () => panel.acquireCapture('Calibration'));
  const debugTools = panel.debugTools;
  let overlayRevision = 0;
  let liveDebugOverlay: { projectId: string; channelUrl: string; startedMs: number | null; pid: number | null; layoutIds: string[]; revision: number; config: Awaited<ReturnType<typeof debugTools.resolve>> | null } | null = null;
  type RunBinding = { projectId: string; channelUrl: string; startedMs: number | null; pid?: number | null };
  const runStillMatches = (binding: RunBinding) => {
    const run = panel.runner.state();
    return run.phase === 'running' && run.projectId === binding.projectId && run.channelUrl === binding.channelUrl && run.startedMs === binding.startedMs && (binding.pid === undefined || run.pid === binding.pid);
  };
  /**
   * The overlay the saved presets give the running app: the presets the run shows (the panel's live choice for it, else the
   * ones it started with), composed as a launch composes them. Null with no run or no preset shown, as for a run started with
   * the overlay off. `config` is undefined when they cannot be composed, such as past the 64-card limit; reading never throws.
   */
  async function runOverlayFromLibrary(origin: string) {
    const run = panel.runner.state();
    if (run.phase !== 'running' || !run.projectId || !run.channelUrl) return null;
    const layoutIds = liveDebugOverlay && runStillMatches(liveDebugOverlay) ? liveDebugOverlay.layoutIds : run.debugLayoutIds ?? [];
    if (!layoutIds.length) return null;
    const binding = { projectId: run.projectId, channelUrl: run.channelUrl, startedMs: run.startedMs, pid: run.pid };
    try { return { binding, layoutIds, config: await debugTools.composed(layoutIds, origin) }; }
    catch (error) { return { binding, layoutIds, config: undefined, problem: (error as Error).message }; }
  }
  // A composed preset carries the shared overlay options, which reach a run on their own and redraw it in place
  // (sharedOptions). Comparing without them keeps an Overlay tab change from remounting the run's cards.
  const overlayCards = (config: Awaited<ReturnType<typeof debugTools.resolve>> | null) => JSON.stringify(config && { ...config, preset: { ...config.preset, overlay: undefined } });
  /**
   * After a Debug library write: when the presets a running app shows now compose to other cards than it was last given, the
   * run takes them with a new live revision, as the next run would show them. Other writes (another preset, the board's
   * unsaved Custom values, only the overlay options) leave it alone; presets that no longer compose leave it as it was.
   * `before`, read before the write, stands for what a run still showing its launch overlay was given.
   */
  async function followSavedPresets(before: Awaited<ReturnType<typeof runOverlayFromLibrary>>, origin: string) {
    const after = await runOverlayFromLibrary(origin);
    if (!after || !runStillMatches(after.binding)) return;
    if (after.config === undefined) { log(`[debug] The running app keeps its overlay: ${after.problem}`); return; }
    const given = liveDebugOverlay && runStillMatches(liveDebugOverlay) ? overlayCards(liveDebugOverlay.config)
      : before && before.config !== undefined && JSON.stringify(before.binding) === JSON.stringify(after.binding) ? overlayCards(before.config) : null;
    if (given === overlayCards(after.config)) return;
    liveDebugOverlay = { ...after.binding, layoutIds: after.layoutIds, revision: ++overlayRevision, config: after.config ? structuredClone(after.config) : null };
  }
  // One follow-up at a time, so each compares with what the one before it gave the run, also when saves overlap.
  let followingSaves = Promise.resolve();
  const debugSession = new DebugSession(core, workspace, url, { runner: panel.runner, jobs: panel.jobs,
    acquire: () => panel.acquireCapture('Debug background preparation'), publish: status => events.emit('debug-session', status) });
  const autoRoute = opts.autoRoute;
  let autoRouteWork: Promise<string | null> | null = null;

  async function refreshAutoRoute(): Promise<string | null> {
    if (!autoRoute) return null;
    const selection = autoRoute.select?.() ?? autoRouteSelection(autoRoute.env ?? process.env, core, autoRoute.explicitProjects);
    const start = autoRoute.start ?? (() => {
      const invocation = hiddenNodeInvocation(autoRoute.argv ?? process.argv.slice(1), autoRoute.cwd ?? process.cwd(), autoRoute.execPath ?? process.execPath, autoRoute.env ?? process.env);
      spawn(invocation.command, invocation.args, invocation.options).unref();
    });
    const work = autoRouteWork ?? ensureAutoRouteTarget({ workspace, projects, port }, selection, {
      probe: autoRoute.probe,
      start,
      timeoutMs: autoRoute.timeoutMs,
    });
    autoRouteWork = work;
    try { return await work; }
    finally { if (autoRouteWork === work) autoRouteWork = null; }
  }

  const files = createStaticFiles({ core, uiDir, extensionFiles: () => panel.extensions.browserFiles(), controllerPreviewFolder: () => panel.controllerPreviewFolder(), helpers: {
    serveStatic, serveUiModule, serveVendorModule, resolveServedFile, isUiModule, uiRevision, revisionRoute, revisionedDocument,
    immutableCache: IMMUTABLE_CACHE, refusal: (status, message) => new HttpError(status, message),
  } });
  const currentUiRevision = files.currentUiRevision, servedRevision = files.servedRevision;
  if (assetWatcher) { developmentRevision = servedRevision; shownRevision = servedRevision(); }

  const workspaceRoutePort = createWorkspacePort({ core, workspace, projects, kind: workspaceKind, autoRoute: !!autoRoute, panel, events, findProject, describe: project => describeProject(projects, project, panel) });
  const calibrationRoutePort = createCalibrationPort(calibrationTools);
  const extensionRoutePort = createPanelExtensionsPort(panel);
  const browserPolicyRoutePort = createBrowserPolicyPort(panel, port);
  const headsetSetup = setupReads({ read: identity => panel.headsetPackageSetupStatus(identity), folder: path.join(workspace, 'config', 'plugins', 'platform-headset'), jobs: panel.jobs });
  const debugTests = new DebugTests({ core, port, archive: new TestArchive(opts.diagnosticsDir ?? path.join(userProfileRoot(), 'diagnostics'), {projects, recycle: async (id,dir) => {
      const p=await findProject(id).catch(e=>{if(e instanceof HttpError && e.status===404)return null;throw e;});
      if (p) {
        if (p.origin==='bundled' || path.relative(dir,p.dir)!=='') throw new HttpError(409,'The disposable project has changed.');
        await panel.deleteProject(p);
      } else {
        // A crash before publishing the manifest leaves only the directory whose identity the archive verified.
        assertWritablePath(core,projects,dir); await fs.rm(dir,{recursive:true,force:true});
      }
      events.emit('projects-changed',{});
    }}, opts.legacyDiagnosticsDir),
    appRun: () => { const s = panel.runner.state(); return { phase: s.phase, platform: s.platform, paused: !!s.paused, startedMs: s.startedMs, headset: s.headset ? { enterBlocked: !!s.headset.enterBlocked, frameReady: !!s.headset.frameReady } : null, status: { pageFps: (s.status as { pageFps?: number | null } | null)?.pageFps ?? null } }; },
    busy: () => panel.runner.busy || debugSession.status().owned, available: () => debugTools.available(),
    hold: browser => panel.acquireTestCapture(browser), requester: requestingProgram,
    // A test's installs run from its Prerequisites before Play, through the same Headset setup rows and XR Build Dev
    // install as the Build and Headset tabs, with the license acceptance given on each row.
    // What a test needs built is read where GET /api/host, the checks' bench:hands and the Hands page read it.
    ...(opts.debugTestPrerequisites === null ? {} : { builds: { ...panelBuildPorts(core, workspace), ...opts.debugTestBuilds } }),
    ...(opts.debugTestPrerequisites === null ? {} : { prerequisites: {
      setup: headsetSetup,
      presets: async () => (await readHandPresetsState(core, workspace)).presets.filter(preset => preset.id !== 'default').length,
      install: (identity, step, acceptTerms) => panel.installHeadsetPackageTool(identity, step, acceptTerms),
      headset: async (connection = 'cable') => {
        const status = await panel.headsetStatus(connection), runtime = status.runtime;
        return { tools: status.tools && !status.setup, runtime: !status.quest || status.quest.transport !== (connection === 'wifi' ? 'wifi' : 'usb') || status.problem ? null
          : runtime ? { installed: runtime.installed, termsUrl: runtime.termsUrl, ...(runtime.outdated ? { outdated: true } : {}),
            ...(runtime.reason ? { reason: runtime.reason } : {}), ...(runtime.unverified ? { unverified: true as const } : {}) } : 'checking' };
      },
      installRuntime: async (acceptTerms, update, connection = 'cable') => {
        if (update) await panel.headsetRuntimeRemove(connection);
        return panel.headsetRuntimeSetup(connection, acceptTerms);
      },
      wait: async job => { const current = panel.jobs.get(job.id); return current ? panel.jobs.wait(current) : job; },
    } }),
    // What a test copies, builds, installs or verifies before Play, each from its own Prerequisites row.
    ...(opts.debugTestPrerequisites === null ? {} : { preparation: { ...testPreparationPorts({ panel, core, port, workspace, projects, findProject }), ...opts.debugTestPreparation } }),
    outputLines: since => panel.headsetOutputLines(since),
    endCaptures: async signal => {
      const state = await panel.extensions.invoke('bundled:hand-recorder', 'state', 'GET') as { capture?: { phase?: string; take?: { id: string } | null } } | undefined;
      // The Recorder keeps its last take after saving it; only a take still arming or recording needs stopping.
      const take = ['arming', 'recording'].includes(state?.capture?.phase ?? '') ? state?.capture?.take : null;
      signal.throwIfAborted();
      if (take) await panel.extensions.invoke('bundled:hand-recorder', 'capture-stop', 'POST', { takeId: take.id });
    },
    changed: run => events.emit('debug-test',{run}), log: text => panel.activity.append({ source: 'panel', text }) }, opts.debugTestRunner);
  const debugRoutePort: PanelFeaturePorts['debug'] = {
    tests: ({ req, res, url }) => debugTests.handle(req, res, url.pathname.slice('/api/debug/tests'.length)),
    status: () => debugTools.status(),
    topics: async () => {
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      const { pluginDebugLibrary } = await import('./debug-topic-contract.ts');
      return { plugins: pluginDebugLibrary(await resolvePluginCatalog(workspace, core, true)) };
    },
    session: async ({ req, res }) => {
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      await debugSession.handle(req, res);
      return true;
    },
    overlay: async ({ method, url, req, res }) => {
      if (!(await debugTools.available())) throw new HttpError(404, 'Debug is unavailable');
      const current = () => panel.runner.state();
      if (method === 'POST') {
        const body = await readJson<{ projectId: string; channelUrl: string; startedMs: number; layoutIds: string[] }>(req);
        if (!body || typeof body !== 'object' || typeof body.projectId !== 'string' || typeof body.channelUrl !== 'string' || typeof body.startedMs !== 'number' || Object.keys(body).some(key => !['projectId', 'channelUrl', 'startedMs', 'layoutIds'].includes(key))
          || !Array.isArray(body.layoutIds) || body.layoutIds.length > 64 || body.layoutIds.some(id => typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(id)) || new Set(body.layoutIds).size !== body.layoutIds.length) throw new HttpError(400, 'Invalid live Debug choice');
        if (!runStillMatches(body)) throw new HttpError(409, 'The selected app run has changed');
        const binding = { ...body, pid: current().pid };
        // The layouts of this run only, from one read; none (or only deleted ones) is Off. Too many cards refuse and change nothing.
        const config = body.layoutIds.length ? await debugTools.composed(body.layoutIds, url.origin) : null;
        if (!runStillMatches(binding)) throw new HttpError(409, 'The selected app run has changed');
        liveDebugOverlay = { ...binding, revision: ++overlayRevision, config: config ? structuredClone(config) : null };
        sendJson(res, 200, { revision: liveDebugOverlay.revision });
        return true;
      }
      if (method === 'GET') {
        if (!panel.componentSettingsScope(url.searchParams) || current().channelUrl !== url.searchParams.get('channel')) throw new HttpError(404, 'App run scope is inactive');
        res.setHeader('cache-control', 'no-store');
        // Read-only choices for the authenticated app: selecting in its toolbar never rewrites shared state. It offers only the
        // presets this run shows: the panel's live choice for the run, else the ones it started with, never the whole library.
        if (url.searchParams.has('presets') || url.searchParams.has('preset')) {
          const binding = { projectId: current().projectId!, channelUrl: current().channelUrl!, startedMs: current().startedMs, pid: current().pid };
          const chosen = liveDebugOverlay && runStillMatches(liveDebugOverlay) ? liveDebugOverlay.layoutIds : current().debugLayoutIds ?? [];
          const presets = (await debugTools.listPresets()).filter(preset => chosen.includes(preset.id));
          const id = url.searchParams.get('preset');
          if (id !== null && !presets.some(p => p.id === id)) throw new HttpError(404, 'Debug preset is missing');
          const config = id !== null ? await debugTools.resolve(id, url.origin) : undefined;
          if (!runStillMatches(binding) || !panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App run scope is inactive');
          sendJson(res, 200, id !== null ? { config } : { presets });
          return true;
        }
        // The shared options reach every run, also one showing the presets it started with; a library that cannot be read
        // leaves them out, and the app keeps the options it shows.
        const options = await debugTools.sharedOptions().catch(() => null);
        sendJson(res, 200, { ...(liveDebugOverlay && runStillMatches(liveDebugOverlay) ? { revision: liveDebugOverlay.revision, config: liveDebugOverlay.config } : { revision: 0 }), ...(options ? { options } : {}) });
        return true;
      }
      throw new HttpError(405, 'method not allowed');
    },
    tools: async ({ method, url, req, res }) => {
      if (url.pathname.startsWith('/debug/tools/')) res.setHeader('Access-Control-Allow-Origin', '*');
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      const libraryWrite = method !== 'GET' && method !== 'HEAD' && url.pathname.startsWith('/api/debug/presets');
      const shownBefore = libraryWrite ? await runOverlayFromLibrary(url.origin) : null;
      if (!await debugTools.handle(req, res, work => panel.withRestartFileWrite(work))) return false;
      const wrote = method !== 'GET' && method !== 'HEAD' && res.statusCode >= 200 && res.statusCode < 300;
      if (wrote && url.pathname.startsWith('/api/debug/presets')) {
        // A changed Debug library changes every Desktop app's Run receipt: open pages read their Run settings again.
        panel.runSettings.debugLibraryChanged();
        debugTools.sharedOptionsChanged();
      }
      if (wrote && url.pathname === '/api/debug/shortcut') panel.debugShortcutChanged();
      if (wrote && libraryWrite) await (followingSaves = followingSaves.then(() => followSavedPresets(shownBefore, url.origin)));
      return true;
    },
  };
  const settingsPort = createSettingsPort(core, workspace, projects, panel, id => findProject(id));
  const projectRequestTiming = new WeakMap<IncomingMessage, { received: number; wall: number; backgroundThrough: number }>();
  const featurePorts: PanelFeaturePorts = {
    debug: debugRoutePort,
    calibration: calibrationRoutePort,
    panelExtensions: extensionRoutePort,
    browserPolicy: browserPolicyRoutePort,
    navigation: { managedTools, debugTools, developerMode: opts.developerMode === true },
    tools: managedTools,
    workspace: workspaceRoutePort,
    screenshots: panel.screenshotService,
    rebuild: panel.rebuild,
    plugins: panel.pluginRoutes,
    jobs: { jobs: panel.jobs, revision: () => panel.jobsRevision },
    hands: { sessions: panel.handSessions, tools: handsTools, page: panel.handsRouteService },
    run: panel.runRoutePorts,
    projects: {
      launchRun: launchRunAction(panel.runRoutePorts),
      ...createProjectsPort({ core, workspace, projects, panel, events, findProject, reserveDebugCopy: req => debugTests.ownsRequest(req) ? dir => debugTests.reserveCopy(dir) : undefined }),
      route: async (method, project, rest, req, res, projectTrace) => {
        if (await runSettingsProjectRoute(settingsPort, method, project, rest, () => readJson(req), res)) return true;
        if (await projectSettingsRoute(settingsPort, method, project, rest, () => readJson(req), res)) return true;
        const requestTrace = projectRequestTiming.get(req);
        const trace = projectTrace && requestTrace ? { ...requestTrace, ...projectTrace } : undefined;
        return panel.projectRoute(method, project, rest, req, res, trace);
      },
    },
    settings: settingsPort,
    update: panel.updateRoutePort,
    platform: panel.panelStatusPort,
    packaging: { packages: panel.packages, openFolder: async channel => {
      const out = path.join(panel.workspace, 'builds', channel);
      await fs.mkdir(out, { recursive: true });
      panel.openInShell(out);
      return out;
    }, dataFolder: storage => panel.packageDataFolder(storage), openDataFolder: async storage => {
      const found = await panel.packageDataFolder(storage);
      if (found.exists) panel.openInShell(found.folder);
      return found;
    } },
  };
  if (opts.projectPorts) {
    const overrides = opts.projectPorts;
    // The test seam can be changed after server creation, so the feature must read the live override object.
    featurePorts.projects = new Proxy(featurePorts.projects, {
      get(target, property, receiver) {
        if (Object.prototype.hasOwnProperty.call(overrides, property)) return Reflect.get(overrides, property, receiver);
        return Reflect.get(target, property, receiver);
      },
    });
  }
  const panelRouteDispatcher = createDispatcher(createPanelRoutes(featurePorts));

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const received = performance.now(), receivedWall = Date.now();
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    const staticRequest = files.resolveRevision(method, url);
    const routeSegments = url.pathname.split('/').filter(Boolean);
    const routePath = routeSegments[0] === 'api' ? routeSegments.slice(1).join('/') : routeSegments.join('/');
    const calibrationToolPath = url.pathname.startsWith('/calibration/tools/');
    const isFeatureRoute = routeSegments[0] === 'api' || url.pathname.startsWith('/panel-extensions/') || url.pathname.startsWith('/debug/tools/') || url.pathname.startsWith('/hands/tools/') || calibrationToolPath;
    const routeMatch = isFeatureRoute ? panelRouteDispatcher.match(method, routePath) : undefined;
    const routeContext: Omit<RouteContext, 'method' | 'path' | 'params'> = { url, req, res };
    let discoveryPending = false;
    const report = method === 'POST' && url.pathname === '/api/app-rendering';
    // Like the rendering report, a run's AI call is a scoped POST from a managed app page, not a panel write.
    const aiCall = method === 'POST' && url.pathname === '/api/app-ai';
    const handsReport = method === 'POST' && url.pathname === '/api/app-hands';
    // A running page asks whether a Debug Test wants it measured and reports what it measured, like the hand report.
    const measureReport = method === 'POST' && url.pathname === '/api/app-measurements';
    const headsetReport = method === 'POST' && url.pathname === '/api/headset/frame';
    // The running headset page's still of both eyes, or its word that the room shows, answering the request the panel put to it.
    const eyeUpload = method === 'POST' && url.pathname === '/api/headset-eyes';
    const reject = checkRequest(report || aiCall || handsReport || measureReport || headsetReport || eyeUpload ? 'GET' : method, req.headers, port);
    if (reject) throw new HttpError(403, reject);
    if (report || aiCall || handsReport || measureReport || eyeUpload) {
      const origin = managedAppOrigin(req.headers.origin);
      if (!origin) throw new HttpError(403, 'Origin is not a managed app origin');
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'Origin');
    }
    const parts = url.pathname.split('/').filter(Boolean);
    if (closing || panel.restartPending && !['/api/ping', '/api/restart'].includes(url.pathname)) {
      res.setHeader('connection', 'close');
      return sendJson(res, 503, { error: 'The panel is restarting' });
    }
    if (parts[0] === 'api' && parts[1] === 'voice-files' && parts.length > 3 && ['GET', 'HEAD'].includes(method)) {
      let scope: URLSearchParams;
      try { scope = new URLSearchParams(Buffer.from(parts[2], 'base64url').toString('utf8')); }
      catch { throw new HttpError(404, 'Voice model scope is not active'); }
      if (!panel.componentSettingsScope(scope)) throw new HttpError(404, 'Voice model scope is not active');
      const requested = parts.slice(3).join('/');
      const entry = (await voiceFiles(core)).find(file => voiceServedPath(file) === requested);
      if (!entry || (await missingVoiceFiles(core, panel.workspace, [entry])).length) throw new HttpError(404, 'Voice model file is missing or damaged');
      if (!panel.componentSettingsScope(scope)) throw new HttpError(404, 'Voice model scope is not active');
      serveStatic(res, voiceStoreRoot(panel.workspace), entry.path);
      return;
    }
    const updateSnapshotRefusal = developmentSnapshotRefusal(method, url.pathname, opts.devSnapshot ?? !!process.env.XRB_DEV_SNAPSHOT);
    if (updateSnapshotRefusal) return sendJson(res, updateSnapshotRefusal.status, updateSnapshotRefusal.body);
    // A person's action is never refused or delayed by background rebuilds: they stop first, and the request counts as
    // not idle until it is answered. Pressing Cancel on a background job in Jobs is that action itself, so it skips the
    // stop (the route would find the job already gone). Reports from pages and running apps are no action.
    const passiveRequest = isPassiveRequest(url.pathname, routeMatch?.route);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && url.pathname.startsWith('/api/') && !passiveRequest) {
      const done = panel.personRequestStarted();
      res.once('close', done);
      // A Play press is known to the launch lock from here, so a Stop that comes before its door cancels it.
      // A second press is refused here, before any wait; Stop cancels every press still on its way and is itself never held behind background work.
      // Each path segment is decoded as the router decodes it. Stop is recognized by the route the router matched; a Play by its decoded project route and action.
      const parts = url.pathname.split('/').filter(Boolean).map(part => { try { return decodeURIComponent(part); } catch { return part; } });
      const dispatched = `/${parts.join('/')}`, platform = routeMatch?.route.path.startsWith('projects/') ? launchPlatformOf(method, parts) : null;
      const stopsLaunch = routeMatch?.route.path === 'run/stop', stopsOwned = routeMatch?.route.path === 'run/stop-owned';
      // Owned Stop checks its run identity first: a stale one cancels no pending Play.
      if (stopsLaunch) panel.launches.cancelWaiting();
      if (platform) res.once('close', panel.launches.expect(req, platform, parts.slice(2, -1).join('/')));
      if (!stopsLaunch && !stopsOwned && !/^\/api\/jobs\/[1-9]\d*\/cancel\/?$/.test(dispatched)) await panel.yieldBackground();
      // A Play Stop cancelled while it waited is answered as stopped, not by what a later lookup would say.
      panel.launches.throwIfCancelled(req);
    }
    projectRequestTiming.set(req, { received, wall: receivedWall, backgroundThrough: performance.now() });

    if (headsetReport) {
      const origin = managedAppOrigin(req.headers.origin);
      if (!origin) throw new HttpError(403, 'Origin is not a managed app origin');
      const raw = await readBody(req, HEADSET_FRAME_REPORT_LIMIT);
      let body: HeadsetReport | null;
      try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid headset startup report'); }
      res.writeHead(panel.headsetFrame(origin, body), { 'access-control-allow-origin': origin, vary: 'Origin', 'cache-control': 'no-store' }).end();
      return;
    }

    if (routeMatch) {
      const pending = await panelRouteDispatcher.prepare(routeMatch.route, method, {
        wait: allowStale => waitForPluginRead(res, { allowStale, afterDiscovery: allowStale && url.searchParams.has('afterDiscovery') }),
        synchronize: () => { const sync = panel.synchronizePluginServices(true); panel.launches.joinScan(req, panel.pluginScanSettled()); return sync; },
      });
      if (pending === null) return;
      discoveryPending = pending;
      if (pending && routeMatch.route.discoveryHeader !== false) res.setHeader('x-ds-plugin-discovery', 'checking');
      const result = await panelRouteDispatcher.dispatch(method, routePath, routeContext);
      if (result && 'handled' in result) return;
      if (result) { sendJson(res, result.status, result.body); return; }
    }

    if (report) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
      const raw = await readBody(req, 1024);
      let body: unknown;
      try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid rendering baseline'); }
      panel.reportRenderingBaseline(url.searchParams, body);
      res.writeHead(204, { 'cache-control': 'no-store' }).end();
      return;
    }

    if (measureReport) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App measurement scope is not active');
      const raw = await readBody(req, 64 * 1024);
      let body: unknown;
      try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid measurement report'); }
      const project = url.searchParams.get('project')!;
      const added = panel.appMeasurements.report(project, body), asked = panel.appMeasurements.pending(project);
      return sendJson(res, 200, { run: asked?.run ?? null, go: asked?.go ?? false, added });
    }

    // The Debug Test that wants an app measured asks for it here and reads the readings back.
    if (url.pathname === '/api/app-measurements' && method === 'GET') return sendJson(res, 200, { readings: panel.appMeasurements.read(url.searchParams.get('project') ?? '') });
    if (url.pathname === '/api/app-measurements/request' && ['POST', 'DELETE'].includes(method)) {
      if (method === 'DELETE') { panel.appMeasurements.clear(); return sendJson(res, 200, { ok: true }); }
      let body: { projects?: unknown; run?: unknown; go?: unknown };
      try { body = JSON.parse((await readBody(req, 1024)).toString('utf8') || '{}'); } catch { throw new HttpError(400, 'Invalid measurement request'); }
      if (body.go === true) { panel.appMeasurements.release(); return sendJson(res, 200, { ok: true }); }
      if (!Array.isArray(body.projects) || !body.projects.length || body.projects.length > 4 || body.projects.some(id => typeof id !== 'string' || !id || id.length > 160) || typeof body.run !== 'string' || !/^[\w-]{1,64}$/.test(body.run)) throw new HttpError(400, 'Name the app and the run to measure.');
      panel.appMeasurements.ask(body.projects as string[], body.run);
      return sendJson(res, 200, { ok: true });
    }

    if (handsReport) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App hands scope is not active');
      const raw = await readBody(req, 256 * 1024);
      let body: unknown;
      try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid WebXR hand report'); }
      return sendJson(res, 200, panel.reportAppHands(url.searchParams, body));
    }

    if (eyeUpload) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Headset capture scope is not active');
      const request = url.searchParams.get('request') ?? '', refused = url.searchParams.get('refused');
      const taken = url.searchParams.get('view') === 'room' ? panel.headsetEyes.room(request)
        : refused !== null ? panel.headsetEyes.refuse(request, refused)
        : panel.headsetEyes.accept(request, await readBody(req, MAX_EYE_PNG_BYTES), { mode: url.searchParams.get('mode') ?? '', separationMm: Number(url.searchParams.get('separationMm')), width: Number(url.searchParams.get('width')), height: Number(url.searchParams.get('height')) });
      if (!taken) throw new HttpError(410, 'No headset photo is waiting');
      res.writeHead(204, { 'cache-control': 'no-store' }).end();
      return;
    }

    if (aiCall) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App AI scope is not active');
      const body = await readAppAiBody(req);
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App AI scope is not active');
      return panel.appAi.handle(url.searchParams.get('project')!, body, res);
    }

    if (isRetiredHandsPath(url.pathname) || /^\/__(?:handtracking|xrbuild)(?:\/|$)/.test(url.pathname)) throw new HttpError(404, 'not found');
    if (await files.serveCharts(method, url, res, staticRequest)) return;
    if (url.pathname === '/api/hands/session' || url.pathname.startsWith('/api/hands/session/')) {
      await panel.handSessions.handle(req, res); return;
    }
    if (url.pathname === '/api/headset/device' && method === 'GET') {
      const connection = url.searchParams.get('connection') ?? 'cable';
      if (!isHeadsetConnection(connection)) throw new HttpError(400, 'connection must be cable or wifi');
      return sendJson(res, 200, await panel.headsetStatus(connection, url.searchParams.get('fresh') === '1'));
    }
    if (url.pathname === '/api/headset/device/refresh' && method === 'POST') {
      return sendJson(res, 200, await panel.refreshCableStatus());
    }
    if (url.pathname === '/api/headset/prepare' && method === 'POST') {
      const body = await readJson<{ projectId?: unknown; connection?: unknown; mode?: unknown }>(req);
      if (body?.projectId === null) panel.clearHeadsetWarm();
      else {
        if (typeof body?.projectId !== 'string' || body.projectId.length > 256 || !isHeadsetConnection(body.connection) || (body.mode !== 'dev' && body.mode !== 'built'))
          throw new HttpError(400, 'Choose an app, mode and Headset connection');
        panel.prepareHeadsetWarm(body.projectId, body.mode, body.connection);
      }
      return sendJson(res, 202, { accepted: true });
    }
    if (url.pathname === '/api/headset/runtime' && method === 'POST') {
      const body = await readJson<{ connection?: unknown; acceptTerms?: unknown }>(req);
      if (!isHeadsetConnection(body?.connection)) throw new HttpError(400, 'Choose cable or Wi-Fi');
      return sendJson(res, 202, await panel.headsetRuntimeSetup(body.connection, body.acceptTerms === true));
    }
    if (url.pathname === '/api/headset/runtime/remove' && method === 'POST') {
      const body = await readJson<{ connection?: unknown }>(req);
      if (!isHeadsetConnection(body?.connection)) throw new HttpError(400, 'Choose cable or Wi-Fi');
      return sendJson(res, 200, await panel.headsetRuntimeRemove(body.connection));
    }
    if (url.pathname === '/api/headset/tools' && method === 'POST') {
      const body = await readJson<{ acceptTerms?: unknown }>(req);
      return sendJson(res, 202, await panel.headsetToolsSetup(body?.acceptTerms === true));
    }
    if (url.pathname === '/api/browser/auto-fullscreen') throw new HttpError(405, 'method not allowed');
    if (url.pathname.startsWith('/hands/tools/') || url.pathname.startsWith('/api/hands/tools/')) {
      if (await handsTools.handle(req, res)) return;
      throw new HttpError(404, 'not found');
    }
    if (autoRoute && isDocumentRefresh(method, req, url.pathname) && !['api', 'preview', 'vendor', 'sdk'].includes(parts[0])) {
      try {
        const destination = await refreshAutoRoute();
        if (destination) {
          res.writeHead(302, { location: destination, 'cache-control': 'no-store' });
          res.end();
          return;
        }
      } catch (error) {
        sendAutoRouteError(res, (error as Error).message);
        return;
      }
    }

    if (parts[0] === 'preview') return servePreviewFile({ panel: panel.previewFilePorts, method, url, parts, res, core, workspace, findProject, usable });
    if (await files.serveLibraries(method, url, parts, res, staticRequest)) return;
    if (parts[0] !== 'api') {
      if (await files.servePage(method, url, parts, res)) return;
      if (url.pathname.endsWith('/') || parts[0]?.startsWith('__')) {
        if (method === 'GET' || method === 'HEAD') {
          if (await waitForPluginRead(res) === null) return;
        } else await panel.synchronizePluginServices(true);
      }
      if (await managedTools.handle(req, res, url.pathname)) return;
      if (method !== 'GET') throw new HttpError(405, 'method not allowed');
      return files.serveUiFile(url, res, staticRequest);
    }

    const api = parts.slice(1).map(decodeURIComponent);
    const is = (m: string, ...segs: string[]) => method === m && api.length === segs.length && segs.every((s, i) => s === '*' || s === api[i]);

    if (is('GET', 'ping')) return sendJson(res, 200, { app: APP_NAME, repo: core, workspace, projects, pid: opts.frontPid ?? process.pid, instanceId: panel.instanceId, restartPreparing: panel.restartPreparing, restarting: panel.restartPending, restartFailure: panel.warmRestartFailure, restartFailureCode: panel.warmRestartFailureCode, updateActivation: panel.updateActivation(),
      // ready: the first plugin discovery settled, so a page loaded now is not slowed by it. uiRevision: what the page's files are.
      ready: panel.pluginDiscoveryReady(), finishingUpdatePlugins: panel.finishingUpdatePlugins, uiRevision: currentUiRevision() });
    // Only the separate preparation server serves this probe. A running panel has no preparation to report.
    if (is('GET', 'preparing')) throw new HttpError(404, 'no route GET /api/preparing');
    // These reads do not invoke plugin services. The stream and build list must stay available throughout a scan.
    const independentRead = method === 'GET' && (
      api.length === 1 && ['packages', 'panel', 'events', 'host', 'activity'].includes(api[0]!)
      || is('GET', 'controllers', 'mappings') || is('GET', 'projects', '*', 'icon')
      || api[1] !== undefined && /^(?:(?:bundled|workspace):)?archive$/.test(api[1]) && is('GET', 'projects', '*', '*', 'icon')
    );
    // Git recovery, job cancellation and opening a file/folder in the shell are independent of discovery too.
    const opensShell = method === 'POST' && ['open-folder', 'open-manifest'].includes(api.at(-1)!);
    // Headset Play supplies its own combined fresh discovery/readiness gate before admission.
    const headsetPlay = is('POST', 'projects', '*', 'headset-run') || is('POST', 'projects', '*', 'headset-run-cancel') ||
      (/^(?:(?:bundled|workspace):)?archive$/.test(api[1] ?? '') && is('POST', 'projects', '*', '*', 'headset-run'));
    // An activity line or clearing the list touches only the panel's in-memory log.
    const updateHoldAck = is('POST', 'update-activation', 'ack');
    const activityWrite = is('POST', 'activity') || is('POST', 'activity', 'clear');
    if (!routeMatch && !independentRead && !['update', 'jobs'].includes(api[0]!) && !(method !== 'GET' && ['plugins', 'restart', 'quit'].includes(api[0])) && !opensShell && !headsetPlay && !activityWrite && !updateHoldAck) {
      if (method === 'GET') {
        // Portable Run views check live capabilities and return a receipt, so they wait for the real scan unless a job
        // runs (Panel.readsUseLoadedServices): the scan cannot change those services then, and an action still checks the
        // receipt it sends.
        const allowStale = is('GET', 'projects');
        const pending = await waitForPluginRead(res, { allowStale, afterDiscovery: allowStale && url.searchParams.has('afterDiscovery') });
        if (pending === null) return;
        discoveryPending = pending;
        if (pending) res.setHeader('x-ds-plugin-discovery', 'checking');
      } else await panel.synchronizePluginServices(true);
    }
    if (updateHoldAck) {
      const body = await readJson<{ page?: unknown; jobId?: unknown }>(req);
      if (typeof body.page === 'string' && body.page && Number.isSafeInteger(body.jobId)) panel.acknowledgeUpdateHold(body.page, body.jobId as number);
      return sendJson(res, 200, { ok: true });
    }
    if (is('GET', 'events')) {
      if (closing || panel.restartPending) { res.setHeader('connection', 'close'); return sendJson(res, 503, { error: 'The panel is restarting' }); }
      // The page names the publication status revision its project list was read at (Panel.publicationStatusRevision),
      // and the jobs revision its job list was read at (Panel.jobsRevision).
      const seen = url.searchParams.get('publicationStatus'), seenJobs = url.searchParams.get('jobs');
      hub.attach(res, [
        ...seen !== null && seen !== panel.publicationStatusRevision ? [{ type: 'publication-status', data: {} }] : [],
        // A missed job comes with its lines, which take the place of the ones the page holds.
        ...seenJobs !== null ? panel.missedJobs(seenJobs).map(job => ({ type: 'job', data: job })) : [],
      ], url.searchParams.get('page') || undefined);
      events.emit('run', panel.runner.state());
      // A page loaded or reconnected during a Debug test, or after one ended while it was away, reads the hold as it reads the run.
      events.emit('debug-test-hold', { held: panel.debugTestHeld });
      // A reloaded or reconnected page can observe an Update already waiting for idle without another request.
      const activation = panel.updateActivation();
      if (activation) events.emit('update-activation', activation);
      return;
    }
    // The Controller models, Hand ray and pointer look a running headset page reads live, behind the same run scope.
    if (is('GET', 'headset-pointer')) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Headset pointer scope is not active');
      // Only a page that can answer a still says so; the photo path reads that to fall back to the system photo at once.
      if (url.searchParams.get('eyes') === '1') panel.headsetEyes.seen();
      panel.headsetPageStatus(url.searchParams.get('frameAge'), url.searchParams.get('hidden'));
      const choice = panel.headsetPointer(await findProject(url.searchParams.get('project')!), url.searchParams.get('page'));
      if (!choice || !panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Headset pointer scope is not active');
      res.setHeader('cache-control', 'no-store');
      return sendJson(res, 200, choice);
    }
    if (await panel.route(method, api, req, res)) return;
    throw new HttpError(404, `no route ${method} ${url.pathname}`);
  }

  server = http.createServer((req, res) => {
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') && !/^\/api\/(?:restart|quit)\/?(?:\?|$)/.test(req.url ?? '');
    if (mutation) activeMutations.add(req);
    const localRead = /^\/api\/voice-files\//.test(req.url ?? '') || /^\/api\/hands\/correction\/module\//.test(req.url ?? '') || /^\/api\/debug\/overlay(?:\?|$)/.test(req.url ?? '') || req.url === '/api/projects' || /^\/api\/(?:component-settings|app-cursor|headset-pointer|app-rendering|app-settings)(?:\?|$)/.test(req.url ?? '') || /^\/api\/projects\/(?:[^/?]+\/){1,2}icon(?:\?|$)/.test(req.url ?? '')
      || /^\/preview\//.test(req.url ?? '');
    const previewProjectionRead = /^\/api\/preview\/(?:projection|hands)(?:\?|$)/.test(req.url ?? '');
    let loopbackOrigin = '';
    try {
      const origin = new URL(req.headers.origin ?? '');
      if (['http:', 'https:'].includes(origin.protocol) && origin.origin === req.headers.origin
        && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname.toLowerCase())) loopbackOrigin = origin.origin;
    } catch { /* no CORS origin */ }
    if ((localRead && (req.headers.origin === 'https://app.local' || loopbackOrigin) || previewProjectionRead && loopbackOrigin)
      && ['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') && !checkRequest(req.method ?? 'GET', req.headers, port)) {
      res.setHeader('access-control-allow-origin', localRead && req.headers.origin === 'https://app.local' ? 'https://app.local' : loopbackOrigin);
      res.setHeader('vary', 'Origin');
    }
    const dispatch = () => route(req, res);
    handlers.set(req, (debugTests.ownsRequest(req) ? panel.withTestCapture(dispatch, debugTests.launchSignal) : dispatch()).catch(async (raised: unknown) => {
      // A Play Stop cancelled is answered as stopped, whichever later step refused it, and only once the plugin scan it may have started is over.
      const cancelled = panel.launches.isCancelled(req);
      // The scan this request joined, not whichever scan is current now.
      if (cancelled) await panel.launches.scanOf(req);
      const e = cancelled && !(raised instanceof LaunchStopped) ? new LaunchStopped() : raised;
      panel.launches.refused(req, e);
      const status = e instanceof HttpError ? e.status : 500;
      if (status >= 500) log(`[http] ${req.method} ${req.url}: ${(e as Error).stack ?? e}`);
      if (res.headersSent) return res.end();
      sendJson(res, status, { error: (e as Error).message, details: e instanceof HttpError ? e.details : undefined });
    }).finally(() => { if (mutation) activeMutations.delete(req); handlers.delete(req); }));
  });
  let retirement: Promise<void> | null = null, schemaCopy: Promise<void> | null = null;
  server.once('listening', () => {
    panel.remoteUpdates.start(); panel.watchPackages(); panel.startBackgroundRebuilds();
    retirement = retireOldRunPresets(panel.repo, panel.workspace).then(outcome => { if (outcome.result === 'kept') log(`[panel] config/run/presets.json is no longer used and was left as it is: ${outcome.reason}`); });
    schemaCopy = panel.runSettings.copyControllerSchemas().then(added => { if (added.length) log(`[panel] controller schemas copied into Headset Run presets: ${added.join(', ')}`); },
      (e: Error) => log(`[panel] controller schemas were not copied into Headset Run presets; the next start tries again: ${e.message}`));
  });
  panel.onQuit = () => void closeServer();
  panel.onRestart = () => void closeServer();
  let closeWork: Promise<void> | null = null;
  function closeServer(): Promise<void> {
    return closeWork ??= (async () => {
      closing = true;
      panel.beginDisposal();
      assetWatcher?.close();
      // Stop accepting reconnects BEFORE draining event streams and tool startup.
      const closed = new Promise<void>((resolve) => server.close(() => resolve()));
      hub.closeAll();
      // A stalled discovery must not keep Restart/Quit or client disconnects waiting indefinitely.
      for (const res of discoveryReaders) res.destroy();
      // A change already admitted, such as a save, finishes before the services it uses close, even if its page is gone.
      await settleHandlers(activeMutations, 'Changes in progress');
      await retirement;
      await schemaCopy;
      await managedTools.close();
      await handsTools.close();
      await calibrationTools.close();
      await debugTests.close();
      await debugSession.close();
      await debugTools.close();
      await panel.dispose();
      // Other requests, such as a read that waited for a job dispose cancelled, end before close() reports the panel closed.
      await settleHandlers(handlers.keys(), 'Requests in progress');
      // A request whose body is still unsent after those waits never reaches its handler's end, and a connection with an open
      // request is not idle, so server.close() would wait on it forever. One with its body fully received is still being served.
      for (const req of handlers.keys()) if (!req.complete) req.socket.destroy();
      server.closeIdleConnections();
      await closed;
    })();
  }
  return { server, panel, managedTools, hub, port, url, assetWatcher, close: closeServer };
}

interface ProbeResult {
  state: 'panel' | 'other' | 'free';
  repo?: string;
  workspace?: string;
  projects?: string;
}

/** What answers on the port, including the workspace when it is our panel. */
async function probePanel(port: number): Promise<ProbeResult> {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/ping', headers: { host: `127.0.0.1:${port}` }, timeout: 1500 }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => {
        try {
          const ping = JSON.parse(body) as { app?: string; repo?: string; workspace?: string; projects?: string };
          resolve(res.statusCode === 200 && ping.app === APP_NAME ? { state: 'panel', repo: ping.repo, workspace: ping.workspace, projects: ping.projects } : { state: 'other' });
        } catch {
          resolve({ state: 'other' });
        }
      });
    });
    req.on('timeout', () => req.destroy());
    req.on('error', (e: NodeJS.ErrnoException) => resolve({ state: e.code === 'ECONNREFUSED' ? 'free' : 'other' }));
  });
}

export async function probe(port: number): Promise<'panel' | 'other' | 'free'> {
  return (await probePanel(port)).state;
}

function powerShellString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Current markers are unambiguous; legacy auto/repository arguments are also checkout-local. */
export function shortcutRecoveryPatterns(marker: ShortcutLaunch): { marker: string; legacy?: string } {
  const boundary = (argument: string) => `(?<!\\S)${argument}(?!\\S)`;
  return {
    marker: boundary(`--shortcut-launch=${marker}`),
    legacy: marker === 'auto' ? boundary('--auto-workspace') : marker === 'repository' ? boundary('--workspace=\\.xrbuild') : undefined,
  };
}

/** Finds a listener only when it is this checkout's marked shortcut process. */
export function findStaleShortcutPanel(port: number, marker: ShortcutLaunch, serverPath = path.resolve(process.argv[1] ?? '')): Promise<number | null> {
  const patterns = shortcutRecoveryPatterns(marker);
  const script = [
    `$listener = @(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue);`,
    'if ($listener.Count -ne 1) { exit 0 }',
    '$process = Get-CimInstance Win32_Process -Filter ("ProcessId = " + $listener[0].OwningProcess);',
    `$server = ${powerShellString(serverPath)}; $marker = ${powerShellString(patterns.marker)}; $legacy = ${powerShellString(patterns.legacy ?? '')};`,
    'if ($process -and $process.CommandLine -and $process.CommandLine.Contains($server) -and ([regex]::IsMatch($process.CommandLine, $marker) -or ($legacy -and [regex]::IsMatch($process.CommandLine, $legacy)))) { [Console]::Out.WriteLine($process.ProcessId) }',
  ].join(' ');
  return new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true }, (error, stdout) => {
      if (error) return resolve(null);
      const pid = Number(stdout.trim());
      resolve(Number.isInteger(pid) && pid > 0 ? pid : null);
    });
  });
}

function stopStaleShortcutPanel(pid: number, port: number, marker: ShortcutLaunch, serverPath: string): Promise<void> {
  const patterns = shortcutRecoveryPatterns(marker);
  const script = [
    "$ErrorActionPreference='Stop';",
    `$listener = @(Get-NetTCPConnection -State Listen -LocalPort ${port} -ErrorAction SilentlyContinue); if ($listener.Count -ne 1 -or $listener[0].OwningProcess -ne ${pid}) { exit 3 };`,
    `$process = Get-CimInstance Win32_Process -Filter 'ProcessId = ${pid}'; $server = ${powerShellString(serverPath)}; $marker = ${powerShellString(patterns.marker)}; $legacy = ${powerShellString(patterns.legacy ?? '')};`,
    'if (!$process.CommandLine -or !$process.CommandLine.Contains($server) -or !([regex]::IsMatch($process.CommandLine, $marker) -or ($legacy -and [regex]::IsMatch($process.CommandLine, $legacy)))) { exit 3 };',
    `$workers = @(Get-CimInstance Win32_Process -Filter 'ParentProcessId = ${pid}' | Where-Object { $_.Name -ieq 'node.exe' -and $_.CommandLine -match '(?i)(?:^|[\\s"\\\\/])panel-worker\\.ts(?:["\\s]|$)' });`,
    '$owned = @($workers | ForEach-Object { try { [Diagnostics.Process]::GetProcessById($_.ProcessId) } catch {} });',
    `Stop-Process -Id ${pid} -Force -ErrorAction SilentlyContinue;`,
    'foreach ($worker in $owned) { try { if (!$worker.HasExited) { $worker.Kill() }; if (!$worker.WaitForExit(5000)) { exit 4 } } catch { if (!$worker.HasExited) { exit 4 } } }; exit 0',
  ].join(' ');
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true }, error => error ? reject(error) : resolve()));
}

/** Stops a verified stale shortcut panel and waits until its loopback port is free. */
export async function recoverStaleShortcutPanel(port: number, options: ShortcutRecoveryOptions): Promise<boolean> {
  const serverPath = options.serverPath ?? path.resolve(process.argv[1] ?? '');
  const pid = await (options.find ?? findStaleShortcutPanel)(port, options.marker, serverPath);
  if (!pid) return false;
  try { if (options.stop) await options.stop(pid); else await stopStaleShortcutPanel(pid, port, options.marker, serverPath); } catch { return false; }
  const inspect = options.probe ?? probePanel;
  const until = Date.now() + (options.timeoutMs ?? 5_000);
  while (Date.now() < until) {
    if ((await inspect(port)).state === 'free') return true;
    await new Promise((resolve) => setTimeout(resolve, options.intervalMs ?? 50));
  }
  return false;
}

export function shortcutLaunchFromArgs(args: readonly string[]): ShortcutLaunch | undefined {
  if (args.includes('--shortcut-launch')) throw new Error('--shortcut-launch requires --shortcut-launch=<mode>');
  const values = args.filter((arg) => arg.startsWith('--shortcut-launch=')).map((arg) => arg.slice('--shortcut-launch='.length));
  if (values.length > 1) throw new Error('--shortcut-launch may be given only once');
  if (!values.length) return undefined;
  if (values[0] === 'user') return 'user';
  if (values[0] === 'repository') return 'repository';
  if (values[0] === 'auto') return 'auto';
  throw new Error('--shortcut-launch must be user, repository, or auto');
}

/** Opens a URL in the default browser without a console window. */
export function openBrowser(url: string): void {
  spawn('rundll32.exe', ['url.dll,FileProtocolHandler', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
}

export { hiddenNodeInvocation } from './panel-front-lifecycle.ts';

/**
 * Single-instance start (design D2): when a panel already answers on the port, only open the
 * browser on it; when another program holds the port, give up with a message.
 */
type LaunchOptions = { port: number; open: boolean; repo?: string; workspace?: string; projects?: string; workspaceKind?: WorkspaceKind; developerMode?: boolean; autoRoute?: AutoRouteOptions; shortcutRecovery?: ShortcutRecoveryOptions; browser?: (url: string) => void; legacyDiagnosticsDir?: string };
type LaunchRefusal = { result: 'already-running' | 'workspace-mismatch' | 'port-taken'; server: null };

async function existingLaunch(opts: LaunchOptions, selectedProjects: string): Promise<LaunchRefusal | null> {
  const browser = opts.browser ?? openBrowser;
  const url = `http://127.0.0.1:${opts.port}/`;
  let found = await probePanel(opts.port);
  if (found.state === 'other' && opts.shortcutRecovery) {
    if (await recoverStaleShortcutPanel(opts.port, { ...opts.shortcutRecovery, probe: probePanel })) {
      found = await probePanel(opts.port);
    } else {
      log(`[panel] ${url} is occupied and no verified stale shortcut panel could be recovered`);
    }
  }
  if (found.state === 'panel') {
    const expectedWorkspace = canonicalPath(opts.workspace ?? WORKSPACE);
    const expectedProjects = canonicalPath(selectedProjects);
    const runningWorkspace = found.workspace ? canonicalPath(found.workspace) : null;
    const runningProjects = found.projects;
    if (!found.repo || canonicalPath(found.repo) !== canonicalPath(opts.repo ?? REPO)
        || runningWorkspace !== expectedWorkspace || !runningProjects || canonicalPath(runningProjects) !== expectedProjects) {
      log(`[panel] ${url} is already running with core ${found.repo}, workspace ${found.workspace} and projects ${runningProjects}; quit it or use another XRB_PANEL_PORT before opening core ${opts.repo ?? REPO}, workspace ${opts.workspace ?? WORKSPACE} and projects ${selectedProjects}`);
      return { result: 'workspace-mismatch', server: null };
    }
    log(`[panel] already running at ${url}`);
    if (opts.open) browser(url);
    return { result: 'already-running', server: null };
  }
  if (found.state === 'other') {
    log(`[panel] port ${opts.port} is used by another program; set XRB_PANEL_PORT to use another port`);
    return { result: 'port-taken', server: null };
  }
  return null;
}

export async function launch(opts: LaunchOptions): Promise<{ result: 'started'; server: PanelServer } | LaunchRefusal> {
  const browser = opts.browser ?? openBrowser;
  const url = `http://127.0.0.1:${opts.port}/`;
  const selectedProjects = opts.projects ?? projectsDir(process.env, opts.workspace ?? WORKSPACE);
  const existing = await existingLaunch(opts, selectedProjects);
  if (existing) return existing;
  const s = createServer({ askOrigin: true, port: opts.port, repo: opts.repo, workspace: opts.workspace, projects: selectedProjects, workspaceKind: opts.workspaceKind, developerMode: opts.developerMode, autoRoute: opts.autoRoute, legacyDiagnosticsDir: opts.legacyDiagnosticsDir });
  // All plugin children inherit the running core, never a stale shell selection.
  Object.assign(process.env, pluginEnvironment(s.panel.repo));
  await s.panel.rememberUpdateStartup();
  await s.panel.loadInitialServices();
  await s.managedTools.prepareConfigured();
  await s.panel.resumeActivatedWorkspace().catch(error => log(`[panel] Could not resume Update: ${(error as Error).message}`));
  await new Promise<void>((resolve, reject) => {
    s.server.once('error', reject);
    s.server.listen(opts.port, '127.0.0.1', () => resolve());
  });
  log(`[panel] listening on ${url} (core ${s.panel.repo}, workspace ${s.panel.workspace}, projects ${s.panel.projects})`);
  // Existing embedded working copies follow installed source changes (git pull, Update) without waiting for a Run.
  void s.panel.refreshEmbeddedWorkingCopies('after start');
  void adoptCoreIdentities(s.panel).catch(error => log(`[publication] core app identities not adopted: ${(error as Error).message}`));
  if (opts.open) browser(url);
  return { result: 'started', server: s };
}

async function launchFront(opts: LaunchOptions) {
  const projects = opts.projects ?? projectsDir(process.env, opts.workspace ?? WORKSPACE);
  const existing = await existingLaunch(opts, projects);
  if (existing) return existing;
  const supervisor = frontSupervisor({ askOrigin: true, port: opts.port, repo: opts.repo, workspace: opts.workspace, projects, workspaceKind: opts.workspaceKind, developerMode: opts.developerMode, autoRoute: opts.autoRoute, legacyDiagnosticsDir: opts.legacyDiagnosticsDir });
  await supervisor.start();
  const url = `http://127.0.0.1:${opts.port}/`;
  log(`[panel] listening on ${url} (core ${opts.repo ?? REPO}, workspace ${opts.workspace ?? WORKSPACE}, projects ${projects})`);
  if (opts.open) (opts.browser ?? openBrowser)(url);
  return { result: 'started' as const, supervisor };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  // Before the legacy workspace selector can fall back to a writable main checkout, use the existing isolated launcher.
  const development = automaticDevLaunch(REPO, args);
  if (development) {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(process.execPath, [fileURLToPath(import.meta.resolve('@xr-build/dev-panel/cli')),
        `--from=${development.source}`, ...(args.includes('--open') ? ['--open'] : [])], { stdio: 'inherit', windowsHide: true });
      child.once('error', reject);
      child.once('exit', code => { process.exitCode = code ?? 1; resolve(); });
    });
    return;
  }
  const workspaceSelected = workspaceSelection(args);
  const explicitWorkspace = workspaceSelected?.path;
  const explicitProjects = projectsFromArgs(args);
  const autoRoute = args.includes('--auto-workspace');
  const shortcutLaunch = shortcutLaunchFromArgs(args);
  if (autoRoute && explicitWorkspace) throw new Error('--auto-workspace cannot be combined with --workspace');
  const selection = autoRoute ? autoRouteSelection(process.env, REPO, explicitProjects) : null;
  const workspace = selection?.workspace ?? explicitWorkspace ?? WORKSPACE;
  const projects = selection?.projects ?? explicitProjects ?? projectsDir(process.env, workspace);
  const port = selection?.port ?? panelPort(explicitWorkspace, process.env, explicitProjects ?? process.env.XRB_PROJECTS_HOME);
  const workspaceKind: WorkspaceKind = selection?.kind ?? (explicitWorkspace ? 'repository' : 'user');
  openLog((await probe(port)) === 'free', panelLogFile(workspace));
  if (workspaceSelected?.reason) log(`[panel] workspace ${workspaceSelected.path}: ${workspaceSelected.reason}`);
  const r = await launchFront({
    port,
    open: process.argv.includes('--open'),
    workspace,
    projects,
    workspaceKind,
    developerMode: developerModeForLaunch(shortcutLaunch, workspaceKind),
    autoRoute: autoRoute ? { explicitProjects, argv: process.argv.slice(1), cwd: process.cwd(), execPath: process.execPath } : undefined,
    shortcutRecovery: shortcutLaunch ? { marker: shortcutLaunch } : undefined,
    legacyDiagnosticsDir: path.join(dataDir(), 'diagnostics'),
  });
  if (r.result === 'port-taken' || r.result === 'workspace-mismatch') process.exitCode = 1;
  if (r.result === 'started') {
    handleFrontLifetime(r.supervisor);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => {
    log(`[panel] ${(e as Error).stack ?? e}`);
    process.exitCode = 1;
  });
}
