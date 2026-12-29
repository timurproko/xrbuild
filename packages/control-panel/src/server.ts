#!/usr/bin/env node
// XR Build control panel: a local server (127.0.0.1 only) with a browser UI for the
// projects in the user's workspace (projects/<section>/<project>): settings, web and package builds, runs on the
// display, live status and debug views. Start: start.vbs (no console) or `pnpm panel`.
import { uiRevision } from './ui-revision.ts';
import { IMMUTABLE_CACHE, revisionRoute, revisionedDocument } from './ui-revision-path.ts';
import { frontSupervisor, handleFrontLifetime, hiddenNodeInvocation } from './panel-front-lifecycle.ts';
export { silentRestartInvocation } from './panel-front-lifecycle.ts';
import { pluginEnvironment } from './plugin-api-location.ts';
import { controllerMappingDocument } from './controller-mapping-document.ts';
import { execFile, spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import fs from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { automaticDevLaunch } from '@xr-build/dev-panel';
import { defaultIcon } from '@xr-build/app-icon';
import { DEFAULT_PORT, log, openLog, panelLogFile, panelPort, PANEL_DIR, projectsDir, projectsFromArgs, REPO, shortcutWorkspace, WORKSPACE, workspaceDir, workspaceSelection } from './env.ts';
import { retireOldRunPresets } from './portable-run-store.ts';
import { isUiModule, serveUiModule, serveVendorModule } from './ui-modules.ts';
import { isHeadsetConnection } from './headset-adb.ts';
import { type AssetWatcher, checkRequest, EventHub, HttpError, readBody, readJson, resolveServedFile, sendJson, serveStatic, watchAssets } from './http.ts';
import {
  ARCHIVE,
  defaultEntry,
  defaultManifest,
  discoverProjects,
  identityOf,
  isArchivedId,
  isInside,
  MoveRefused,
  PROJECTS,
  UNSORTED,
  ManifestConflictError,
  MANIFEST,
  projectManifest,
  saveManifest,
  unregisteredApps,
  type Manifest,
  type Project,
  readProject,
  liveId,
} from './projects.ts';
import { packagerFor } from './packagers.ts';
import { prependDocumentHead } from '@app/runtime/core';
import { headsetEndedDocument } from '@app/runtime/headset-ended';
import { headsetPreviewHead, type HeadsetReport } from './headset-startup.ts';
import { Panel, packageIdentityOf } from './panel.ts';
import { adoptCorePublications } from './core-publication-adoption.ts';
import { publisherUnconfigured } from './publishers.ts';
import { refreshManifest } from './embedded-source-refresh.ts';
import { projectWritableRoot, withEmbeddedProjectLock, embeddedProjectRoot, embeddedManifestRevision } from './embedded-project-state.ts';
import { effectiveProjectOutput, effectiveOutputRoot } from './embedded-project-output.ts';
import { discoverProjectCatalog, resolvePluginCatalog, scopedProjectFolder } from './extension-catalog.ts';
import { readAppAiBody } from './app-ai.ts';
import { projectComponentGroups, projectComponentErrors } from './component-settings.ts';
import { bundledBuildPlan, resolveProjectOutput, requireProjectOutput, projectPreviewRoute, projectBuildRoot } from './project-build.ts';
import { copyBundledProject, duplicateProject, projectFile, projectPath } from './embedded-projects.ts';
import { projectIconSource } from './project-icons.ts';
import { assertEditableProject, assertUserRoot, assertWritablePath } from './project-access.ts';
import { projectRunSettingsFile, readProjectRunSettings, withRunSettings } from './project-run-settings.ts';
import { listProviders } from './host-build.ts';
import type { ProviderSettingsOptions } from './project-provider-settings.ts';
import { publicationCard } from './publication.ts';
import { ManagedTools } from './managed-tools.ts';
import { createPanelRoutes, type PanelFeaturePorts } from './features/index.ts';
import { createDispatcher, isPassiveRequest, type RouteContext } from './platform/routes.ts';
import { PLUGINS_WAITING_MESSAGE } from './launch-blockers.ts';
import { within } from './plugin-reload.ts';
import { isRetiredHandsPath } from '../ui/shared/models/hands-routes.ts';
import { HandsTools } from './hands-tools.ts';
import { DebugSession } from './debug-session.ts';
import { CalibrationTools } from './calibration-tools.ts';
import { readHandPresetsState, appHandPresetsList } from './hands-presets-state.ts';
import { handPolicyDocument } from './hand-policy-document.ts';
import { appSettingsDocument, renderingDocument, resolveAppSettings } from '@app/runtime';
import { renderForRuntime } from '../ui/shared/models/render-settings.js';
import { previewNoticesDocument } from './preview-notices-document.ts';
import { allowAutoFullscreen, autoFullscreenStatus, disallowAutoFullscreen, openChromePolicyPage } from './browser-fullscreen-policy.ts';
import { applyLayout, readLayout, readPlatformSlots, savePlatformSlots, validateLayout, type Layout } from './layout.ts';
import { createProject, createProjectWorkspace, createWorkspace, isWorkspace, ProjectRefused, writeEditorConfig } from './workspace.ts';

export const APP_NAME = 'ds-control-panel';
const ICON_LIMIT = 8 * 1024 * 1024;
/**
 * The browser module the panel serves at /sdk/<module>: one of the exact core dependency closure (SDK_MODULES), its types
 * stripped and relative .ts imports pointed at .js. No arbitrary source/package serving or build on navigation.
 */
export async function sdkModuleSource(core: string, sdkModule: string): Promise<string> {
  if (!SDK_MODULES.has(sdkModule)) throw new Error(`not an sdk module: ${sdkModule}`);
  const source = await fs.readFile(path.join(core, 'packages', 'runtime', 'src', sdkModule.replace(/\.js$/, '.ts')), 'utf8');
  return stripTypeScriptTypes(source).replace(/((?:from\s*|import\(\s*)['"]\.[^'"]*)\.ts(['"])/g, '$1.js$2');
}
/** Exact SDK closure for core viewers and the empty diagnostic renderer; the only external import is three. */
const SDK_MODULES = new Set(['host.js', 'channel.js', 'native-channel.js', 'hand-profile-control.js', 'debug-frame.js', 'debug-renderer.js', 'icon.js', 'icon-object.js', 'hands.js', 'hand-source.js', 'recorded-input.js', 'recorded-hand-source.js', 'hand-correction.js', 'hand-correction-stage.js', 'hand-correction-loader.js', 'hand-correction-modules.js', 'hand-correction-refiner.js', 'hand-refiner.js', 'hand-correction-pose.js', 'hand-correction-kernel.js', 'hand-correction-settings.js', 'hand-correction-pose-settings.js', 'hand-constraints.js', 'hand-constraints-solver.js', 'hand-constraints-settings.js', 'hand-joint-gate.js', 'hand-bone-lengths.js', 'hand-bone-gating.js', 'hand-calibration.js', 'hand-refiner-math.js', 'hand-rigid-filter.js', 'hand-profile.js', 'hand-visual.js', 'hand-mesh-visual.js', 'hand-mesh-client.js', 'hand-mesh-protocol.js', 'hand-mesh-motion.js', 'hand-mesh-skin.js', 'hand-mesh-retention.js', 'hand-mesh-diagnostics.js', 'one-euro.js', 'display-lead.js', 'hand-glide.js', 'hand-correction-estimator.js', 'hand-correction-readouts.js', 'hand-prediction-window.js', 'protocol.js', 'stereo.js', 'scene-hands.js', 'interaction/grab.js', 'interaction/core/interactor.js', 'pointer-provenance.js', 'interaction/core/targets.js', 'interaction/core/tuning.js', 'interaction/core/cursor-drawing.js', 'controller-mapping.js', 'controller-schemas.js', 'xr-controller-rays.js', 'xr-controller-models.js', 'pointer-look.js', 'cursor-style.js']);

/** The three.js add-ons the Pointer preview loads; the loader's relative imports of its geometry and skeleton utilities stay under the same folder. */
const THREE_ADDONS = ['loaders/GLTFLoader.js', 'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js'];

/** The browser files the panel serves from outside its ui folder, which an Update can change without touching ui/. */
export function servedOutsideUi(core: string): string[] {
  const files = [...SDK_MODULES].map(m => path.join(core, 'packages', 'runtime', 'src', m.replace(/\.js$/, '.ts')));
  files.push(path.join(core, 'packages', 'charts', 'src', 'index.js'));
  try {
    const require = createRequire(path.join(core, 'packages', 'runtime', 'package.json'));
    const three = path.dirname(require.resolve('three'));
    files.push(path.join(three, 'three.module.js'), path.join(three, 'three.core.js'), require.resolve('three/addons/controls/OrbitControls.js'), ...THREE_ADDONS.map(file => require.resolve(`three/addons/${file}`)));
  } catch { /* the viewer dependencies are not installed */ }
  try {
    // /vendor/react*.js is bundled from these packages once per process, so their manifests name what the bundle holds.
    const own = createRequire(path.join(PANEL_DIR, 'package.json'));
    files.push(own.resolve('react/package.json'), own.resolve('react-dom/package.json'));
  } catch { /* React is not installed */ }
  return files;
}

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
  port?: number;
  frontPid?: number;
  workspaceKind?: WorkspaceKind;
  /** Expose developer-only navigation for this process's explicit launch mode. */
  developerMode?: boolean;
  /** Isolated development launch: refuse repository advancement (also inherited across restart). */
  devSnapshot?: boolean;
  /** Re-evaluate the Start-menu auto route on browser document refreshes. */
  autoRoute?: AutoRouteOptions;
  /** override for tests: the panel's services */
  panel?: Panel;
  /** override for tests: the folder the panel's browser assets are served from and, in developer mode, watched */
  uiDir?: string;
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

const isPng = (b: Buffer) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47 && b.readUInt32BE(4) === 0x0d0a1a0a;
const canonicalPath = (p: string) => {
  try { return realpathSync.native(p).toLowerCase(); } catch { return path.resolve(p).toLowerCase(); }
};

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
export async function adoptCoreIdentities(panel: Panel, hub: EventHub): Promise<string[]> {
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
  if (changed.length) { log(`[publication] adopted site identities for ${changed.join(', ')}`); hub.send('projects-changed', {}); }
  return changed;
}

function usable(p: Project): Manifest {
  if (!p.manifest) throw new HttpError(409, `${p.id}: the manifest has errors`, p.errors);
  return p.manifest;
}

export function entryDir(p: Project, m: Manifest): string {
  return path.resolve(p.dir, m.entry ?? defaultEntry(m.kind));
}

export function iconPath(p: Project, m: Manifest | null): string | null {
  return m?.icon ? path.resolve(p.dir, m.icon) : null;
}

async function mtime(file: string | null): Promise<number | null> {
  if (!file) return null;
  return fs.stat(file).then((s) => s.mtimeMs, () => null);
}

/** A project as the UI sees it (`projects`: the project repository root). */
export async function describeProject(projects: string, p: Project, panel: Panel, discoveryPending = false, options: ProviderSettingsOptions = {}) {
  const runSettings = p.readOnly && p.manifest ? await readProjectRunSettings(panel.repo, panel.workspace, p, options)
    .then(value => ({ value, problem: null as string | null }), error => ({ value: null, problem: (error as Error).message })) : null;
  const m = runSettings?.value ? withRunSettings(p, runSettings.value).manifest : p.manifest;
  const output = p.workingRoot && m ? await effectiveProjectOutput(panel.repo, panel.workspace, p).catch(error => ({ entry: null, origin: 'cache' as const, generation: null, problem: (error as Error).message }))
    : p.readOnly && m ? await resolveProjectOutput(panel.repo, panel.workspace, p) : null;
  const buildPlan = p.readOnly && m ? await bundledBuildPlan(panel.repo, p).then(() => ({ available: true, reason: null as string | null }), error => ({ available: false, reason: (error as Error).message })) : null;
  const entry = output ? output.entry : m ? entryDir(p, m) : null;
  const assetTime = async (relative: string) => projectFile(p, relative).then(mtime, () => null);
  const relativeEntry = m?.entry ?? (m ? defaultEntry(m.kind) : '.');
  const staticReady = p.workingRoot && m && !m.scripts?.build ? await assetTime(`${relativeEntry}/index.html`) : null;
  const webBuildMs = entry ? output ? await mtime(path.join(entry, 'index.html')) : await assetTime(`${relativeEntry}/index.html`) : staticReady;
  // The build's 3D icon (icon.js next to index.html), which a launcher imports from the preview route.
  const iconModelMs = entry ? output ? await mtime(path.join(entry, 'icon.js')) : await assetTime(`${relativeEntry}/icon.js`) : null;
  const iconMs = m?.icon ? await assetTime(m.icon) : null;
  const iconSource = await projectIconSource(panel.repo, p);
  const packageId = m ? identityOf(m)?.id : undefined;
  // The newest package of this identity in either layout (builds/<channel>/<version>/ or the earlier flat one).
  const built = typeof packageId === 'string' ? (await panel.packages.list()).filter(pkg => pkg.id === packageId) : [];
  const zipMs = built.length ? Math.max(...built.map(pkg => pkg.builtMs)) : null;
  const publicationPromise = panel.publicationOf(m, discoveryPending);
  let standalone = m;
  let publicationStandalonePromise = publicationPromise;
  if (m && (m.target !== 'webxr' || m.platform)) {
    standalone = { ...m, target: 'webxr' };
    delete standalone.platform;
    publicationStandalonePromise = panel.publicationOf(standalone, discoveryPending);
  }
  const publicationDestinationsPromise = panel.publicationDestinationsOf(standalone, discoveryPending);
  const [publication, publicationStandalone, publicationDestinations] = await Promise.all([publicationPromise, publicationStandalonePromise, publicationDestinationsPromise]);
  return {
    id: p.id,
    key: p.key ?? `workspace:${p.id}`,
    origin: p.origin ?? 'workspace',
    readOnly: p.readOnly ?? false,
    canDelete: p.origin !== 'bundled',
    preferenceKey: p.origin === 'bundled' ? `bundled:${path.basename(embeddedProjectRoot(panel.repo, panel.workspace, projects, p))}` : p.id,
    stateProblem: p.stateProblem ?? null,
    refreshProblem: panel.workingCopyRefreshProblem(p),
    runDefaults: p.runDefaults ?? runSettings?.value?.values ?? null,
    build: output ? { path: path.relative(panel.workspace, projectBuildRoot(panel.repo, panel.workspace, p)).split(path.sep).join('/'), origin: output.origin, generation: output.generation, problem: output.problem, canRebuild: buildPlan?.available ?? false, reason: buildPlan?.reason ?? null } : null,
    runSettings: runSettings?.value ?? null,
    runSettingsProblem: runSettings?.problem ?? null,
    runSettingsPath: p.readOnly ? path.relative(panel.workspace, projectRunSettingsFile(panel.repo, panel.workspace, p)).split(path.sep).join('/') : null,
    section: p.section,
    dir: path.relative(await fs.realpath(p.readOnly ? panel.repo : projects), p.dir).split(path.sep).join('/'),
    manifest: m,
    handPresets: await readHandPresetsState(panel.repo, panel.workspace).then(appHandPresetsList, () => []),
    // Custom values an app's Hands dialog made (an owned preset), shown as Custom. Runs, previews and packages resolve
    // the same owned preset whichever app owns it (a copied manifest points at another app's), so Settings says Custom
    // for any owned preset and both agree on the values used.
    handCustomPreset: typeof m?.handPreset === 'string' && m.handPreset.startsWith('p-')
      ? await readHandPresetsState(panel.repo, panel.workspace).then(state => state.presets.some(preset => preset.id === m.handPreset && preset.owner !== undefined) ? m.handPreset : null, () => null) : null,
    componentGroups: m ? await projectComponentGroups(panel.repo, panel.workspace, projects, m) : [],
    errors: [...p.errors, ...(p.stateProblem ? [{ field: '', message: p.stateProblem }] : []), ...(panel.workingCopyRefreshProblem(p) ? [{ field: '', message: panel.workingCopyRefreshProblem(p)! }] : []), ...(runSettings?.problem ? [{ field: '', message: `${runSettings.problem} (${projectRunSettingsFile(panel.repo, panel.workspace, p)})` }] : [])],
    manifestMtimeMs: p.manifestMtimeMs,
    manifestFile: projectManifest(p),
    legacyRuntime: p.origin !== 'bundled' && await (await import('./app-migration.ts')).needsAppMigration(p),
    manifestRevision: p.origin === 'bundled' ? embeddedManifestRevision(p, runSettings?.value?.revision) : undefined,
    entryExists: webBuildMs !== null,
    webBuildMs,
    icon: {
      generated: iconSource.generated,
      authored: iconSource.authored,
      custom: iconMs !== null, mtimeMs: iconMs, changedSincePackage: iconMs !== null && zipMs !== null && iconMs > zipMs,
      model: iconModelMs !== null ? `${projectPreviewRoute(p, output ?? undefined)}icon.js` : null,
    },
    running: panel.runner.projectId === p.id,
    // The launcher card this project presents everywhere: the same contract a publisher records with a deployment.
    card: m ? publicationCard(m, iconModelMs !== null) : null,
    canDev: !!m?.scripts?.dev,
    archived: isArchivedId(p.id),
    // A deferred plugin reload loads by itself once running work ends: not a rebuild need, though actions wait for it.
    componentsNeedRebuild: (status => status.pending && !status.waiting)(panel.pluginServiceStatus()),
    // Packaging and publication below are empty then, not the app's: the page keeps the last ones it was given.
    pluginServicesAbsent: panel.pluginServicesAbsent(),
    packaging: panel.packagingOf(m, discoveryPending),
    packagingChoices: panel.packagingChoicesOf(m, discoveryPending),
    publication,
    publicationStandalone,
    publicationDestinations,
  };
}

function managedAppOrigin(value: string | undefined): string | null {
  if (value === 'https://app.local') return value;
  try {
    const origin = new URL(value ?? '');
    if (origin.origin === value && origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)) return origin.origin;
  } catch { /* not a local app */ }
  return null;
}

export function createServer(opts: ServerOptions = {}): PanelServer {
  const core = opts.repo ?? opts.panel?.repo ?? REPO;
  const workspace = opts.workspace ?? opts.panel?.workspace ?? WORKSPACE;
  const projects = opts.projects ?? opts.panel?.projects ?? workspace;
  assertUserRoot(core, workspace);
  assertUserRoot(core, projects);
  const findProject = (id: string, scoped = false) => resolveProject(core, workspace, projects, id, scoped);
  const port = opts.port ?? DEFAULT_PORT;
  const url = `http://127.0.0.1:${port}/`;
  const workspaceKind = opts.workspaceKind ?? 'explicit';
  const hub = new EventHub();
  const panel = opts.panel ?? new Panel(core, workspace, hub, projects, workspaceKind === 'user' || workspaceKind === 'repository');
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
        hub.send('assets-changed', { paths });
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
    acquire: () => panel.acquireCapture('Debug background preparation'), publish: status => hub.send('debug-session', status) });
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

  const currentUiRevision = () => uiRevision(uiDir, [...servedOutsideUi(core), ...panel.extensions.browserFiles()]);
  // The files /rev/ serves. Panel extensions load after a page may have started, and their files are not served from /rev/, so
  // counting them here would turn the revision a page was given into a missing one mid-load.
  const servedRevision = () => uiRevision(uiDir, servedOutsideUi(core));
  if (assetWatcher) { developmentRevision = servedRevision; shownRevision = servedRevision(); }
  // A page loads about 200 files within a moment; walking every file's stamp for each would cost more than the cache saves.
  // A page's document always reads the revision fresh, so only a file edited within this window of its page loading is judged against the older value.
  let recentRevision: { value: string; at: number } | null = null;
  const revisionForAssets = () => {
    const now = Date.now();
    if (!recentRevision || now - recentRevision.at > 300) recentRevision = { value: servedRevision(), at: now };
    return recentRevision.value;
  };
  /** Sends a document from the ui folder with its links to panel files under the current revision path; documents are never cached. */
  function sendUiDocument(res: ServerResponse, html: string): void {
    recentRevision = { value: servedRevision(), at: Date.now() };
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(revisionedDocument(html, recentRevision.value));
  }
  async function serveUiHtml(res: ServerResponse, urlPath: string): Promise<void> {
    sendUiDocument(res, await fs.readFile(resolveServedFile(uiDir, urlPath).file, 'utf8'));
  }

  const workspaceRoutePort: PanelFeaturePorts['workspace'] = {
    info: async () => ({ path: projects, integrationPath: workspace, exists: await isWorkspace(projects), kind: workspaceKind, autoRoute: !!autoRoute }),
    monitors: async () => ({ monitors: await panel.runSettings.monitors() }),
    openFolder: async () => {
      assertWritablePath(core, projects);
      await fs.mkdir(projects, { recursive: true });
      panel.openInShell(projects);
      return { opened: projects };
    },
    create: async () => {
      const added = canonicalPath(projects) === canonicalPath(workspace) ? await createWorkspace(core, projects) : await createProjectWorkspace(core, projects);
      await writeEditorConfig(core, projects);
      log(`[projects] ${projects}: added ${added.length} files`);
      await Promise.all([panel.loadPackagers(), panel.loadPublishers()]);
      hub.send('projects-changed', {});
      return { path: projects, added };
    },
    createProject: async ({ req }) => {
      const { folder, name } = await readJson<{ folder?: string; name?: string }>(req);
      if (!folder) throw new HttpError(400, 'folder missing');
      try {
        await createProject(core, projects, folder, name?.trim() || folder, canonicalPath(projects) === canonicalPath(workspace) ? 'combined' : 'projects');
        await writeEditorConfig(core, projects);
      } catch (error) {
        if (error instanceof ProjectRefused) throw new HttpError(409, error.message);
        throw error;
      }
      log(`[projects] created ${folder} from the template (projects/${UNSORTED}/${folder})`);
      hub.send('projects-changed', {});
      return describeProject(projects, await findProject(folder), panel);
    },
    createManifest: async ({ req }) => {
      const { id } = await readJson<{ id?: string }>(req);
      if (!id || !(await unregisteredApps(projects)).includes(id)) throw new HttpError(400, `${id} is not an app folder without a manifest`);
      const dir = path.join(projects, PROJECTS, id);
      assertWritablePath(core, projects, path.join(dir, MANIFEST));
      // The new app runs like the workspace's first app (same providers and platform).
      const like = (await discoverProjects(projects)).find(project => project.manifest?.kind === 'app')?.manifest ?? null;
      const saved = await saveManifest(dir, await defaultManifest(dir, like));
      if (saved.errors.length) throw new HttpError(400, 'default manifest is invalid', saved.errors);
      log(`[projects] created ${id}/${MANIFEST}`);
      return describeProject(projects, await findProject(path.basename(dir)), panel);
    },
    platformSlots: () => readPlatformSlots(projects),
    updatePlatformSlots: async ({ req }) => {
      const body = await readJson<{ revision?: unknown; surface?: unknown; order?: unknown }>(req);
      assertWritablePath(core, projects, path.join(projects, 'xrb-panel.json'));
      const saved = await savePlatformSlots(projects, body.revision, body.surface, body.order);
      // Presentation-only changes do not trigger project rediscovery/detail replacement in connected panels.
      hub.send('platform-slots-changed', saved);
      return saved;
    },
    updateLayout: async ({ req }) => {
      const layout = await readJson<Layout>(req);
      const problem = validateLayout(layout);
      if (problem) throw new HttpError(400, problem);
      assertWritablePath(core, projects, path.join(projects, 'xrb-panel.json'));
      assertWritablePath(core, projects, path.join(projects, PROJECTS, UNSORTED));
      if (typeof layout.revision !== 'string' || !/^[a-f0-9]{64}$/.test(layout.revision)) throw new HttpError(400, 'The current project layout revision is required');
      for (const section of layout.sections) {
        assertWritablePath(core, projects, path.join(projects, PROJECTS, section.name.trim().toLowerCase()));
        if (section.from) assertWritablePath(core, projects, path.join(projects, PROJECTS, section.from));
      }
      const editable = (await discoverProjectCatalog(core, workspace, projects)).projects.map(record => record.project).filter(project => !isArchivedId(project.id));
      const known = new Set(editable.map(project => project.id));
      if (layout.sections.some(section => section.items.some(id => !known.has(id)))) throw new HttpError(409, 'Unknown or archived project in layout');
      for (const project of editable) if (project.origin !== 'bundled') assertEditableProject(core, projects, project);
      if (panel.runner.busy || panel.jobs.active().length) throw new HttpError(409, 'Stop active runs and jobs before rearranging projects');
      try {
        const bundled = editable.filter(project => project.origin === 'bundled').sort((a, b) => a.id.localeCompare(b.id));
        const apply = (index: number): Promise<void> => index === bundled.length ? applyLayout(projects, layout, editable)
          : withEmbeddedProjectLock(core, projects, bundled[index], () => apply(index + 1));
        await apply(0);
      } catch (error) {
        if (error instanceof MoveRefused) throw new HttpError(409, error.message);
        throw error;
      }
      hub.send('projects-changed', {});
      return { saved: true };
    },
    portablePresets: async ({ req }) => panel.runSettings.editLibrary(await readJson(req)),
  };
  const calibrationRoutePort: PanelFeaturePorts['calibration'] = {
    status: () => calibrationTools.status(),
    handle: ({ req, res }) => calibrationTools.handle(req, res),
  };
  const extensionRoutePort: PanelFeaturePorts['panelExtensions'] = {
    handle: ({ method, req, res }) => panel.extensions.handle(req, res, { reconcile: !['GET', 'HEAD'].includes(method) || !panel.readsUseLoadedServices() }),
  };
  const browserPolicyRoutePort: PanelFeaturePorts['browserPolicy'] = {
    openPolicy: () => openChromePolicyPage(),
    status: () => autoFullscreenStatus(new URL(panel.panelUrl ?? `http://127.0.0.1:${port}/`).origin),
    allow: () => allowAutoFullscreen(new URL(panel.panelUrl ?? `http://127.0.0.1:${port}/`).origin),
    disallow: () => disallowAutoFullscreen(new URL(panel.panelUrl ?? `http://127.0.0.1:${port}/`).origin),
  };
  const debugRoutePort: PanelFeaturePorts['debug'] = {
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
    shortcut: async ({ method, req, res }) => {
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      if (!await debugTools.handle(req, res, work => panel.withRestartFileWrite(work))) return false;
      if (method !== 'GET' && method !== 'HEAD' && res.statusCode >= 200 && res.statusCode < 300) panel.debugShortcutChanged();
      return true;
    },
    tools: async ({ method, url, req, res }) => {
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      if (url.pathname.startsWith('/debug/tools/')) res.setHeader('Access-Control-Allow-Origin', '*');
      const libraryWrite = method !== 'GET' && method !== 'HEAD' && url.pathname.startsWith('/api/debug/presets');
      const shownBefore = libraryWrite ? await runOverlayFromLibrary(url.origin) : null;
      if (!await debugTools.handle(req, res, work => panel.withRestartFileWrite(work))) return false;
      const wrote = method !== 'GET' && method !== 'HEAD' && res.statusCode >= 200 && res.statusCode < 300;
      if (wrote && url.pathname.startsWith('/api/debug/presets')) {
        panel.runSettings.debugLibraryChanged();
        debugTools.sharedOptionsChanged();
      }
      if (wrote && libraryWrite) await (followingSaves = followingSaves.then(() => followSavedPresets(shownBefore, url.origin)));
      return true;
    },
  };
  const featurePorts: PanelFeaturePorts = {
    debug: debugRoutePort,
    calibration: calibrationRoutePort,
    panelExtensions: extensionRoutePort,
    browserPolicy: browserPolicyRoutePort,
    navigation: { managedTools, debugTools, developerMode: opts.developerMode === true },
    tools: managedTools,
    workspace: workspaceRoutePort,
  };
  const panelRouteDispatcher = createDispatcher(createPanelRoutes(featurePorts));

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const received = performance.now(), receivedWall = Date.now();
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
    // Files under /rev/<revision>/ are the ordinary routes below with immutable caching. A path of another revision is gone:
    // answering it with the current files would let the browser keep them under the old name.
    const revised = revisionRoute(url.pathname);
    if (url.pathname.startsWith('/rev/') && !revised) throw new HttpError(404, 'not found');
    if (revised) {
      if (method !== 'GET' || revised.revision !== revisionForAssets()) throw new HttpError(404, 'This page was loaded from files that have changed; reload it');
      url.pathname = revised.path;
    }
    const routeSegments = url.pathname.split('/').filter(Boolean);
    const routePath = routeSegments[0] === 'api' ? routeSegments.slice(1).join('/') : routeSegments.join('/');
    const calibrationToolAsset = url.pathname.startsWith('/calibration/tools/') && url.pathname.length > '/calibration/tools/'.length;
    const isFeatureRoute = routeSegments[0] === 'api' || url.pathname.startsWith('/panel-extensions/') || url.pathname.startsWith('/debug/tools/') || calibrationToolAsset;
    const routeMatch = isFeatureRoute ? panelRouteDispatcher.match(method, routePath) : undefined;
    const routeContext: Omit<RouteContext, 'method' | 'path' | 'params'> = { url, req, res };
    let discoveryPending = false;
    if (routeMatch) {
      const pending = await panelRouteDispatcher.prepare(routeMatch.route, method, {
        wait: allowStale => waitForPluginRead(res, { allowStale, afterDiscovery: allowStale && url.searchParams.has('afterDiscovery') }),
        synchronize: () => panel.synchronizePluginServices(true),
      });
      if (pending === null) return;
      discoveryPending = pending;
      if (pending) res.setHeader('x-ds-plugin-discovery', 'checking');
      const result = await panelRouteDispatcher.dispatch(method, routePath, routeContext);
      if (result && 'handled' in result) return;
      if (result) { sendJson(res, result.status, result.body); return; }
    }
    const fileCache = revised ? IMMUTABLE_CACHE : 'no-store';
    const report = method === 'POST' && url.pathname === '/api/app-rendering';
    // Like the rendering report, a run's AI call is a scoped POST from a managed app page, not a panel write.
    const aiCall = method === 'POST' && url.pathname === '/api/app-ai';
    const headsetReport = method === 'POST' && url.pathname === '/api/headset/frame';
    const reject = checkRequest(report || aiCall || headsetReport ? 'GET' : method, req.headers, port);
    if (reject) throw new HttpError(403, reject);
    if (report || aiCall) {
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
    // A person's action is never refused or delayed by background rebuilds: they stop first, and the request counts as
    // not idle until it is answered. Pressing Cancel on a background job in Jobs is that action itself, so it skips the
    // stop (the route would find the job already gone). Reports from pages and running apps are no action.
    const passiveRequest = isPassiveRequest(url.pathname, routeMatch?.route);
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && url.pathname.startsWith('/api/') && !passiveRequest) {
      const done = panel.personRequestStarted();
      res.once('close', done);
      if (!/^\/api\/jobs\/[1-9]\d*\/cancel$/.test(url.pathname)) await panel.yieldBackground();
    }

    const backgroundThrough = performance.now();
    if (headsetReport) {
      const origin = managedAppOrigin(req.headers.origin);
      if (!origin) throw new HttpError(403, 'Origin is not a managed app origin');
      const raw = await readBody(req, 256);
      let body: HeadsetReport | null;
      try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid headset startup report'); }
      res.writeHead(panel.headsetFrame(origin, body), { 'access-control-allow-origin': origin, vary: 'Origin', 'cache-control': 'no-store' }).end();
      return;
    }

    if (!routeMatch && (url.pathname === '/api/panel-extensions' || url.pathname.startsWith('/api/panel-extensions/') || url.pathname.startsWith('/panel-extensions/'))) {
      const read = method === 'GET' || method === 'HEAD';
      if (read) {
        if (await waitForPluginRead(res) === null) return;
      } else await panel.synchronizePluginServices(true);
      // A read during a job also skips re-reading the extension declarations: that is the disk work of discovery's catalog
      // stage, and it waits on a slow disk just as long.
      if (await panel.extensions.handle(req, res, { reconcile: !read || !panel.readsUseLoadedServices() })) return;
      throw new HttpError(404, 'Extension route not found');
    }
    if (isRetiredHandsPath(url.pathname) || /^\/__(?:handtracking|xrbuild)(?:\/|$)/.test(url.pathname)) throw new HttpError(404, 'not found');
    if (!routeMatch && (url.pathname.startsWith('/calibration/tools/') || url.pathname.startsWith('/api/calibration/'))) {
      if (await calibrationTools.handle(req, res)) return;
      throw new HttpError(404, 'not found');
    }
    if (!routeMatch && (url.pathname === '/api/debug/session' || url.pathname.startsWith('/api/debug/session/'))) {
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      await debugSession.handle(req, res); return;
    }
    if (!routeMatch && url.pathname === '/api/debug/overlay') {
      if (!(await debugTools.available())) throw new HttpError(404, 'Debug is unavailable');
      throw new HttpError(405, 'method not allowed');
    }
    if (!routeMatch && (url.pathname.startsWith('/debug/tools/') || url.pathname.startsWith('/api/debug/'))) {
      if (url.pathname.startsWith('/debug/tools/')) res.setHeader('Access-Control-Allow-Origin', '*');
      if (!(await debugTools.available())) throw new HttpError(404, 'The Debug plugin is not installed or is disabled');
      const libraryWrite = method !== 'GET' && method !== 'HEAD' && url.pathname.startsWith('/api/debug/presets');
      const shownBefore = libraryWrite ? await runOverlayFromLibrary(url.origin) : null;
      if (await debugTools.handle(req, res, work => panel.withRestartFileWrite(work))) {
        const wrote = method !== 'GET' && method !== 'HEAD' && res.statusCode >= 200 && res.statusCode < 300;
        // A changed Debug library changes every Desktop app's Run receipt: open pages read their Run settings again.
        if (wrote && url.pathname.startsWith('/api/debug/presets')) panel.runSettings.debugLibraryChanged();
        if (wrote && url.pathname.startsWith('/api/debug/presets')) debugTools.sharedOptionsChanged();
        if (wrote && libraryWrite) await (followingSaves = followingSaves.then(() => followSavedPresets(shownBefore, url.origin)));
        if (wrote && url.pathname === '/api/debug/shortcut') panel.debugShortcutChanged();
        return;
      }
      throw new HttpError(404, 'not found');
    }
    if (method === 'GET' && url.pathname === '/charts/index.js') {
      // The shared chart library: dependency-free browser modules, served as they are.
      const source = await fs.readFile(path.join(core, 'packages', 'charts', 'src', 'index.js'));
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': fileCache, 'Access-Control-Allow-Origin': '*' });
      res.end(source);
      return;
    }
    if (url.pathname === '/api/hands/session' || url.pathname.startsWith('/api/hands/session/')) {
      await panel.handSessions.handle(req, res); return;
    }
    if (url.pathname === '/api/hands/tools' && method === 'GET') return sendJson(res, 200, await handsTools.status());
    if (url.pathname === '/api/headset/device' && method === 'GET') {
      const connection = url.searchParams.get('connection') ?? 'cable';
      if (!isHeadsetConnection(connection)) throw new HttpError(400, 'connection must be cable or wifi');
      return sendJson(res, 200, await panel.headsetStatus(connection));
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

    if (parts[0] === 'preview') {
      // /preview/[archive/]<project>/<file...>: a project's entry folder, for browser Run and the icon studio.
      if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'method not allowed');
      const controllerAsset = panel.headsetControllerAssets(url.pathname);
      if (controllerAsset) return serveStatic(res, controllerAsset.folder, controllerAsset.file);
      const managedHeadset = url.searchParams.has('app-immersive-run');
      const ended = () => {
        res.writeHead(410, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(headsetEndedDocument());
      };
      if (managedHeadset && !panel.headsetPageCurrent(url)) return ended();
      const document = async (p: Project, entry: string) => {
        const timing = panel.headsetBuiltPreview(url)?.timing, started = performance.now();
        const file = await projectFile({ ...p, dir: entry }, 'index.html');
        const source = await fs.readFile(file, 'utf8');
        timing?.mark('read Built HTML', started);
        const stamp = performance.now(), policy = await panel.previewHandPolicy(p, url);
        const headset = panel.previewHeadset(p, url);
        let html = handPolicyDocument(source, policy, await panel.previewHandProfile(url, p), false, true, headset?.inputs);
        const controllers = headset ? headset.controllers : await panel.previewControllerMapping(p);
        if (controllers) html = controllerMappingDocument(html, controllers);
        html = renderingDocument(html, renderForRuntime(await panel.previewManifest(p, url)));
        const { appSettings, appSettingValues } = usable(p);
        html = appSettingsDocument(html, resolveAppSettings(appSettings, appSettingValues));
        if (managedHeadset && (!headset || !panel.headsetPageCurrent(url))) return ended();
        if (headset) html = prependDocumentHead(html, headsetPreviewHead());
        const body = previewNoticesDocument(html);
        timing?.mark('stamp Built HTML', stamp);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(body);
      };
      // Built Play already checked the output and pinned its exact generation under the project run lock.
      // The exact current launch binding is required; Browser preview and icon routes keep normal discovery/build checks.
      const admitted = managedHeadset && panel.headsetBuiltPreview(url);
      if (admitted) return document(admitted.project, admitted.entry);
      const decoded = parts.slice(1).map(decodeURIComponent);
      const n = /^(?:(?:bundled|workspace):)?archive$/.test(decoded[0]) ? 2 : 1;
      let p = await findProject(decoded.slice(0, n).join('/'));
      let file = parts.slice(1 + n).join('/');
      let bundledEntry: string | null = null;
      if (p.origin === 'bundled') {
        const marker = decodeURIComponent(parts[1 + n] ?? '');
        const generation = marker.startsWith('@r-') ? marker.slice(1) : undefined;
        if (generation !== undefined) {
          if (!/^r-[a-zA-Z0-9]{6}$/.test(generation)) throw new HttpError(409, 'Invalid project output generation');
          file = parts.slice(2 + n).join('/');
        }
        if (!generation && p.workingRoot) {
          const done = await panel.jobs.wait(panel.webBuild(p));
          if (done.state === 'failed') throw new HttpError(409, done.error ?? 'Project build failed');
          p = await findProject(p.id);
        }
        let output;
        const effectiveGeneration = p.workingRoot && generation ? path.join(effectiveOutputRoot(core, workspace, p), generation) : null;
        if (effectiveGeneration) assertWritablePath(core, workspace, effectiveGeneration);
        const oldGeneration = effectiveGeneration && !await fs.lstat(effectiveGeneration).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
        if (oldGeneration && p.productDir) {
          const source = await readProject(p.productDir, p.id, p.section);
          if (!source) throw new HttpError(409, 'Installed project is unavailable');
          output = await requireProjectOutput(core, workspace, { ...source, origin: 'bundled', readOnly: true, key: p.key }, generation);
        } else output = p.workingRoot ? await effectiveProjectOutput(core, workspace, p, generation) : await requireProjectOutput(core, workspace, p, generation);
        bundledEntry = output.entry;
        if (!generation && output.generation) {
          res.writeHead(302, { location: `${projectPreviewRoute(p, output)}${file}${url.search}`, 'cache-control': 'no-store' }); res.end(); return;
        }
      }
      if (p.origin !== 'bundled' && (!file || file === 'index.html')) {
        const job = panel.webBuild(p);
        const done = await panel.jobs.wait(job);
        if (done.state === 'failed') throw new HttpError(400, done.error ?? 'the app build failed');
      }
      const entry = bundledEntry ?? await projectPath(p, usable(p).entry ?? defaultEntry(usable(p).kind));
      if (p.origin === 'bundled') {
        const relative = decodeURIComponent(file || 'index.html'), owner = { ...p, dir: entry };
        const asset = await projectPath(owner, relative);
        if ((await fs.stat(asset)).isDirectory()) await projectFile(owner, `${relative}/index.html`);
      }
      if ((!file || file === 'index.html') && !url.searchParams.has('app-icon')) return document(p, entry);
      return serveStatic(res, entry, file);
    }
    if (method === 'GET' && ['/vendor/three.module.js', '/vendor/three.core.js', '/vendor/OrbitControls.js'].includes(url.pathname)) {
      // Fixed core viewer dependencies, including the WebGL module's relative dependency on three.core.js.
      const require = createRequire(path.join(core, 'packages', 'runtime', 'package.json'));
      return url.pathname === '/vendor/OrbitControls.js'
        ? serveStatic(res, path.dirname(require.resolve('three/addons/controls/OrbitControls.js')), 'OrbitControls.js', fileCache)
        : serveStatic(res, path.dirname(require.resolve('three')), path.posix.basename(url.pathname), fileCache);
    }
    // The Pointer preview's controller model: the same loader and the same verified models a headset run serves.
    if (method === 'GET' && parts[0] === 'vendor' && parts[1] === 'three-addons' && THREE_ADDONS.includes(parts.slice(2).join('/'))) {
      const file = createRequire(path.join(core, 'packages', 'runtime', 'package.json')).resolve(`three/addons/${parts.slice(2).join('/')}`);
      return serveStatic(res, path.dirname(file), path.basename(file), fileCache);
    }
    if (method === 'GET' && parts[0] === 'controller-preview' && parts[1] === 'xr-controllers' && parts.length > 2) return serveStatic(res, await panel.controllerPreviewFolder(), parts.slice(2).join('/'));
    if (method === 'GET' && parts[0] === 'vendor' && parts.length === 2 && await serveVendorModule(res, parts[1]!, fileCache)) return;
    const sdkModule = parts.slice(1).join('/');
    if (method === 'GET' && parts[0] === 'sdk' && SDK_MODULES.has(sdkModule)) {
      const body = await sdkModuleSource(core, sdkModule);
      res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': fileCache });
      res.end(body);
      return;
    }
    if (parts[0] !== 'api') {
      if (url.pathname === '/calibration/') {
        if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'method not allowed');
        if (method === 'HEAD') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(); return; }
        return serveUiHtml(res, 'pages/calibration.html');
      }
      if (url.pathname === '/debug/') {
        if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'method not allowed');
        if (method === 'HEAD') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(); return; }
        return serveUiHtml(res, 'pages/debug.html');
      }
      if (url.pathname === '/hands/') {
        if (!['GET', 'HEAD'].includes(method)) throw new HttpError(405, 'method not allowed');
        if (method === 'HEAD') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(); return; }
        return serveUiHtml(res, 'pages/hands.html');
      }
      if (['/design', '/design/', '/design-system.html'].includes(url.pathname)) {
        if (!['GET','HEAD'].includes(method)) throw new HttpError(405, 'method not allowed');
        if (url.pathname !== '/design') { res.writeHead(302, {location:`/design${url.search}`, 'cache-control':'no-store'}); res.end(); return; }
        if (method === 'HEAD') { res.writeHead(200, {'content-type':'text/html; charset=utf-8'}); res.end(); return; }
        return serveUiHtml(res, 'gallery/design-system.html');
      }
      if (['/', '/plugins', '/plugins/', '/settings', '/settings/'].includes(url.pathname)) {
        if (method !== 'GET') throw new HttpError(405, 'method not allowed');
        // The panel shell doesn't need plugin discovery, including on a reload during a build.
        const page = parts[0] === 'plugins' ? 'plugins' : parts[0] === 'settings' ? 'settings' : 'projects';
        let html = await fs.readFile(path.join(uiDir, 'pages/index.html'), 'utf8');
        if (page !== 'projects') {
          html = html.replace('class="workspace-pending"', `class="workspace-pending ${page}-page"`)
            .replace('>Apps</button>', `>${page === 'plugins' ? 'Plugins' : 'Settings'}</button>`)
            .replace('<main id="dashboard"', '<main hidden id="dashboard"');
          const frame = page === 'plugins' ? 'plugins-manager' : 'global-settings';
          html = html.replace(new RegExp(`(<main id="${frame}"[^>]*?) hidden>`), '$1>');
        }
        sendUiDocument(res, html);
        return;
      }
      if (url.pathname.endsWith('/') || parts[0]?.startsWith('__')) {
        if (method === 'GET' || method === 'HEAD') {
          if (await waitForPluginRead(res) === null) return;
        } else await panel.synchronizePluginServices(true);
      }
      if (await managedTools.handle(req, res, url.pathname)) return;
      if (method !== 'GET') throw new HttpError(405, 'method not allowed');
      // The documented page and plugin UI import `/toast.js`; the file now lives with the design-system enhancers. A redirect
      // (not a copy) makes the module's own relative imports resolve from its real folder.
      if (url.pathname === '/toast.js') { res.writeHead(302, { location: '/design-system/enhancers/toast.js' }); res.end(); return; }
      if (isUiModule(url.pathname)) return serveUiModule(res, uiDir, url.pathname, fileCache);
      if (/\.html?$/i.test(url.pathname)) return serveUiHtml(res, url.pathname);
      return serveStatic(res, uiDir, url.pathname, fileCache);
    }

    const api = parts.slice(1).map(decodeURIComponent);
    const is = (m: string, ...segs: string[]) => method === m && api.length === segs.length && segs.every((s, i) => s === '*' || s === api[i]);

    const devSnapshot = opts.devSnapshot ?? !!process.env.XRB_DEV_SNAPSHOT;
    // A development snapshot never updates in place, so it never offers Update: the status bar and Apps stay quiet.
    if (devSnapshot && is('GET', 'update', 'available')) return sendJson(res, 200, { available: false, devSnapshot: true });
    if (method === 'POST' && api[0] === 'update' && devSnapshot)
      throw new HttpError(409, 'Update is disabled for an isolated development snapshot. Stop this panel and rerun the development command with --refresh.');
    if (is('GET', 'ping')) return sendJson(res, 200, { app: APP_NAME, repo: core, workspace, projects, pid: opts.frontPid ?? process.pid, instanceId: panel.instanceId, restartPreparing: panel.restartPreparing, restarting: panel.restartPending, restartFailure: panel.warmRestartFailure, restartFailureCode: panel.warmRestartFailureCode, updateActivation: panel.updateActivation(),
      // ready: the first plugin discovery settled, so a page loaded now is not slowed by it. uiRevision: what the page's files are.
      ready: panel.pluginDiscoveryReady(), uiRevision: currentUiRevision() });
    // Only the separate preparation server serves this probe. A running panel has no preparation to report.
    if (is('GET', 'preparing')) throw new HttpError(404, 'no route GET /api/preparing');
    // The shared header polls this in-memory snapshot, without log or plugin access.
    if (is('GET', 'run', 'state')) return sendJson(res, 200, panel.runner.state());
    // The browser polls this cheap probe only after a view has used a provisional snapshot.
    if (is('GET', 'plugins', 'discovery')) return sendJson(res, 200, { checking: panel.pluginDiscoveryRunning() });
    // These reads do not invoke plugin services. The stream and build list must stay available throughout a scan.
    const independentRead = method === 'GET' && (
      api.length === 1 && ['packages', 'panel', 'events', 'run', 'host', 'activity', 'cursor-styles'].includes(api[0]!)
      || is('GET', 'controllers', 'mappings') || is('GET', 'projects', '*', 'icon')
      || api[1] !== undefined && /^(?:(?:bundled|workspace):)?archive$/.test(api[1]) && is('GET', 'projects', '*', '*', 'icon')
      || is('GET', 'plugins', 'manage', '*', 'icon')
    );
    // Git recovery, job cancellation, Stop and opening a file/folder in the shell are independent of discovery too. Stop
    // must not wait for a scan or be refused by one: the page that pressed it shows Stopping while the others show the run.
    const opensShell = method === 'POST' && ['open-folder', 'open-manifest'].includes(api.at(-1)!);
    const stopsRun = is('POST', 'run', 'stop');
    // Headset Play supplies its own combined fresh discovery/readiness gate before admission.
    const headsetPlay = is('POST', 'projects', '*', 'headset-run') ||
      (/^(?:(?:bundled|workspace):)?archive$/.test(api[1] ?? '') && is('POST', 'projects', '*', '*', 'headset-run'));
    if (!routeMatch && !independentRead && !['update', 'jobs'].includes(api[0]!) && !(method !== 'GET' && ['plugins', 'restart', 'quit'].includes(api[0])) && !opensShell && !stopsRun && !headsetPlay) {
      if (method === 'GET') {
        // Portable Run views check live capabilities and return a receipt, so they wait for the real scan unless a job
        // runs (Panel.readsUseLoadedServices): the scan cannot change those services then, and an action still checks the
        // receipt it sends.
        const allowStale = is('GET', 'projects') || is('GET', 'plugins', 'manage');
        const pending = await waitForPluginRead(res, { allowStale, afterDiscovery: allowStale && url.searchParams.has('afterDiscovery') });
        if (pending === null) return;
        discoveryPending = pending;
        if (pending) res.setHeader('x-ds-plugin-discovery', 'checking');
      } else await panel.synchronizePluginServices(true);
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
      ]);
      hub.send('run', panel.runner.state());
      // A reloaded or reconnected page can observe an Update already waiting for idle without another request.
      const activation = panel.updateActivation();
      if (activation) hub.send('update-activation', activation);
      return;
    }
    if (is('GET', 'component-settings')) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Component settings scope is not active');
      const p = await findProject(url.searchParams.get('project')!);
      const groups = p.manifest ? await projectComponentGroups(core, workspace, projects, p.manifest) : [];
      // Discovery yields: recheck the run before exposing its values.
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Component settings scope is not active');
      res.setHeader('cache-control', 'no-store');
      // Temporary values chosen while this run is live override the saved ones for this run only.
      const runtime = panel.runtimeSettings(p.id)?.componentSettings ?? {};
      return sendJson(res, 200, Object.fromEntries(groups.map(group => [group.id, { ...group.values, ...runtime[group.id] }])));
    }
    // The cursor a running app reads live, behind the same run scope as its component settings.
    if (is('GET', 'app-cursor')) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App cursor scope is not active');
      const cursor = await panel.appCursor(await findProject(url.searchParams.get('project')!));
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App cursor scope is not active');
      res.setHeader('cache-control', 'no-store');
      return sendJson(res, 200, cursor);
    }
    // The Controller models, Hand ray and pointer look a running headset page reads live, behind the same run scope.
    if (is('GET', 'headset-pointer')) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Headset pointer scope is not active');
      const choice = panel.headsetPointer(await findProject(url.searchParams.get('project')!));
      if (!choice || !panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'Headset pointer scope is not active');
      res.setHeader('cache-control', 'no-store');
      return sendJson(res, 200, choice);
    }
    if (aiCall) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App AI scope is not active');
      const body = await readAppAiBody(req);
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App AI scope is not active');
      return panel.appAi.handle(url.searchParams.get('project')!, body, res);
    }
    // Reports from managed apps are scoped observations, not settings writes.
    if (report) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
      const raw = await readBody(req, 1024);
      let body: unknown;
      try { body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'Invalid rendering baseline'); }
      panel.reportRenderingBaseline(url.searchParams, body);
      res.writeHead(204, { 'cache-control': 'no-store' }); res.end(); return;
    }
    // The Render settings a running app reads live, behind the same run scope as its cursor.
    if (is('GET', 'app-rendering')) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
      const rendering = panel.appRendering(await findProject(url.searchParams.get('project')!));
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App rendering scope is not active');
      res.setHeader('cache-control', 'no-store');
      return sendJson(res, 200, rendering);
    }
    if (is('GET', 'app-settings')) {
      if (!panel.componentSettingsScope(url.searchParams)) throw new HttpError(404, 'App settings scope is not active');
      const p = await findProject(url.searchParams.get('project')!);
      if (!panel.componentSettingsScope(url.searchParams) || !p.manifest?.appSettings?.length) throw new HttpError(404, 'App settings scope is not active');
      res.setHeader('cache-control', 'no-store');
      return sendJson(res, 200, resolveAppSettings(p.manifest.appSettings, panel.runtimeSettings(p.id)?.appSettings, p.manifest.appSettingValues));
    }
    if (is('GET', 'projects')) {
      // Read before any status: an announcement made while the list is composed then reaches the page on connect.
      const publicationStatusRevision = panel.publicationStatusRevision;
      const catalog = await discoverProjectCatalog(core, workspace, projects);
      const liveProjects = catalog.projects.map(record => record.project).filter(p => !isArchivedId(p.id));
      const archived = catalog.projects.map(record => record.project).filter(p => isArchivedId(p.id));
      let providers: ReturnType<typeof listProviders> | undefined;
      const options: ProviderSettingsOptions = { probe: () => providers ??= listProviders(core, workspace) };
      return sendJson(res, 200, {
        projects: await Promise.all(liveProjects.map((p) => describeProject(projects, p, panel, discoveryPending, options))),
        archived: await Promise.all(archived.map((p) => describeProject(projects, p, panel, discoveryPending, options))),
        layout: await readLayout(projects, liveProjects),
        problems: catalog.problems,
        unregistered: await unregisteredApps(projects),
        publicationStatusRevision,
      });
    }
    // /api/projects/[archive/]<project>/...
    if (api[0] === 'projects' && api.length >= 2) {
      const n = /^(?:(?:bundled|workspace):)?archive$/.test(api[1]) ? 2 : 1;
      const id = api.slice(1, 1 + n).join('/');
      const rest = api.slice(1 + n);
      const projectLookup = performance.now();
      let p = await findProject(id, headsetPlay);
      const trace = headsetPlay ? { received, wall: receivedWall, backgroundThrough, projectLookup, projectResolved: performance.now() } : undefined;
      let writeRevision = p.manifestMtimeMs;
      let writeManifestRevision = embeddedManifestRevision(p);
      const runSettings = await panel.runSettings.projectRoute(method, p, rest, () => readJson(req));
      if (runSettings !== undefined) return sendJson(res, 200, runSettings);
      if (rest.length === 1 && rest[0] === 'run-settings') {
        if (p.workingRoot) throw new HttpError(409, 'Personal choices were imported into normal project settings; use the normal controls or Open JSON…');
        if (method === 'GET') return sendJson(res, 200, await readProjectRunSettings(core, workspace, p));
        if (method === 'PUT' || method === 'DELETE') {
          const body = await readJson<{ overrides?: unknown; revision?: unknown }>(req);
          return sendJson(res, 200, await panel.saveRunSettings(p, method === 'DELETE' ? {} : body?.overrides, body?.revision));
        }
      }
      if (method === 'POST' && rest.length === 1 && rest[0] === 'keep-working-sources') {
        throw new HttpError(410, 'Project sources now update automatically; reload the panel.');
      }
      if (method === 'POST' && rest.length === 1 && rest[0] === 'copy') {
        const body = await readJson<{ folder: string; name?: string }>(req);
        panel.assertProjectIdle(p);
        const copied = await withEmbeddedProjectLock(core, projects, p, async () => {
          if (p.workingRoot) p = await panel.prepareProject(p);
          return copyBundledProject(core, projects, p, body.folder, body.name);
        });
        hub.send('projects-changed', {});
        return sendJson(res, 201, await describeProject(projects, await findProject(copied), panel));
      }
      if (method === 'POST' && rest.length === 1 && rest[0] === 'duplicate') {
        const body = await readJson<{ folder?: string; name?: string }>(req);
        panel.assertProjectIdle(p);
        const catalog = (await discoverProjectCatalog(core, workspace, projects)).projects.map(record => record.project);
        const taken = catalog.map(project => liveId(project.id));
        const fieldsOf = (platform: string) => packagerFor(panel.packagers, platform)?.packager.identityFields ?? null;
        // Package IDs of every app, archived ones included, so a re-derived ID never reuses another app's identity: the stored
        // ID and the one a build would use, which a packager derives from the title when none is stored (or always, if it
        // follows the title).
        const takenIds = (platform: string) => {
          const fields = fieldsOf(platform), ids = new Set<string>();
          for (const { manifest } of catalog) {
            if (!manifest) continue;
            const stored = manifest.plugins?.[platform]?.id;
            if (typeof stored === 'string') ids.add(stored.toLowerCase());
            const effective = fields ? packageIdentityOf(manifest, platform, fields).id : undefined;
            if (typeof effective === 'string') ids.add(effective.toLowerCase());
          }
          return ids;
        };
        const copied = await withEmbeddedProjectLock(core, projects, p, async () => {
          if (p.workingRoot) p = await panel.prepareProject(p);
          return duplicateProject(core, projects, p, body.folder!, body.name ?? '', taken, fieldsOf, takenIds);
        });
        log(`[projects] duplicated ${id} as ${copied}`);
        hub.send('projects-changed', {});
        return sendJson(res, 201, await describeProject(projects, await findProject(copied), panel));
      }
      if (p.origin === 'bundled' && rest[0] === 'delete') throw new HttpError(409, 'Embedded projects cannot be deleted; archive instead');
      if (p.origin === 'bundled' && (method === 'PUT' && rest[0] === 'icon' || method === 'DELETE' && rest[0] === 'icon'
        || method === 'POST' && ['open-folder', 'open-manifest'].includes(rest[0]))) {
        panel.assertProjectIdle(p);
        p = await panel.prepareProject(p);
        writeRevision = p.manifestMtimeMs;
        writeManifestRevision = embeddedManifestRevision(p);
      }
      if (p.origin !== 'bundled' && !['GET', 'HEAD', 'OPTIONS'].includes(method)) assertEditableProject(core, projects, p);
      // The app's cursor style and scale: saved when idle; while the app runs, temporary for that run (read live).
      if (method === 'PUT' && rest.length === 1 && rest[0] === 'app-cursor') {
        if (!p.readOnly) assertWritablePath(core, projectWritableRoot(projects, p), path.join(p.dir, projectManifest(p)));
        const saved = await panel.saveAppCursor(p, await readJson<{ cursor?: unknown; cursorScale?: unknown }>(req));
        return sendJson(res, 200, saved);
      }
      // A direct manifest edit; ordinary Render UI edits save in Run settings or change only the active run.
      if (method === 'PUT' && rest.length === 1 && rest[0] === 'app-rendering') {
        const saved = await panel.saveAppRendering(p, await readJson<unknown>(req));
        return sendJson(res, 200, saved);
      }
      let writable = projectWritableRoot(projects, p);
      const checkWriteRevision = async () => {
        if (p.origin === 'bundled') assertEditableProject(core, projects, p);
        const current = p.origin === 'bundled' ? await readProject(p.dir, p.id, p.section) : null;
        if (p.origin === 'bundled' && (!current || embeddedManifestRevision({ ...p, ...current }) !== writeManifestRevision)) throw new HttpError(409, 'Project settings changed; reload before saving', { stale: 'manifest' });
        if ((await fs.stat(path.join(p.dir, projectManifest(p)))).mtimeMs !== writeRevision) throw new ManifestConflictError('Project settings changed; reload before saving');
      };
      if (method === 'GET' && rest.length === 0) return sendJson(res, 200, await describeProject(projects, p, panel));
      // While the app runs, live-capable settings change only that run (never saved); idle edits save through the manifest.
      if (rest[0] === 'runtime-settings' && rest.length === 1 && (method === 'GET' || method === 'PUT')) {
        if (method === 'PUT') {
          // A temporary change for the run named by `run` (its start time). Never saved.
          const body = await readJson<Record<string, unknown>>(req);
          if (Object.keys(body).some(kind => !['run', 'componentSettings', 'rendering', 'cursor', 'appSettings', 'headset'].includes(kind))) throw new HttpError(400, 'Only App, library, Render, cursor and headset pointer settings change at runtime');
          if (!p.manifest) throw new HttpError(409, 'Project manifest unavailable');
          const values = body.componentSettings;
          if (values !== undefined) {
            if (!values || typeof values !== 'object' || Array.isArray(values)) throw new HttpError(400, 'componentSettings must be an object');
            const errors = await projectComponentErrors(core, workspace, projects, { ...p.manifest, componentSettings: values as Manifest['componentSettings'] }, p.manifest);
            if (errors.length) return sendJson(res, 400, { error: 'invalid component settings', fields: errors });
          }
          if (values === undefined && body.rendering === undefined && body.cursor === undefined && body.appSettings === undefined && body.headset === undefined) throw new HttpError(400, 'No setting to change');
          await panel.setRunSettings(p, body.run, body);
        }
        return sendJson(res, 200, panel.runtimeSettings(p.id) ?? {});
      }
      if (method === 'PUT' && rest[0] === 'manifest' && rest.length === 1) {
        const body = await readJson<{ manifest?: Manifest; mtimeMs?: number; revision?: string; confirm?: string[] }>(req);
        if (!body.manifest) throw new HttpError(400, 'manifest missing');
        body.manifest = panel.withoutObsoleteContentChoices(body.manifest);
        const appSettingsChanged = JSON.stringify(p.manifest?.appSettings) !== JSON.stringify(body.manifest.appSettings)
          || JSON.stringify(p.manifest?.appSettingValues) !== JSON.stringify(body.manifest.appSettingValues);
        if (appSettingsChanged) panel.assertProjectIdle(p);
        const componentErrors = await projectComponentErrors(core, workspace, projects, body.manifest, p.manifest);
        if (componentErrors.length) return sendJson(res, 400, { error: 'invalid component settings', fields: componentErrors });
        const publicationErrors = panel.publicationErrors(body.manifest);
        if (publicationErrors.length) return sendJson(res, 400, { error: 'invalid publication settings', fields: publicationErrors });
        const editTime = p.manifestMtimeMs;
        if (p.origin === 'bundled') {
          const legacy = p.readOnly && p.manifest ? await readProjectRunSettings(core, workspace, p) : null;
          if (typeof body.revision !== 'string') throw new HttpError(400, 'The current project manifest revision is required');
          if (body.revision !== embeddedManifestRevision(p, legacy?.revision)) throw new HttpError(409, 'Project settings changed; reload before saving', { stale: 'manifest' });
          const wasRaw = p.readOnly, previousManifest = p.manifest;
          panel.assertProjectIdle(p);
          p = await panel.prepareProject(p);
          // Apply this editor's changes to refreshed defaults, not its whole old manifest.
          if (previousManifest && p.manifest) body.manifest = refreshManifest(previousManifest, body.manifest, p.manifest, p.dir)!;
          if (wasRaw && legacy && p.importedRunRevision !== legacy.revision) throw new HttpError(409, 'Personal settings changed during preparation; reload before saving');
          writeRevision = p.manifestMtimeMs;
          writeManifestRevision = embeddedManifestRevision(p);
          writable = projectWritableRoot(projects, p);
        }
        const before = p.manifest?.publication, after = body.manifest.publication;
        const selectsAnotherPublisher = !!before && !!after && before.publisher !== after.publisher;
        const changesSelectedRoute = !!before && (!after || (!selectsAnotherPublisher && before.slug !== after.slug));
        if (changesSelectedRoute && !body.confirm?.includes('publication-route')) {
          const state = await panel.publicationOf(p.manifest);
          if (state.status?.state !== 'unpublished')
            throw new HttpError(409, 'Changing an active publication route may strand installed packages.', { needsConfirm: 'publication-route', previousUrl: state.status?.selectedUrl });
        }
        try {
          assertEditableProject(core, projects, p);
          assertWritablePath(core, writable, path.join(p.dir, projectManifest(p)));
          if (body.mtimeMs !== undefined && body.mtimeMs !== editTime) throw new ManifestConflictError('Project settings changed; reload before saving');
          const write = () => withEmbeddedProjectLock(core, projects, p, async () => {
            await checkWriteRevision();
            return saveManifest(p.dir, body.manifest!, writeRevision);
          });
          const r = await (appSettingsChanged ? panel.withAppSettingsWrite(p, write) : write());
          if (r.errors.length) return sendJson(res, 400, { error: 'invalid settings', fields: r.errors });
        } catch (e) {
          if (e instanceof ManifestConflictError) throw new HttpError(409, e.message, { stale: 'manifest' });
          throw e;
        }
        log(`[projects] saved ${id}/${MANIFEST}`);
        return sendJson(res, 200, await describeProject(projects, await findProject(id), panel));
      }
      if (rest[0] === 'icon' && rest.length === 1) {
        if (method === 'GET') {
          const file = p.manifest?.icon ? await projectFile(p, p.manifest.icon).catch((error: HttpError) => { if (error.status === 404) return null; throw error; }) : null;
          const png = file ? await fs.readFile(file) : null;
          res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
          res.end(png ?? defaultIcon(256, p.manifest?.iconColor, p.manifest?.iconShape));
          return;
        }
        if (method === 'PUT') {
          const m = usable(p);
          const png = await readBody(req, ICON_LIMIT);
          if (!isPng(png)) throw new HttpError(400, 'the icon must be a PNG');
          const rel = m.icon ?? 'icon.png';
          const file = path.resolve(p.dir, rel);
          if (!isInside(p.dir, rel)) throw new HttpError(400, 'icon path outside the project');
          assertWritablePath(core, writable, file);
          assertWritablePath(core, writable, path.join(p.dir, projectManifest(p)));
          await withEmbeddedProjectLock(core, projects, p, async () => {
            await checkWriteRevision();
            await fs.writeFile(file, png);
            if (!m.icon) await saveManifest(p.dir, { ...m, icon: rel }, writeRevision);
          });
          log(`[projects] icon of ${id} written (${png.length} bytes)`);
          const d = await describeProject(projects, await findProject(id), panel);
          hub.send('project', d);
          return sendJson(res, 200, d);
        }
        if (method === 'DELETE') {
          const m = usable(p);
          if (m.icon) {
            const file = path.resolve(p.dir, m.icon);
            assertWritablePath(core, writable, file);
            assertWritablePath(core, writable, path.join(p.dir, projectManifest(p)));
            const next = { ...m };
            delete next.icon;
            await withEmbeddedProjectLock(core, projects, p, async () => {
              await checkWriteRevision();
              await saveManifest(p.dir, next, writeRevision);
              await fs.unlink(file).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
            });
            log(`[projects] custom icon of ${id} removed`);
          }
          const d = await describeProject(projects, await findProject(id), panel);
          hub.send('project', d);
          return sendJson(res, 200, d);
        }
      }
      const handled = await panel.projectRoute(method, p, rest, req, res, trace);
      if (handled) return;
    }
    if (await panel.route(method, api, req, res)) return;
    throw new HttpError(404, `no route ${method} ${url.pathname}`);
  }

  server = http.createServer((req, res) => {
    const mutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method ?? 'GET') && !/^\/api\/(?:restart|quit)\/?(?:\?|$)/.test(req.url ?? '');
    if (mutation) activeMutations.add(req);
    const localRead = /^\/api\/hands\/correction\/module\//.test(req.url ?? '') || /^\/api\/debug\/overlay(?:\?|$)/.test(req.url ?? '') || req.url === '/api/projects' || /^\/api\/(?:component-settings|app-cursor|headset-pointer|app-rendering|app-settings)(?:\?|$)/.test(req.url ?? '') || /^\/api\/projects\/(?:[^/?]+\/){1,2}icon(?:\?|$)/.test(req.url ?? '')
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
    handlers.set(req, route(req, res).catch((e: unknown) => {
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
      await debugSession.close();
      await debugTools.close();
      await panel.dispose();
      // Other requests, such as a read that waited for a job dispose cancelled, end before close() reports the panel closed.
      await settleHandlers(handlers.keys(), 'Requests in progress');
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
type LaunchOptions = { port: number; open: boolean; repo?: string; workspace?: string; projects?: string; workspaceKind?: WorkspaceKind; developerMode?: boolean; autoRoute?: AutoRouteOptions; shortcutRecovery?: ShortcutRecoveryOptions; browser?: (url: string) => void };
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
  const s = createServer({ port: opts.port, repo: opts.repo, workspace: opts.workspace, projects: selectedProjects, workspaceKind: opts.workspaceKind, developerMode: opts.developerMode, autoRoute: opts.autoRoute });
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
  void adoptCoreIdentities(s.panel, s.hub).catch(error => log(`[publication] core app identities not adopted: ${(error as Error).message}`));
  if (opts.open) browser(url);
  return { result: 'started', server: s };
}

async function launchFront(opts: LaunchOptions) {
  const projects = opts.projects ?? projectsDir(process.env, opts.workspace ?? WORKSPACE);
  const existing = await existingLaunch(opts, projects);
  if (existing) return existing;
  const supervisor = frontSupervisor({ port: opts.port, repo: opts.repo, workspace: opts.workspace, projects, workspaceKind: opts.workspaceKind, developerMode: opts.developerMode, autoRoute: opts.autoRoute });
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
