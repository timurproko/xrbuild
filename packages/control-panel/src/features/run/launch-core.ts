import { type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appSettingsLaunchParameters, resolveAppSettings, closeButtonLaunchParameters, isCursorScale, renderingLaunchParameters, resolveCursorStyle } from '@app/runtime';
import { renderForRuntime } from '../../../ui/shared/models/render-settings.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { projectPath } from '../../embedded-projects.ts';
import { embeddedProjectEnvironment, withEmbeddedProjectLock } from '../../embedded-project-state.ts';
import { effectiveProjectOutput } from '../../embedded-project-output.ts';
import { DebugTools } from '../../debug-tools.ts';
import { stageControllerModels } from '../../controller-models.ts';
import { preparedFolder } from '@xr-build/pc-checks/preparation';
import { type PreparationRequest } from '../../preparations.ts';
import { type ServiceReadiness } from '../../service-artifacts.ts';
import { requireProjectOutput, projectPreviewRoute, type ProjectOutput } from '../../project-build.ts';
import { handPolicyDocument, type XrInputs } from '../../hand-policy-document.ts';
import { controllerMappingDocument, stampedControllerMapping, type StampedControllerMapping } from '../../controller-mapping-document.ts';
import { type LaunchState } from '../../launch-blockers.ts';
import { appLogDir, log } from '../../env.ts';
import { headsetPreviewHead } from '../../headset-startup.ts';
import { HeadsetError, type HeadsetConnection } from '../../headset-adb.ts';
import { HeadsetRunTiming, headsetStep } from '../../headset-run-timing.ts';
import { resolvedHostFreshness, listProviders } from '../../host-build.ts';
import { DesktopSetup } from '../../desktop-setup.ts';
import { type RawSource } from '../../raw-hand-publications.ts';
import { nativeInputKinds } from '../../recorded-input-policy.ts';
import { HostRunner, type RunMode } from '../../host-runner.ts';
import { HttpError } from '../../http.ts';
import type { DeliveryNeeds } from '../rebuild/contracts.ts';
import type { PackagingDeliveryInputs } from '../packaging/contracts.ts';
import { JobRunner, type Job, type JobContext } from '../../jobs.ts';
import { type RoleSelection } from '../../packagers.ts';
import { resolveRun } from '../../../ui/shared/models/run-resolver.ts';
import { discoverHandProviders, handProviderKey, type HandProviderKey } from '../../hand-providers.ts';
import { compatibleLaunchUrl } from '../../launch-aliases.ts';
import { LiveHands } from '../../hands-live.ts';
import { RunHandsDelivery } from './hands-delivery.ts';
import { LaunchDescription, declaresMicrophone } from './launch-description.ts';
import { HandCorrectionArtifacts } from '../../hand-correction-artifacts.ts';
import { discoverHandMeshPlugins, type HandMeshRegistry } from '../../hand-mesh-plugins.ts';
import { HandMeshRun } from '../../hand-mesh-run.ts';
import { HandMeshRetirement } from '../../hand-mesh-retirement.ts';
import { type HandsState } from '../../hands-state.ts';
import { buildTargetOf, defaultEntry, selectionOf, type Manifest, type Project } from '../../projects.ts';
import { listMonitors } from '../../monitors.ts';
import { RunSettings } from '../../run-settings-api.ts';
import { launchPreviewBrowser, type PreviewRequester } from '../../preview-browser.ts';
import type { MonitorPlacement } from '../../run-local-bindings.ts';
import { type AdmittedRunSettings, type RunOperation } from '../../run-operation-snapshot.ts';
import type { DeliveryAdmission } from '../publishing/contracts.ts';
import type { PreviewBuiltDocument, PreviewScope, RunAdmission, RunOptions, WarmHeadset } from './contracts.ts';
import { type Launch, type LaunchSequence, LaunchStopped } from './launch-sequence.ts';

const BUILTIN_PROVIDERS = new Set(['desktop', 'none', 'mouse', 'keyboard', 'replay', 'simulated']);

/** What the launch core reads and drives on the Panel. Values are read when used, so a test that replaces a Panel member is still seen. */
export interface RunLaunchPorts<Precheck = unknown> {
  readonly repo: string;
  readonly workspace: string;
  readonly projects: string;
  readonly panelUrl: string | null;
  readonly runner: HostRunner;
  readonly jobs: JobRunner;
  readonly launchDescription: LaunchDescription;
  readonly runHandsDelivery: RunHandsDelivery;
  readonly runSettings: RunSettings;
  readonly correctionArtifacts: HandCorrectionArtifacts;
  readonly debugTools: DebugTools;
  readonly desktopSetup: DesktopSetup;
  readonly meshRetirement: HandMeshRetirement;
  readonly headsetCleanup: Promise<void>;
  readonly retryHeadsetTab: (() => Promise<unknown>) | null;
  activeRun: { projectId: string; manifest: Manifest } | null;
  previewProjection: (PreviewScope & { handPolicy: 'off' | 'webxr'; headset?: { inputs: XrInputs; controllers: StampedControllerMapping | null }; builtDocument?: PreviewBuiltDocument }) | null;
  activeHandSource: HandProviderKey | null;
  activeHandPresetId: string;
  nativeHandPolicy: 'off' | 'native' | null;
  meshStatus: string;
  meshRun: HandMeshRun | null;
  controllerAssets: { route: string; folder: string } | null;
  controllerAssetsPreparing: Promise<string> | null;
  readonly launches: LaunchSequence;
  nativeProviders: typeof listProviders;
  launchBrowser: typeof launchPreviewBrowser;
  monitors: typeof listMonitors;
  admitDelivery: (p: Project, operation: 'publish' | 'build' | 'export' | 'headset-run', input: RunAdmission) => Promise<Pick<DeliveryAdmission, 'controllers'>>;
  admitLaunch: (p: Project, operation: RunOperation, input: RunAdmission) => Promise<AdmittedRunSettings>;
  applyMeshChoice: (state: Pick<HandsState, 'raw' | 'revision'>, registry: HandMeshRegistry) => boolean;
  cancellableLaunch: <T>(ctx: JobContext, owner: Launch, launch: () => Promise<T>) => Promise<T>;
  checkHeadsetForRun: (connection: HeadsetConnection, current: () => boolean, timing?: HeadsetRunTiming, warm?: WarmHeadset, allowConnect?: boolean) => Promise<Precheck>;
  clearHeadsetWarm: () => void;
  admittedSelection: (settings: AdmittedRunSettings) => PackagingDeliveryInputs['selection'];
  deliverySelection: (m: Manifest, settings: AdmittedRunSettings) => PackagingDeliveryInputs['selection'];
  editableManifest: (p: Project) => Manifest;
  endRun: () => void;
  ensureBrowserBuild: (p: Project, m: Manifest, ctx: JobContext) => Promise<void>;
  ensureDevInstalled: () => Promise<void>;
  ensureEffectiveDevInstalled: (p: Project) => Promise<void>;
  entryOf: (p: Project, m: Manifest) => string;
  hostArgs: (p: Project, m: Manifest, desktop: { fullscreen: boolean; monitor?: MonitorPlacement } | undefined, selection: RoleSelection, versionFrom?: string) => Promise<string[]>;
  liveRuntime: (p: Project) => Promise<{ source: string; target: string } | undefined>;
  appEnv: () => Record<string, string>;
  markWarmActivity: (kind: string) => void;
  missingPlugins: (names: string[]) => Promise<string[]>;
  openOnHeadset: (connection: HeadsetConnection, address: string, ports: number[], started: (child: ChildProcess) => void, current: () => boolean, timing?: HeadsetRunTiming, checked?: Promise<Precheck>, warm?: WarmHeadset) => Promise<ChildProcess>;
  preparationNeeded: (request: PreparationRequest<DeliveryNeeds>) => Promise<boolean>;
  prepareCatalogIcons: (p: Project, ctx?: JobContext) => Promise<void>;
  prepareProject: (p: Project) => Promise<Project>;
  refuseCaptureConflict: () => void;
  refuseExpiredTestLaunch?: () => void;
  refuseDuringUpdate: () => void;
  refuseIfBusy: (id: string) => void;
  refuseIfLaunchBlocked: (p: Project, state: LaunchState) => void;
  requirePlatform: (platform: string) => Promise<void>;
  retireHeadsetWarm: (warm: WarmHeadset) => void;
  startJob: (...args: Parameters<JobRunner['start']>) => Job;
  stopMesh: () => Promise<unknown>;
  synchronizePluginServices: (force?: boolean, readiness?: Promise<ServiceReadiness>, timing?: HeadsetRunTiming) => Promise<void>;
  /** Ends when the plugin scan running now ends; a launch stopped during its update waits for it. */
  pluginScanSettled: () => Promise<void>;
  takeHeadsetWarm: (project: string, mode: RunMode, connection: HeadsetConnection) => WarmHeadset | undefined;
  testLaunchOwner: () => object | undefined;
  waitForPluginChange: (limitMs?: number, changing?: () => boolean) => Promise<void>;
  webBuild: (p: Project, timing?: HeadsetRunTiming) => Job;
  headsetRuntimeRoot: () => string;
}

/** A test's own launch attempt: cancelled before the runner is reserved, it never starts; once reserved, only the owned stop ends it. */
export interface LaunchAttempt { cancelled: boolean; reserved: boolean }

/** Starts a browser preview, a headset run and a native Run: their admission, preparation and host start. */
export class RunLaunch<Precheck = unknown> {
  private readonly ports: RunLaunchPorts<Precheck>;
  constructor(ports: RunLaunchPorts<Precheck>) { this.ports = ports; }

  /** Starts one panel-owned standalone WebXR browser preview and returns its app URL. A caller that did not take the lock at the door takes it here. */
  async preview(p: Project, mode: RunMode, token: string, options: RunAdmission & { clientPort: PreviewRequester; connection?: HeadsetConnection; timing?: HeadsetRunTiming; preflightChecked?: boolean; servicesChecked?: boolean; warmed?: WarmHeadset; launch?: Launch; attempt?: LaunchAttempt; testEnvironment?: 'color' | import('@app/runtime/core').EnvironmentPresetId }, prepared?: JobContext): Promise<string | Job> {
    const launch = options.launch ?? this.ports.launches.begin(p.id, options.connection ? 'Headset' : 'Browser');
    try { return await this.startPreview(p, mode, token, { ...options, launch }, prepared); }
    catch (error) { if (!options.launch) launch.fail(error); throw error; }
    finally { if (!options.launch) launch.settle(); }
  }
  async startPreview(p: Project, mode: RunMode, token: string, options: RunAdmission & { clientPort: PreviewRequester; connection?: HeadsetConnection; timing?: HeadsetRunTiming; preflightChecked?: boolean; servicesChecked?: boolean; warmed?: WarmHeadset; launch: Launch; attempt?: LaunchAttempt; testEnvironment?: 'color' | import('@app/runtime/core').EnvironmentPresetId }, prepared?: JobContext): Promise<string | Job> {
    const h = this.ports, { launch } = options;
    // A headset run is a preview whose page opens in Quest Browser instead of a window on this PC.
    const { connection, timing } = options, settings = await launch.guard(h.admitLaunch(p, connection ? 'headset-run' : 'browser-preview', options)), next = { clientPort: options.clientPort, settings, connection, timing, launch, attempt: options.attempt, testEnvironment: options.testEnvironment };
    if (!prepared && !options.preflightChecked && await launch.guard(headsetStep(timing, 'preview prerequisites', () => h.preparationNeeded({ action: 'browser' }))))
      return launch.handOver(h.startJob('preview-run', p.id, `Prepare and run: ${p.manifest?.name ?? p.id}`, ctx => h.cancellableLaunch(ctx, launch, launch.captured(async () => ({ url: await this.preview(p, mode, token, next, ctx) })))));
    if (mode === 'dev' && !p.manifest?.scripts?.dev) throw new HttpError(409, `${p.id} has no dev script`);
    launch.enter('admission');
    await launch.guard(headsetStep(timing, 'wait for plugin changes', () => h.waitForPluginChange()));
    if (!options.servicesChecked) {
      // It can replace the running services, so it is not raced against Stop: the launch goes on after it only if Stop did not come.
      await launch.join(headsetStep(timing, 'synchronize plugin services', () => h.synchronizePluginServices(true, undefined, timing)), h.pluginScanSettled);
    }
    h.refuseIfLaunchBlocked(p, h.launchDescription.launchState());
    h.refuseDuringUpdate();
    if (p.readOnly && !prepared) h.refuseIfBusy(p.id);
    h.refuseCaptureConflict();
    launch.enter('prepare'); h.markWarmActivity('preview-prepare'); launch.holdPreparing();
    let warm: WarmHeadset | undefined;
    try {
      warm = connection ? options.warmed ?? h.takeHeadsetWarm(p.id, mode, connection) : (h.clearHeadsetWarm(), undefined);
      const lockAt = performance.now();
      return await withEmbeddedProjectLock(h.repo, h.projects, p, async () => {
        launch.throwIfStopped();
        timing?.mark('preview project lock', lockAt);
        const effective = mode === 'dev' || p.workingRoot ? await headsetStep(timing, 'app working copy', () => h.prepareProject(p)) : p;
        await headsetStep(timing, 'catalog preparation', () => h.prepareCatalogIcons(effective, prepared));
        launch.throwIfStopped();
        return this.preparePreview(effective, mode, settings, token, options.clientPort, launch, connection, timing, warm, options.attempt, options.testEnvironment);
      }, release => h.launchDescription.holdProjectRun(release));
    }
    finally { if (warm && !options.warmed) h.retireHeadsetWarm(warm); }
  }
  async preparePreview(p: Project, mode: RunMode, settings: AdmittedRunSettings, token: string, clientPort: PreviewRequester, launch: Launch, connection?: HeadsetConnection, timing?: HeadsetRunTiming, warm?: WarmHeadset, attempt?: LaunchAttempt, testEnvironment?: 'color' | import('@app/runtime/core').EnvironmentPresetId): Promise<string> {
    const h = this.ports;
    const m = await headsetStep(timing, 'launch manifest', () => h.launchDescription.launchManifest(p, settings)), projection = settings.flat ? 'orthographic' : 'perspective', { fullscreen } = settings, placement = settings.bindings.monitor ?? { kind: 'primary' };
    if (p.readOnly && mode !== 'built') throw new HttpError(409, 'Embedded working sources are not prepared');
    const bundledOutput = await headsetStep<(ProjectOutput & { entry: string }) | null>(timing, 'resolve preview output', () => p.workingRoot && mode === 'built' ? effectiveProjectOutput(h.repo, h.workspace, p) : p.readOnly ? requireProjectOutput(h.repo, h.workspace, p) : null);
    if (!p.readOnly && mode === 'dev') h.editableManifest(p);
    if (buildTargetOf(m) !== 'webxr' || (!connection && selectionOf(m).platform)) throw new HttpError(409, `${p.id} is not a standalone WebXR preview`);
    if (!h.panelUrl) throw new HttpError(500, 'the panel preview address is unavailable');
    if (mode === 'dev') {
      await headsetStep(timing, 'Dev dependencies', () => p.workingRoot ? h.ensureEffectiveDevInstalled(p) : h.ensureDevInstalled());
    }
    const route = projectPreviewRoute(p, bundledOutput ?? undefined);
    if (h.runner.busy) throw new HttpError(409, 'stop the running app first');
    // The app's own cursor style and scale (Runtime > Mouse); unset, the runtime defaults.
    const cursor = resolveCursorStyle(m.cursor), cursorScale = isCursorScale(m.cursorScale) ? m.cursorScale : undefined;
    const session = randomUUID();
    await headsetStep(timing, 'recheck Run capabilities', () => h.runSettings.recheck(settings));
    // A headset takes its own WebXR hands and the controller bindings its Run values carry, as a publication does.
    const delivered = await headsetStep(timing, 'resolve preview inputs', () => h.deliverySelection(m, settings));
    // Input changes while a headset Run plays, so a Run always stamps the WebXR hand policy and prepares the hand correction,
    // whatever Input was saved; the page gates hands and controllers from the live value. Build and Publish keep the saved Input.
    const selection = connection ? { ...delivered, handPolicy: 'webxr' as const } : delivered;
    const controllers = connection ? (await headsetStep(timing, 'resolve controller mapping', () => h.admitDelivery(p, 'headset-run', { settings }))).controllers : null;
    timing?.mark('preview settings checked');
    const headset = connection && selection.headsetInputs ? { inputs: { ...selection.headsetInputs, live: true, ...(testEnvironment ? { testEnvironment } : {}) }, controllers: controllers ? stampedControllerMapping(controllers) : null } : undefined;
    const testOwner = !connection ? h.testLaunchOwner() : undefined;
    const builtDocument = (headset || testOwner) && mode === 'built' ? { project: p, entry: bundledOutput?.entry ?? await projectPath(p, m.entry ?? defaultEntry(m.kind)), timing, testOwner } : undefined;
    const mouseEnabled = selection.inputs.includes('mouse');
    h.activeHandSource = selection.handSource;
    // Settings/provider reads yielded: another request may have reserved the runner meanwhile.
    if (h.runner.busy) throw new HttpError(409, 'stop the running app first');
    if (attempt?.cancelled) throw new LaunchStopped('The launch was cancelled before it started.');
    h.activeRun = { projectId: p.id, manifest: m };
    h.previewProjection = { route, token, session, fullscreen, projection,
      projectId: p.id, handPolicy: selection.handPolicy === 'off' ? 'off' : 'webxr', headset, builtDocument };
    h.activeHandPresetId = selection.handPresetId;
    let href = '';
    let checked: ReturnType<RunLaunchPorts<Precheck>['checkHeadsetForRun']> | undefined;
    try {
      // Preparing the correction is awaited inside the same unwind as the launch: a rejection (or a Stop during it) retires what was published above.
      const previewHands = new LiveHands(selection.handProfile!, selection.handRevision, session);
      previewHands.envelope.correction = selection.handPolicy === 'off' ? null : await h.correctionArtifacts.prepare(h.repo, h.workspace, selection.handCorrection, session, selection.handSource ? handProviderKey(selection.handSource) : 'webxr', new URL(h.panelUrl!).origin);
      launch.throwIfStopped();
      if (attempt?.cancelled) throw new LaunchStopped('The launch was cancelled before it started.');
      h.runHandsDelivery.setLiveHands(previewHands, selection.handPostprocessing,
        { projectId: p.id, projectName: m.name, presetId: selection.handPresetId, presetName: selection.handPresetName }, selection.handCorrection);
      const open = async (address: string, started: (child: ChildProcess) => void, launchCurrent: () => boolean) => {
        const monitors = () => h.monitors();
        if (placement.kind === 'primary') return h.launchBrowser(address, clientPort, placement, fullscreen, { started, current: launchCurrent, monitors, summarized: true, log: line => log(`[panel] ${line}`) });
        // A chosen screen: the window opens on an empty page and gets the app's address only once it is proven to be there.
        const hold = new URL('/pages/preview-hold.html', h.panelUrl!);
        hold.searchParams.set('token', token);
        hold.searchParams.set('session', session);
        const child = await h.launchBrowser(hold.href, clientPort, placement, fullscreen, { started, current: launchCurrent, monitors, summarized: true, label: settings.bindings.monitorLabel, log: line => log(`[panel] ${line}`) });
        const current = h.previewProjection;
        if (current?.token !== token || current.session !== session) throw new Error('The launch was stopped');
        current.release = address;
        return child;
      };
      const liveRuntime = await h.liveRuntime(p);
      launch.throwIfStopped();
      h.refuseExpiredTestLaunch?.();
      // The reservation is the runner call itself: nothing awaits between this mark and it.
      if (attempt?.cancelled) throw new LaunchStopped('The launch was cancelled before it started.');
      // Only from here is the runner this launch's own: a Jobs Cancel before it ends this launch alone, never the whole panel's Stop.
      launch.startedRunner = true;
      if (attempt) attempt.reserved = true;
      await h.runner.startPreview({ launch: launch.progress, screenshotPlatform: connection ? 'headset' : 'browser', captureInputKinds:[...new Set([...(selection.inputs??[]).filter(n=>n!=='none'),...(selection.handPolicy==='off'?[]:['webxr-hands'])])], projectId: p.id, projectName: m.name, ...(settings.notices.length ? { notices: [...settings.notices] } : {}), projectDir: p.dir, devScript: m.scripts?.dev, devEnv: embeddedProjectEnvironment(h.repo, h.projects, p) ?? h.appEnv(), devEnvIsolated: !!p.workingRoot, liveRuntime, flat: settings.flat,
        ...(headset ? { ...(testEnvironment && testEnvironment !== 'color' ? { environmentAssets: path.join(preparedFolder(h.workspace), 'environment-assets') } : {}), headsetTiming: timing, headsetCleanup: () => h.headsetCleanup,
          // Wi-Fi connect can restart adbd on first setup. Only read-only cable checks run ahead of Vite.
          headsetDev: warm?.dev,
          // A Run can turn Controllers on while it plays, so the model files are staged whatever Input it started with.
          headsetAssetsPrepare: headset.inputs.controllers || headset.inputs.live ? (current: () => boolean) => {
            const pending = (async () => {
              const root = path.join(h.headsetRuntimeRoot(), 'controller-run'); await fs.mkdir(root, { recursive: true });
              const folder = await fs.mkdtemp(path.join(root, 'run-'));
              try {
                await stageControllerModels(folder, { repo: h.repo });
                if (!current() || h.previewProjection?.session !== session) throw new Error('The launch was stopped');
                h.controllerAssets = { route, folder };
                return folder;
              } catch (error) { await fs.rm(folder, { recursive: true, force: true, maxRetries: 3 }); throw error; }
            })();
            h.controllerAssetsPreparing = pending;
            void pending.finally(() => { if (h.controllerAssetsPreparing === pending) h.controllerAssetsPreparing = null; }).catch(() => {});
            return pending;
          } : undefined,
          headsetPrepare: connection && mode === 'dev' && !h.retryHeadsetTab && (connection === 'cable' || warm?.transport) ? current => {
            checked = h.checkHeadsetForRun(connection, current, timing, warm, connection === 'cable');
            void checked.catch(() => {}); // observed by launch, or abandoned if Vite fails/Stop wins
          } : undefined,
          devHead: headsetPreviewHead(true) + handPolicyDocument('', selection.handPolicy, selection.handProfile, false, true, headset.inputs) + (headset.controllers ? controllerMappingDocument('', headset.controllers) : '') } : {}) }, mode, async (devUrl, started, current) => {
        const url = devUrl ? new URL(devUrl) : new URL(route, h.panelUrl!);
        if (devUrl) url.searchParams.set('app-resume', '1');
        url.searchParams.set('app-preview-token', token);
        url.searchParams.set('app-preview-panel', new URL(h.panelUrl!).origin);
        url.searchParams.set('app-panel', h.panelUrl!);
        url.searchParams.set('app-project', p.id);
        url.searchParams.set('app-hand-project', p.id);
        url.searchParams.set('app-camera', projection);
        url.searchParams.set('app-mouse', mouseEnabled ? '1' : '0');
        url.searchParams.set('app-hand', selection.handPolicy);
        url.searchParams.set('app-cursor', cursor);
        if (cursorScale !== undefined) url.searchParams.set('app-cursor-scale', String(cursorScale));
        for (const [key, value] of renderingLaunchParameters(renderForRuntime(m))) url.searchParams.set(key, value);
        for (const [key, value] of appSettingsLaunchParameters(resolveAppSettings(m.appSettings, m.appSettingValues))) url.searchParams.set(key, value);
        url.searchParams.set('app-preview-session', session);
        url.searchParams.set('app-preview-fullscreen', fullscreen ? '1' : '0');
        url.searchParams.set('app-preview-route', route);
        href = compatibleLaunchUrl(url).href;
        h.refuseExpiredTestLaunch?.();
        if (connection) return h.openOnHeadset(connection, href, [Number(new URL(h.panelUrl!).port), ...(devUrl ? [Number(new URL(devUrl).port)] : [])], started, current, timing, checked, warm);
        if (!devUrl) return open(href, started, current);
        const wrapper = new URL('/pages/fullscreen-preview.html', h.panelUrl!);
        // The dev URL already contains percent-encoded settings. Keep it out of the wrapper's HTTP request line.
        wrapper.hash = href;
        wrapper.searchParams.set('route', route);
        wrapper.searchParams.set('token', token);
        wrapper.searchParams.set('session', session);
        // The wrapper frames the app on its own dev origin and lets only that origin ask for the microphone.
        if (declaresMicrophone(m)) wrapper.searchParams.set('microphone', '1');
        return open(wrapper.href, started, current);
      });
    } catch (e) {
      h.correctionArtifacts.retire(session);
      if (h.previewProjection?.token === token && h.previewProjection.session === session) h.endRun();
      // A cancel that won before the runner was reserved outranks whatever the held preparation or read then returned.
      if (launch.stopped) throw new LaunchStopped();
      if (attempt?.cancelled && !launch.startedRunner) throw new LaunchStopped('The launch was cancelled before it started.');
      throw e instanceof HttpError ? e : new HttpError(e instanceof HeadsetError ? 409 : 400, (e as Error).message);
    }
    return href;
  }
  /** flat: Orthographic managed camera; non-desktop displays also start mono and may switch live. */
  async run(p: Project, mode: RunMode, options: RunOptions = {}, prepared?: JobContext): Promise<void | Job> {
    const launch = options.launch ?? this.ports.launches.begin(p.id, 'Desktop');
    try { return await this.startRun(p, mode, { ...options, launch }, prepared); }
    catch (error) { if (!options.launch) launch.fail(error); throw error; }
    finally { if (!options.launch) launch.settle(); }
  }
  async startRun(p: Project, mode: RunMode, options: RunOptions & { launch: Launch }, prepared?: JobContext): Promise<void | Job> {
    const h = this.ports, { launch } = options;
    launch.enter('admission');
    const settings = await launch.guard(h.admitLaunch(p, 'native-run', options)), next = { ...options, settings };
    if (!prepared && await launch.guard(h.preparationNeeded({ action: 'run', native: true }))) {
      if (await launch.guard(h.desktopSetup.isBusy())) throw new HttpError(409, 'Wait for desktop setup to finish before running.');
      return launch.handOver(h.startJob('run', p.id, `Prepare and run: ${p.manifest?.name ?? p.id}`, ctx => h.cancellableLaunch(ctx, launch, launch.captured(async () => {
        await this.run(p, mode, next, ctx);
        return { launched: true };
      }))));
    }
    if (mode === 'dev' && !p.manifest?.scripts?.dev) throw new HttpError(409, `${p.id} has no dev script`);
    await launch.guard(h.waitForPluginChange());
    await launch.join(h.synchronizePluginServices(true), h.pluginScanSettled);
    const desktopSetupBusy = await launch.guard(h.desktopSetup.isBusy());
    h.refuseIfLaunchBlocked(p, h.launchDescription.launchState());
    if (h.jobs.active().some(job => job.kind === 'host-rebuild')) throw new HttpError(409, 'wait for the native rebuild to finish before running');
    if (h.jobs.active().some(job => job.kind === 'update')) throw new HttpError(409, 'wait for the update to finish before running');
    if (h.jobs.active().some(job => job.kind === 'desktop-setup') || desktopSetupBusy) throw new HttpError(409, 'wait for desktop setup to finish before running');
    if (p.readOnly && !prepared) h.refuseIfBusy(p.id);
    h.refuseCaptureConflict();
    h.clearHeadsetWarm();
    launch.enter('prepare'); h.markWarmActivity('native-prepare'); launch.holdPreparing();
    await withEmbeddedProjectLock(h.repo, h.projects, p, async () => {
      // Custom arguments run from editable sources, even when starting from a shipped build. Dev already needs those sources.
      const useWorkingSources = p.readOnly && !!p.manifest?.host?.args?.length;
      if (mode === 'dev' || p.workingRoot || useWorkingSources) p = await h.prepareProject(p);
      if (mode === 'built' && useWorkingSources) {
        launch.enter('build');
        if (prepared) await h.ensureBrowserBuild(p, h.editableManifest(p), prepared);
        else {
          const done = await launch.build(() => h.webBuild(p));
          if (done.state === 'failed') throw new HttpError(409, done.error ?? 'Project build failed');
        }
      }
      await h.prepareCatalogIcons(p, prepared);
      launch.throwIfStopped();
      await this.runNative(p, mode, next);
    }, release => h.launchDescription.holdProjectRun(release));
  }
  async runNative(p: Project, mode: RunMode, { settings, launch, cameraView = false, handTimeline = false, hostLaunch, versionFrom, videoEyeMarker }: RunOptions & { settings: AdmittedRunSettings; launch: Launch }): Promise<void> {
    const h = this.ports;
    const m = await h.launchDescription.launchManifest(p, settings), { flat } = settings;
    if (p.readOnly && mode !== 'built') throw new HttpError(409, 'Embedded working sources are not prepared');
    const bundledOutput = p.workingRoot && mode === 'built' ? await effectiveProjectOutput(h.repo, h.workspace, p) : p.readOnly ? await requireProjectOutput(h.repo, h.workspace, p) : null;
    if (!p.readOnly && mode === 'dev') h.editableManifest(p);
    if (buildTargetOf(m) === 'webxr') throw new HttpError(409, `${p.id} is a WebXR headset app: open it in a browser, or build a package for the headset`);
    const fresh = await resolvedHostFreshness(h.repo, h.workspace);
    if (!fresh.exists) throw new HttpError(409, fresh.hostProblem ?? 'app-host.exe is not built: rebuild the host first');
    if (h.runner.busy) throw new HttpError(409, `${h.runner.projectId} is running: stop it first`);
    launch.startedRunner = true;
    await h.runSettings.recheck(settings);
    const selection: PackagingDeliveryInputs['selection'] & { handProfileRun?: RoleSelection['handProfileRun'] } = h.admittedSelection(settings);
    await h.requirePlatform(selection.platform);
    const runtime = resolveRun({ operation: 'host-runtime', backend: 'native', display: selection.display, flat });
    const debug = settings.debug && h.debugTools.managedConfig(settings.debug, settings.debug.preset, h.panelUrl ?? 'http://127.0.0.1:5180/');
    h.activeHandSource = selection.handSource;
    const chosen = [...selection.inputs ?? [], selection.display, selection.platform].filter((n) => n && !BUILTIN_PROVIDERS.has(n));
    const missing = await h.missingPlugins(chosen);
    if (missing.length) throw new HttpError(409, `plugin ${missing.join(', ')} is not built in the workspace: rebuild the host first`, { needsRebuild: true });
    if (mode === 'dev') {
      if (p.workingRoot) await h.ensureEffectiveDevInstalled(p); else await h.ensureDevInstalled();
    }
    const attemptedAt = Date.now();
    // The app's own cursor style and scale (Runtime > Mouse); unset, the runtime defaults.
    const cursor = resolveCursorStyle(m.cursor), cursorScale = isCursorScale(m.cursorScale) ? m.cursorScale : undefined;
    h.activeRun = { projectId: p.id, manifest: m };
    h.nativeHandPolicy = selection.handPolicy === 'off' ? 'off' : 'native';
    h.activeHandPresetId = selection.handPresetId;
    const nativeHands = new LiveHands(selection.handProfile!, selection.handRevision);
    try {
      nativeHands.envelope.correction = selection.handPolicy === 'off' ? null : await h.correctionArtifacts.prepare(h.repo, h.workspace, selection.handCorrection, nativeHands.envelope.runId, selection.handSource ? handProviderKey(selection.handSource) : 'native', new URL(h.panelUrl!).origin);
      launch.throwIfStopped();
    } catch (error) {
      // Nothing is installed yet, so only the published run state and any staged artifact need retiring.
      h.correctionArtifacts.retire(nativeHands.envelope.runId);
      if (h.activeRun?.manifest === m) h.endRun();
      if (launch.stopped) throw new LaunchStopped();
      throw error;
    }
    h.runHandsDelivery.setLiveHands(nativeHands, selection.handPostprocessing,
      { projectId: p.id, projectName: m.name, presetId: selection.handPresetId, presetName: selection.handPresetName }, selection.handCorrection);
    selection.handProfileRun = nativeHands.envelope;
    h.meshStatus = 'None';
    let meshRuntime: import('@app/runtime/core').MeshRuntime | null = null;
    if (selection.handPolicy !== 'off') {
      try {
        const state = { raw: { postprocessing: selection.handPostprocessing }, revision: selection.handRevision };
        const registry = await discoverHandMeshPlugins(h.repo, h.workspace);
        const run = new HandMeshRun(() => ['https://app.local', ...(h.panelUrl ? [new URL(h.panelUrl).origin] : []), ...(h.runner.state().devUrl ? [new URL(h.runner.state().devUrl!).origin] : [])], status => { if (h.meshRun === run) h.meshStatus = status; }, { supervisor: path.join(path.dirname(fresh.exe), 'xrb-mesh-supervisor.exe'), beforeProcessor: () => h.meshRetirement.drain() });
        h.meshRun = run; h.meshStatus = 'Starting';
        meshRuntime = await run.start(null, {}, state.revision);
        h.applyMeshChoice(state, registry);
      } catch (error) { h.meshStatus = `Skeleton fallback: ${(error as Error).message}`; await h.stopMesh(); }
    }
    const nativeSelection = { ...selection, ...(debug ? { debug } : {}), ...(meshRuntime ? { handMeshRuntime: meshRuntime } : {}) };
    let rawSources: RawSource[] = [];
    if (selection.handPolicy === 'native') {
      try {
        const registry = await discoverHandProviders(h.repo, h.workspace, h.nativeProviders);
        rawSources = (selection.inputs ?? []).filter(name => !['none', 'mouse', 'keyboard'].includes(name)).map(runtimeName => {
          const rows = registry.providers.filter(row => row.available && row.runtimeName === runtimeName);
          if (rows.length !== 1) throw new Error('Unresolved raw source');
          const row = rows[0]; return { owner: row.owner, id: row.id, runtimeName, label: row.label, version: row.version };
        });
      } catch { /* Missing optional source proof leaves observation unavailable, never substitutes a provider. */ }
    }
    try {
      const liveRuntime = await h.liveRuntime(p), hostArguments = [`--title=${m.name}`, `--camera-projection=${runtime.cameraProjection}`, ...(await h.hostArgs(p, m, { fullscreen: settings.fullscreen, monitor: settings.bindings.monitor }, nativeSelection, versionFrom)), ...(runtime.view ? [`--view=${runtime.view}`] : [])];
      const request: Parameters<RunLaunchPorts['runner']['start']>[0] = {
        launch: launch.progress, screenshotPlatform: selection.platform ? 'station' : 'desktop',
        projectId: p.id, projectName: m.name, logDir: appLogDir(h.workspace, p.id), ...(settings.notices.length ? { notices: [...settings.notices] } : {}), mode, debugLayoutIds: [...settings.debug?.layoutIds ?? []], handTimeline, hostLaunch, hostExe: fresh.exe, projectDir: p.dir, entryDir: bundledOutput?.entry ?? h.entryOf(p, m),
        acquisitionHelper: selection.handPolicy === 'native' ? path.join(path.dirname(fresh.exe), 'xrb-acquisition.exe') : undefined,
        rawSources,
        recordedInput: { enabledKinds: nativeInputKinds(selection.inputs ?? [], selection.handPolicy === 'native'), approveDocument: (url, root) => h.launchDescription.nativeRecordedDocument(url, root) },
        captureInputKinds:[...new Set((selection.inputs??[]).filter(n=>n!=='none').map(n=>rawSources?.some(s=>s.runtimeName===n)?'hands':n))],
        builtUrl: mode === 'built' && h.panelUrl
          ? compatibleLaunchUrl(`https://app.local/index.html?app-panel=${encodeURIComponent(h.panelUrl)}&app-project=${encodeURIComponent(p.id)}&app-mouse=${selection.inputs?.includes('mouse') ? '1' : '0'}&app-cursor=${cursor}${cursorScale !== undefined ? `&app-cursor-scale=${cursorScale}` : ''}${renderingLaunchParameters(renderForRuntime(m)).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('')}${appSettingsLaunchParameters(resolveAppSettings(m.appSettings, m.appSettingValues)).map(([key, value]) => `&${key}=${encodeURIComponent(value)}`).join('')}${closeButtonLaunchParameters(m.closeButton).map(([key, value]) => `&${key}=${value}`).join('')}&app-hand=${selection.handPolicy}&app-hand-profile-run=${nativeHands.envelope.runId}${videoEyeMarker && selection.platform ? `&app-video-eye-marker=${nativeHands.envelope.runId}` : ''}`).href : undefined,
        devScript: m.scripts?.dev, devEnv: embeddedProjectEnvironment(h.repo, h.projects, p) ?? h.appEnv(), devEnvIsolated: !!p.workingRoot, liveRuntime, panelUrl: h.panelUrl ?? undefined, mouseEnabled: selection.inputs?.includes('mouse') ?? true, handPolicy: selection.handPolicy, handPresetId: selection.handPresetId, handProfileRunId: nativeHands.envelope.runId, cursor, cursorScale, appSettings: resolveAppSettings(m.appSettings, m.appSettingValues), rendering: renderForRuntime(m), ...(typeof m.closeButton === 'boolean' ? { closeButton: m.closeButton } : {}), flat, switchView: runtime.external, cameraView,
        cameraAvailable: (selection.inputs ?? []).some((name) => !BUILTIN_PROVIDERS.has(name)),
        hostArgs: hostArguments,
        ...(settings.bindings.monitor?.kind === 'bound' ? { placement: { label: settings.bindings.monitorLabel } } : {}),
      };
      launch.throwIfStopped();
      h.refuseExpiredTestLaunch?.();
      await h.runner.start(request);
      // start() includes dev-server preparation; sidecar readiness must not start the SDK deadline.
      h.meshRun?.appStarted();
    } catch (e) {
      if (!h.activeRun || h.activeRun.manifest === m) { h.endRun(); await h.stopMesh(); }
      const last = h.runner.state().last;
      const output = last?.projectId === p.id && last.endedMs >= attemptedAt ? last.lines : null;
      if (launch.stopped) throw new LaunchStopped();
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, (e as Error).message, output?.length ? output.join('\n') : undefined);
    }
  }
}
