// Runs app-host for a project (design D4): built mode (--app-dir=<entry>) or dev mode (the
// project's dev server with live reload, --url=http://127.0.0.1:<port>/). Reads the host's
// stdout: "@channel <url>" once, "@status {json}" every second, everything else is the log.
// Stop is always the host's clean exit (taskkill without /F = WM_CLOSE: the display plugin ends its
// session); a forced end is the last resort after 20 s, because it can leave a 3D display in 3D or
// its device in a bad state.
import { spawn, type ChildProcess } from 'node:child_process';
import { compatibleLaunchUrl } from './launch-aliases.ts';
import { randomUUID } from 'node:crypto';
import { previewPageCapture } from './preview-browser.ts';
import type { InputCaptureTargetState } from './capture-targets.ts';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { devCoreLinks } from './core-copies.ts';
import { LineSplitter, stripAnsi } from './jobs.ts';
import { dataDir } from './env.ts';
import { handStatusText } from './plugin-manager.ts';
import { mirrorRuntime, type RuntimeMirror } from './runtime-mirror.ts';
import { checkHandAcquisitionHost, reserveHandAcquisition, type HandAcquisitionReservation } from './hand-acquisition.ts';
import type { RawHandPublicationBroker, RawProducer } from './raw-hand-publications.ts';
import { withoutRawObserverEnvironment } from './raw-hand-socket.ts';
import type { AppliedPauseCommand, AppliedPauseResult, DeliveredAppInputBroker, DeliveredProducer } from './delivered-app-input.ts';
import { DELIVERED_CONTROL_DEADLINE_MS } from './delivered-app-input.ts';
import { ManagedNativeInputRun } from './recorded-input-native.ts';
import { withoutRecordedInputEnvironment } from './recorded-input-socket.ts';
import type { RecordedInputBroker } from './recorded-input.ts';
import { DEBUG_SESSION_ID } from './debug-session.ts';
import { validShortcut } from '../ui/shared/models/shortcut.ts';
import { GOVERNOR_TUNING, type GovernorTuning } from '../ui/shared/models/frame-governor-tuning.ts';
import { HandTimelineStore, handTimelineEnvironment } from './hand-timeline.ts';
import { appSettingsLaunchParameters, closeButtonLaunchParameters, renderingLaunchParameters } from '@app/runtime';
import type { RunMode, HostStatusLine, ForeignHost, RunState, PreviewRequest, RunRequest } from './host-status.ts';
import { hostLaunchArgs, SCREENSHOT_TIMEOUT_MS, PLACEMENT_TIMEOUT_MS, PLACEMENT_MARK, PlacementWait, EXIT_ALREADY_RUNNING, parseHostLine, LaunchWait, FIRST_STATUS_TIMEOUT_MS, PAGE_LOAD_GRACE_MS, hostFailureNote, hostLaunchFailure, pageLoadError, type HostFailureNotes } from './host-status.ts';
import type { AppliedPauseExchange, AppliedPauseRun } from './host-channel.ts';
import { sendSetView, sendSetCameras, sendSetProjection, sendSetPause, SET_APPLIED_PAUSE, APPLIED_PAUSE_STATUS, appliedPauseAuthority, exchangeAppliedPause, confirmGovernorCommand } from './host-channel.ts';
import { devProcessEnvironment, rawObservationLaunch, freePort, closeUntilGone, httpReady, sleep, taskkill, findHosts, processSnapshot, findDescendants, fileTimeOf, endProcessByIdentity, UNBOUND_ROOT } from './host-process.ts';
export * from './host-status.ts';
export * from './host-channel.ts';
export * from './host-process.ts';

const STOP_GRACE_MS = 20_000;
const LOG_KEEP = 500;

interface DevTree { child: ChildProcess; since: bigint; deadline?: number; root: bigint | null; members: Map<number, bigint>; unknown: boolean; ending?: boolean; inflight: Promise<void> | null; next: Promise<void> | null; timer?: ReturnType<typeof setInterval>; look: (fresh?: boolean) => Promise<void> }

export class HostRunner extends EventEmitter {
  private host: ChildProcess | null = null;
  private hostClosed: Promise<void> | null = null;
  private governorPending: ChildProcess | null = null;
  private handReservation: HandAcquisitionReservation | null = null;
  private startEpoch = 0;
  private pauseWork: Promise<void> = Promise.resolve();
  private appliedPauseCalls = 0;
  rawPublications: RawHandPublicationBroker | null = null;
  deliveredInputs: DeliveredAppInputBroker | null = null;
  private deliveredObserver: DeliveredProducer | null = null;
  private appliedPause: AppliedPauseRun | null = null;
  recordedInputs: RecordedInputBroker | null = null;
  private nativeInput: ManagedNativeInputRun | null = null;
  private rawObserver: RawProducer | null = null;
  reserveAcquisition = reserveHandAcquisition;
  placementTimeoutMs = PLACEMENT_TIMEOUT_MS;
  private placement: PlacementWait | null = null;
  /** Running starts at the host's first status line; the launch ends earlier if the host exits, never reports, or Stop comes. */
  firstStatusTimeoutMs = FIRST_STATUS_TIMEOUT_MS;
  private launch: LaunchWait | null = null;
  private notes: HostFailureNotes = {};
  private runningSinceMs: number | null = null;
  /** Why the panel itself ended a running host, shown once the host has exited. */
  private endReason: string | null = null;
  checkAcquisitionHost = checkHandAcquisitionHost;
  private preview: ChildProcess | null = null;
  private previewStopping = false;
  private dev: ChildProcess | null = null;
  private devHeadFile: string | null = null;
  private runtimeMirror: RuntimeMirror | null = null;
  private linkedFolders: string[] = [];
  private log: string[] = [];
  readonly handTimelines = new HandTimelineStore(dataDir, status => this.set({ handTimeline: status }));
  private s: RunState = { projectId: null, mode: null, flat: false, switchable: false, switchView: false, cameraAvailable: false, cameraView: false, phase: 'idle', pid: null, startedMs: null, channelUrl: null, devUrl: null, status: null, last: null, warning: null, foreign: [] };

  private readonly findForeign: typeof findHosts;
  private readonly kill: typeof taskkill;
  private readonly send: typeof sendSetView;
  private readonly sendCameras: typeof sendSetCameras;
  private readonly sendProjection: typeof sendSetProjection;

  /** The process and channel helpers can be replaced in tests. */
  constructor(findForeign = findHosts, kill = taskkill, send = sendSetView, sendCameras = sendSetCameras, sendProjection = sendSetProjection) {
    super();
    this.findForeign = findForeign;
    this.kill = kill;
    this.send = send;
    this.sendCameras = sendCameras;
    this.sendProjection = sendProjection;
  }

  get projectId(): string | null {
    return this.s.phase === 'idle' ? null : this.s.projectId;
  }

  get busy(): boolean {
    return this.s.phase !== 'idle';
  }

  state(): RunState {
    return { ...this.s };
  }
  captureState(): InputCaptureTargetState | null {
    const s=this.s,c=s.capture;if(!c||!s.projectId||s.projectId===DEBUG_SESSION_ID)return null;
    return {targetId:s.projectId,targetEpoch:c.epoch,sessionId:c.epoch,headerId:JSON.stringify([s.projectId,s.startedMs]),kind:'app',...(s.platform?{platform:s.platform}:{}),...(s.projectName?{appName:s.projectName}:{}),running:s.phase==='running'&&(!s.headset||s.headset.frameReady),paused:!!s.paused,pauseKnown:c.pauseKnown!==false,changedAtMs:c.changedAtMs,enabledKinds:[...c.enabledKinds]};
  }

  /** A line from the panel in the run's log, for a run the runner does not itself watch (a headset). */
  note(text: string): void { this.addLog(`[panel] ${text}`); }

  logLines(): string[] {
    return [...this.log];
  }

  /** Empties the kept log (the UI's Clear); new host lines keep arriving. */
  clearLog(): void {
    this.log = [];
  }

  private set(patch: Partial<RunState>): void {
    // A new or ended run is never paused.
    if (patch.phase === 'idle' || patch.phase === 'starting') patch = { ...patch, paused: false };
    if (patch.phase === 'starting' && patch.startedMs != null) patch = { ...patch, headsetLaunchError: undefined };
    if (patch.phase === 'idle') patch = { ...patch, handPresetId: undefined, headset: undefined };
    if(patch.capture&&patch.capture.epoch!==this.s.capture?.epoch)this.pauseWork=Promise.resolve();
    const capture=patch.capture??this.s.capture;
    if(capture&&((patch.phase!==undefined&&patch.phase!==this.s.phase)||(patch.paused!==undefined&&patch.paused!==this.s.paused)||
      (patch.headset!==undefined&&patch.headset.frameReady!==this.s.headset?.frameReady)))patch={...patch,capture:{...capture,changedAtMs:performance.now()}};
    this.s = { ...this.s, ...patch };
    if (typeof patch.paused === 'boolean') this.nativeInput?.setPaused(patch.paused);
    this.emit('state', this.state());
  }

  private addLog(text: string): void {
    text = stripAnsi(text);
    this.log.push(text);
    if (this.log.length > LOG_KEEP) this.log.splice(0, this.log.length - LOG_KEEP);
    this.emit('log', text);
  }

  liveCoreFolders(projectId: string): readonly string[] {
    return this.projectId === projectId && this.s.devUrl && this.dev?.exitCode === null ? this.linkedFolders : [];
  }

  private async startDev(req: PreviewRequest, current = () => true): Promise<string> {
    const check = () => { if (!current()) throw new Error('The launch was stopped'); };
    const warmed = req.headsetDev;
    // Falls back to the ordinary dev script only while no app code has run; after that a failure is shown, not retried.
    if (warmed && req.devHead && await warmed.use(req, req.devHead, current).catch(error => { if (error?.name === 'HeadsetDevActivationError') throw error; return false; })) {
      if (!current()) { warmed.close(); check(); }
      this.dev = warmed.child;
      this.linkedFolders = warmed.linkedFolders;
      this.watchDevOutput(warmed.child);
      req.headsetTiming?.mark('prepared Dev worker activated');
      return this.devReady(req, warmed.child, warmed.url);
    }
    warmed?.close();
    check();
    if (!req.devScript) throw new Error('this project has no dev script');
    const port = await freePort();
    const devUrl = `http://127.0.0.1:${port}/`;
    const env = devProcessEnvironment(req.devEnv, req.devEnvIsolated);
    const core = !req.devEnvIsolated && req.devEnv?.XRB_CORE;
    const links = core ? await devCoreLinks(core, req.projectDir, req.devScript) : [];
    check();
    this.linkedFolders = links.map(link => link.folder);
    if (links.length) {
      for (const link of links) this.addLog(`[panel] live core: using ${link.source} instead of ${link.folder}/ for this run`);
    }
    if (req.controllerAssets) env.XRB_CONTROLLER_ASSETS = req.controllerAssets;
    else delete env.XRB_CONTROLLER_ASSETS;
    if (req.devHead) {
      const head = path.join(dataDir(), `dev-head-${randomUUID()}.html`);
      await fs.writeFile(head, req.devHead);
      if (!current()) { void fs.rm(head, { force: true }); check(); }
      env.XRB_DEV_HEAD = this.devHeadFile = head;
      if (req.headsetCleanup) env.XRB_HEADSET_DEV_BUNDLE = '1';
    }
    if (links.length || req.devHead) {
      env.XRB_DEV_LINKS = JSON.stringify(links);
      env.XRB_DEV_CONFIG = fileURLToPath(new URL('./dev-core.vite.mjs', import.meta.url));
    }
    const config = links.length || req.devHead ? ' --config "%XRB_DEV_CONFIG%"' : '';
    this.addLog(`[panel] starting the dev server: corepack pnpm run ${req.devScript} on ${devUrl}`);
    // cmd /s removes the outer quotes. Preserve the inner quotes around the config path, including spaces.
    this.dev = spawn('cmd.exe', ['/d', '/s', '/c', `"corepack pnpm run ${req.devScript} --host 127.0.0.1 --port ${port} --strictPort${config}"`], {
      cwd: req.projectDir, env, windowsVerbatimArguments: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    const child = this.dev;
    this.watchDevOutput(child);
    const until = Date.now() + 30_000;
    while (!(await httpReady(devUrl))) {
      check();
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`the dev server exited (code ${child.exitCode})`);
      if (Date.now() > until) throw new Error('the dev server did not answer within 30 s');
      await sleep(300);
    }
    check();
    return this.devReady(req, child, devUrl);
  }

  private watchDevOutput(child: ChildProcess): void {
    this.trackDevTree(child);
    child.on('error', () => { if (this.dev === child) this.addLog('[panel] the dev server could not start'); });
    const devOut = new LineSplitter(l => { if (this.dev === child) this.addLog(`[dev] ${l}`); });
    child.stdout!.setEncoding('utf8').on('data', (d: string) => devOut.push(d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => devOut.push(d));
  }

  private devReady(req: PreviewRequest, child: ChildProcess, devUrl: string): string {
    this.set({ devUrl });
    if (req.liveRuntime) {
      // Core runtime edits (UI kit, SDK) reach this dev server live; the mirror ends with the dev server.
      this.addLog(`[panel] live core runtime: ${req.liveRuntime.source} -> ${req.liveRuntime.target}`);
      const mirror = this.runtimeMirror = mirrorRuntime({ ...req.liveRuntime, log: (line) => this.addLog(line) });
      child.once('close', () => { mirror.stop(); if (this.runtimeMirror === mirror) this.runtimeMirror = null; });
    }
    return devUrl;
  }

  /** Starts and owns one standalone browser preview, including its optional dev server. */
  async startPreview(req: PreviewRequest, mode: RunMode, launch: (devUrl: string | null, started: (child: ChildProcess) => void, current: () => boolean) => Promise<ChildProcess>): Promise<void> {
    if (this.busy) throw new Error(`${this.s.projectId} is already running; stop it first`);
    // Preview replacement also retires any native startup still awaiting handoff.
    const epoch = ++this.startEpoch, current = () => this.startEpoch === epoch && !req.launch?.stopped();
    let browser: ChildProcess | null = null;
    // Owned from the moment it exists: Stop ends it even while its screen is still being checked.
    const started = (child: ChildProcess) => {
      if (browser) return;
      if (!child.pid) throw new Error('the preview browser did not start');
      browser = child;
      if (!current()) throw new Error('The launch was stopped');
      req.launch?.enter('window');
      this.preview = child;
      this.previewStopping = false;
      child.on('error', (error) => this.addLog(`[panel] preview browser error: ${error.message}`));
      child.on('close', (code) => {
        req.headsetTiming?.finish?.(!current() || this.previewStopping || this.s.phase === 'stopping' ? 'stopped' : 'failed');
        void this.onPreviewExit(child, code, req.headsetCleanup);
      });
    };
    this.log = [];
    req.headsetTiming?.attach(line => { if (current()) this.note(line); });
    req.headsetTiming?.mark('runner reserved');
    this.set({ platform: req.screenshotPlatform, capture:{epoch:randomUUID(),enabledKinds:[...(req.captureInputKinds??[])],changedAtMs:performance.now()}, projectId: req.projectId, projectName: req.projectName ?? req.projectId, debugLayoutIds: undefined, mode, flat: !!req.flat, switchable: false, switchView: false, cameraAvailable: false, cameraView: false, headset: req.headsetCleanup ? { stage: 'opening', pageLoaded: false, frameReady: false } : undefined, phase: 'starting', pid: null, startedMs: Date.now(), ...(this.handText = null, {}), channelUrl: null, devUrl: null, status: null, warning: null, foreign: [] });
    // After the new run's state: the page empties its log when a run starts, so a notice sent before it would vanish.
    for (const notice of req.notices ?? []) this.addLog(`[panel] ${notice}`);
    try {
      req.headsetPrepare?.(current);
      if (req.headsetAssetsPrepare) req.controllerAssets = await req.headsetAssetsPrepare(current);
      if (!current()) throw new Error('The launch was stopped');
      req.launch?.enter('Dev server');
      const dev = () => this.startDev(req, current);
      const devUrl = mode === 'dev' ? await (req.headsetTiming ? req.headsetTiming.step('Dev server ready', dev) : dev()) : null;
      if (!current()) throw new Error('The launch was stopped');
      req.launch?.enter('start');
      const child = await launch(devUrl, started, current);
      started(child);
      if (!current() || this.preview !== child) throw new Error('The launch was stopped');
      if (mode === 'dev') {
        const dev = this.dev!;
        dev.on('close', (code) => {
          if (this.dev !== dev || this.preview !== child) return;
          this.dev = null;
          this.addLog(`[panel] dev server exited with code ${code}`);
          if (child.pid && child.exitCode === null) void this.kill(child.pid, true);
        });
      }
      this.set({ pid: child.pid, ...(req.headsetCleanup ? {} : { phase: 'running' }) });
    } catch (e) {
      req.headsetTiming?.finish?.(current() ? 'failed' : 'stopped');
      // Stop owns the already registered child. Clearing it here would prevent its close from finishing Stop.
      if (!current()) throw e;
      const owned = browser as ChildProcess | null;
      if (owned && this.preview === owned && !req.headsetCleanup) { this.preview = null; this.previewStopping = false; }
      if (owned?.pid && owned.exitCode === null) await this.kill(owned.pid, true);
      if (req.headsetCleanup && owned && this.preview === owned) await this.onPreviewExit(owned, owned.exitCode, req.headsetCleanup);
      // Stopped meanwhile: what runs now belongs to whoever stopped or replaced this preview.
      if (!current()) throw e;
      this.stopDev();
      this.addLog(`[panel] ${(e as Error).message}`);
      this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId: req.projectId, exitCode: null, endedMs: Date.now(), lines: this.log.slice(-30), forced: false }, warning: (e as Error).message });
      throw e;
    }
  }

  headsetReadiness(child: ChildProcess, headset: NonNullable<RunState['headset']>): void {
    if (this.preview !== child || this.previewStopping || this.s.phase === 'stopping') return;
    const before = this.s.headset;
    if (before?.stage === headset.stage && before.diagnostic === headset.diagnostic && before.pageLoaded === headset.pageLoaded && before.frameReady === headset.frameReady && before.automatic === headset.automatic && before.frameDocument === headset.frameDocument && before.mrFallback === headset.mrFallback && before.vrRecovery === headset.vrRecovery && before.enterBlocked === headset.enterBlocked && before.modeAvailable === headset.modeAvailable && before.modeUnavailableReason === headset.modeUnavailableReason && before.mode?.requestId === headset.mode?.requestId && before.mode?.mode === headset.mode?.mode && before.inputs?.hands === headset.inputs?.hands && before.inputs?.controllers === headset.inputs?.controllers && before.inputs?.tracked === headset.inputs?.tracked && before.frames?.seq === headset.frames?.seq && before.frameDrops?.count === headset.frameDrops?.count) return;
    this.set({ headset, phase: headset.pageLoaded ? 'running' : 'starting' });
  }

  previewFailure(child: ChildProcess, message: string, terminalHeadsetLaunch = false): void {
    if (this.preview === child && this.s.phase !== 'stopping') {
      this.set({ warning: message, ...(terminalHeadsetLaunch ? { headsetLaunchError: message } : {}) });
    }
  }

  private async onPreviewExit(browser: ChildProcess, code: number | null, cleanup?: () => Promise<void>): Promise<void> {
    if (this.preview !== browser) return;
    if (cleanup) {
      if (this.s.phase !== 'stopping') this.set({ phase: 'stopping' });
      await cleanup();
      if (this.preview !== browser) return;
    }
    this.preview = null;
    this.stopDev();
    const projectId = this.s.projectId!;
    const forced = this.previewStopping;
    this.previewStopping = false;
    this.addLog(forced ? '[panel] preview browser stopped' : `[panel] preview browser exited with code ${code}`);
    this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId, exitCode: code, endedMs: Date.now(), lines: this.log.slice(-30), forced } });
  }

  async start(req: RunRequest): Promise<void> {
    if (this.busy) throw new Error(`${this.s.projectId} is already running; stop it first`);
    const epoch = ++this.startEpoch;
    const current = () => { if (epoch !== this.startEpoch || req.launch?.stopped()) throw new Error('The launch was stopped'); };
    let reservation: HandAcquisitionReservation | null = null;
    let reservationClosed: Promise<void> | null = null;
    const closeReservation = () => reservationClosed ??= reservation?.close() ?? Promise.resolve();
    let host: ChildProcess | null = null;
    let closed: Promise<void> | null = null;
    let timelineTicket: string | undefined;
    const placement = this.placement = req.placement ? new PlacementWait(req.placement.label) : null;
    const launch = this.launch = new LaunchWait();
    this.notes = {}; this.runningSinceMs = null; this.endReason = null;
    this.log = [];
    this.set({ platform: req.screenshotPlatform, capture:{epoch:req.handProfileRunId??randomUUID(),enabledKinds:[...(req.captureInputKinds??[])],changedAtMs:performance.now()}, projectId: req.projectId, projectName: req.projectName ?? req.projectId, debugLayoutIds: req.debugLayoutIds, handPresetId: req.handPolicy === 'native' ? req.handPresetId : undefined, mode: req.mode, flat: !!req.flat, switchable: false, switchView: !!req.switchView, cameraAvailable: req.cameraAvailable ?? !!req.cameraView, cameraView: !!req.cameraView, phase: 'starting', pid: null, startedMs: Date.now(), ...(this.handText = null, {}), channelUrl: null, devUrl: null, status: null, warning: null, foreign: [] });
    // After the new run's state: the page empties its log when a run starts, so a notice sent before it would vanish.
    for (const notice of req.notices ?? []) this.addLog(`[panel] ${notice}`);
    try {
      if (req.acquisitionHelper && req.handPolicy === 'native') {
        await this.checkAcquisitionHost(req.hostExe); current();
        reservation = await this.reserveAcquisition(req.acquisitionHelper, `App ${req.projectId}`);
        current(); this.handReservation = reservation;
      }
      const args = [...req.hostArgs, ...hostLaunchArgs(req.hostLaunch), '--status=stdout', '--governor-control=stdin', ...(this.s.cameraAvailable ? ['--camera-view=on', `--camera-stream=${req.cameraView ? 'on' : 'off'}`] : [])];
      if (req.mode === 'dev') {
        req.launch?.enter('Dev server');
        const devUrl = new URL(await this.startDev(req, () => this.startEpoch === epoch && !req.launch?.stopped()));
        if (req.panelUrl) {
          devUrl.searchParams.set('app-panel', req.panelUrl);
          devUrl.searchParams.set('app-project', req.projectId);
        }
        if (req.mouseEnabled !== undefined) devUrl.searchParams.set('app-mouse', req.mouseEnabled ? '1' : '0');
        if (req.cursor) devUrl.searchParams.set('app-cursor', req.cursor);
        if (req.cursorScale !== undefined) devUrl.searchParams.set('app-cursor-scale', String(req.cursorScale));
        for (const [key, value] of renderingLaunchParameters(req.rendering)) devUrl.searchParams.set(key, value);
        for (const [key, value] of appSettingsLaunchParameters(req.appSettings)) devUrl.searchParams.set(key, value);
        for (const [key, value] of closeButtonLaunchParameters(req.closeButton)) devUrl.searchParams.set(key, value);
        if (req.handPolicy) devUrl.searchParams.set('app-hand', req.handPolicy);
        if (req.handProfileRunId) devUrl.searchParams.set('app-hand-profile-run', req.handProfileRunId);
        args.push(`--url=${compatibleLaunchUrl(devUrl).href}`);
      } else {
        await fs.access(path.join(req.entryDir, 'index.html')).catch(() => {
          throw new Error(`${req.entryDir} has no index.html: run Build first`);
        });
        args.push(`--app-dir=${req.entryDir}`);
        if (req.builtUrl) args.push(`--url=${compatibleLaunchUrl(req.builtUrl).href}`);
      }
      current();
      this.addLog(`[panel] ${path.basename(req.hostExe)} ${args.join(' ')}`);
      const { APP_HAND_LEASE_TICKET: _ambientTicket, APP_MONITOR_PLACEMENT: _ambientPlacement, ...hostEnvironment } = withoutRecordedInputEnvironment(withoutRawObserverEnvironment(process.env));
      if (this.rawPublications && rawObservationLaunch(req)) {
        try { this.rawObserver = this.rawPublications.createProducer({ targetId: req.projectId, sessionId: this.s.capture!.epoch, kind: 'app', origin: new URL(req.panelUrl!).origin, sources: req.rawSources! }); }
        catch { /* Optional observation cannot prevent ordinary acquisition. */ }
      }
      if (this.deliveredInputs && req.panelUrl && req.projectId !== DEBUG_SESSION_ID && req.hostArgs.includes('--display=desktop') && req.captureInputKinds?.some(k => k === 'mouse' || k === 'keyboard')) {
        const url = args.filter(a => a.startsWith('--url=')).at(-1)?.slice(6) ?? 'https://app.local/index.html';
        try { this.deliveredObserver = this.deliveredInputs.createProducer({ targetId: req.projectId, runEpoch: this.s.capture!.epoch, surfaceId: req.projectId, url, enabledKinds: req.captureInputKinds, origin: new URL(req.panelUrl).origin, routes: req.deliveredInputRoutes }); }
        catch { this.addLog('[panel] Optional delivered-input observation unavailable'); }
      }
      if (this.recordedInputs && req.recordedInput && req.panelUrl && req.projectId !== DEBUG_SESSION_ID) {
        const url = args.filter(a => a.startsWith('--url=')).at(-1)?.slice(6) ?? 'https://app.local/index.html';
        const label = (req.projectName ?? req.projectId).replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 160).trim() || 'App';
        this.nativeInput = new ManagedNativeInputRun(this.recordedInputs, { origin: new URL(req.panelUrl).origin,
          root: { url, appId: req.projectId, surfaceId: 'native-main', label, enabledKinds: req.recordedInput.enabledKinds }, approveDocument: req.recordedInput.approveDocument });
      }
      // The host keeps its logs and cache in the panel's folder; a packaged app uses its own.
      if (req.handTimeline === true && req.projectId !== DEBUG_SESSION_ID) timelineTicket = this.handTimelines.start(req.projectId);
      req.launch?.enter('start');
      launch.begin(this.firstStatusTimeoutMs);
      host = spawn(req.hostExe, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...handTimelineEnvironment(hostEnvironment, timelineTicket), APP_HOST_DATA_DIR: dataDir(), ...(req.logDir ? { APP_HOST_LOG_DIR: req.logDir } : {}), ...(reservation ? { APP_HAND_LEASE_TICKET: reservation.ticket } : {}), ...(placement ? { APP_MONITOR_PLACEMENT: placement.launch } : {}), ...(this.rawObserver ? { APP_RAW_HAND_OBSERVER: JSON.stringify(this.rawObserver.bootstrap) } : {}), ...(this.nativeInput ? { APP_RECORDED_INPUT: JSON.stringify(this.nativeInput.bootstrap) } : {}), ...(this.deliveredObserver ? { APP_DELIVERED_INPUT: JSON.stringify(this.deliveredObserver.bootstrap) } : {}) } });
      this.host = host;
      req.launch?.enter('ready');
      host.stdin!.on('error', error => this.addLog(`[panel] host control pipe: ${error.message}`));
      const child = host;
      const observation = this.rawObserver, input = this.nativeInput, delivered = this.deliveredObserver;
      placement?.begin(this.placementTimeoutMs);
      const onLine = (line: string) => {
        if (this.host !== child) return;
        const marker = line.indexOf('@delivered ');
        if (marker >= 0) {
          if (marker > 0) this.onHostLine(line.slice(0, marker));
          try { if (line.length - marker > 4096) throw new Error(); delivered?.attach(JSON.parse(line.slice(marker + 11))); if (delivered && this.deliveredObserver === delivered) this.adoptAppliedPause(delivered); }
          catch { delivered?.close('runtime-unsupported'); }
          return;
        }
        const shotAt = line.indexOf('@screenshot ');
        if (shotAt >= 0) {
          if (shotAt > 0) this.onHostLine(line.slice(0, shotAt));
          try { if (line.length - shotAt > 4096) throw new Error(); this.shotAnswered(JSON.parse(line.slice(shotAt + 12))); } catch { /* an unreadable answer ends in the capture's own timeout */ }
          return;
        }
        const inputAt = line.indexOf('@recorded-input ');
        if (inputAt >= 0) {
          if (inputAt > 0) this.onHostLine(line.slice(0, inputAt));
          try { if (line.length - inputAt > 4096) throw new Error(); input?.attach(JSON.parse(line.slice(inputAt + 16))); } catch { input?.close(); }
          return;
        }
        const at = line.indexOf('@rawhands ');
        if (at < 0) { this.onHostLine(line); return; }
        if (at > 0) this.onHostLine(line.slice(0, at));
        try { if (line.length - at > 4096) throw new Error(); observation?.attach(JSON.parse(line.slice(at + 10))); }
        catch { observation?.close('runtime-unsupported'); }
      };
      // Where the window opened is taken from this child's own standard output only, never from a log or error text.
      const out = new LineSplitter(line => {
        const at = placement ? line.indexOf(PLACEMENT_MARK) : -1;
        if (at < 0) { onLine(line); return; }
        if (at > 0) onLine(line.slice(0, at));
        if (this.host === child && epoch === this.startEpoch) placement!.record(line.slice(at + PLACEMENT_MARK.length));
      }), err = new LineSplitter(onLine);
      host.stdout!.setEncoding('utf8').on('data', (d: string) => out.push(d));
      host.stderr!.setEncoding('utf8').on('data', (d: string) => err.push(d));
      host.on('error', (e) => {
        this.addLog(`[panel] cannot start the host: ${e.message}`);
        if (this.host === child) this.notes.spawn = e.message;
        placement?.settle(new Error(`cannot start the host: ${e.message}`));
        launch.settle(new Error(hostLaunchFailure(null, { spawn: e.message })));
      });
      closed = this.hostClosed = new Promise<void>((resolve, reject) => {
        child.once('close', (code) => {
          this.handTimelines.stopped(timelineTicket);
          err.flush();
          this.onHostExit(child, code, out).then((reason) => {
            // The host's own reason for ending the launch is a better one than a missing answer.
            if (reason && epoch === this.startEpoch) { const failure = new Error(reason); placement?.settle(failure); launch.settle(failure); }
            placement?.unconfirmed();
            launch.settle(new Error('the host ended before the app started'));
          }).then(resolve, reject);
        });
      });
      this.set({ pid: host.pid ?? null });
      if (reservation) { if (!host.pid) throw new Error('Native host did not start'); await reservation.handoff(host.pid); current(); }
      // Reservation teardown is part of startup too: a failure must not orphan this child.
      await closeReservation();
      current();
      await Promise.all([launch.done, placement?.done]); current();
      if (this.host === host && host.exitCode === null) { this.set({ phase: 'running' }); this.rawObserver?.running(); }
    } catch (error) {
      // What the host said about its screen explains the end better than what its closing broke.
      const e = placement?.failure ?? error;
      placement?.settle(e as Error); launch.settle(e as Error);
      this.deliveredObserver?.close('source-retired'); this.deliveredObserver = null; this.appliedPause = null;
      this.nativeInput?.close(); this.nativeInput = null;
      this.rawObserver?.close('source-retired'); this.rawObserver = null;
      // Join this launch's child, not whatever a later launch may have installed. A kill
      // request is not proof of exit, including failed spawn and concurrent Stop paths.
      if (host && closed) await this.stopHost(host, closed, STOP_GRACE_MS);
      else this.handTimelines.stopped(timelineTicket);
      if (epoch === this.startEpoch) {
        this.stopDev();
        this.addLog(`[panel] ${(e as Error).message}`);
        this.set({ phase: 'idle', pid: null, channelUrl: null, devUrl: null, last: { projectId: req.projectId, exitCode: host?.exitCode ?? null, endedMs: Date.now(), lines: this.log.slice(-30), forced: host ? this.s.last?.forced ?? false : false }, warning: (e as Error).message });
      }
      throw e;
    } finally {
      if (this.placement === placement) this.placement = null;
      if (this.launch === launch) this.launch = null;
      if (this.handReservation === reservation) this.handReservation = null;
      await closeReservation();
    }
  }

  private onHostLine(line: string): void {
    // A display runtime writes to the same stdout without line locking: a host line can arrive
    // glued to the end of one of its partial lines ("[clien@status {...}"). Split it off.
    const glued = line.search(/@(status|channel) /);
    if (glued > 0) {
      this.onHostLine(line.slice(0, glued));
      this.onHostLine(line.slice(glued));
      return;
    }
    const m = parseHostLine(line);
    if (m.kind === 'channel') this.set({ channelUrl: m.url });
    else if (m.kind === 'status') {
      const status = this.handText ? { ...m.status, handText: this.handText } : m.status;
      this.s = { ...this.s, status };
      this.emit('status', status);
      if (this.launch?.pending) { this.runningSinceMs = Date.now(); this.launch.ready(); }
      // A session makes the view switchable. The run's 2D / Perspective camera value stays what the run started with or
      // was switched to: the display's own stereo state (a 3D display may start mono) never changes that choice.
      const switchable = m.status.session === true;
      if (switchable !== this.s.switchable) this.set({ switchable });
    } else {
      const text = handStatusText(m.text);
      if (text) {
        this.handText = text;
        // Status lines arrive about once a second, but a preparing step can be quiet for longer.
        if (this.s.status) { this.s = { ...this.s, status: { ...this.s.status, handText: text } }; this.emit('status', this.s.status); }
      }
      this.addLog(m.text);
      hostFailureNote(m.text, this.notes);
      const loadError = pageLoadError(m.text);
      if (loadError) this.onPageLoadError(loadError);
    }
  }

  /** A main page that cannot load leaves a black window: the launch ends with that reason while the page is still being requested. */
  private onPageLoadError(text: string): void {
    const reason = `the app's page could not load: ${text}`;
    if (this.launch?.pending) { this.launch.settle(new Error(reason)); return; }
    if (this.s.phase !== 'running' || this.runningSinceMs === null || Date.now() - this.runningSinceMs > PAGE_LOAD_GRACE_MS) return;
    this.endReason = reason;
    this.addLog(`[panel] ${reason}: closing the host`);
    void this.stop().catch(() => {});
  }

  private handText: string | null = null;

  private forced = false;

  /** Resolves with the reason the launch failed when the host ended before its first status line, else null. */
  private async onHostExit(host: ChildProcess, code: number | null, out: LineSplitter): Promise<string | null> {
    out.flush();
    if (this.host !== host) return null;
    this.host = null;
    this.deliveredObserver?.close('source-retired'); this.deliveredObserver = null; this.appliedPause = null;
    this.nativeInput?.close(); this.nativeInput = null;
    this.rawObserver?.close('source-retired'); this.rawObserver = null;
    this.stopDev();
    const projectId = this.s.projectId!;
    const launching = this.launch?.pending === true;
    let warning = this.forced ? 'the host did not exit within 20 s and was ended by force: if the display stays in 3D or does not start next time, replug its USB and power' : this.endReason;
    this.endReason = null;
    let foreign: ForeignHost[] = [];
    let reason: string | null = null;
    if (code === EXIT_ALREADY_RUNNING) foreign = await this.findForeign();
    if (launching) {
      reason = hostLaunchFailure(code, this.notes, foreign.map((f) => `${path.basename(f.exe)} (pid ${f.pid})`).join(', '));
      warning = reason;
    }
    this.addLog(`[panel] host exited with code ${code}`);
    this.set({ phase: 'idle', pid: null, channelUrl: null, devUrl: null, last: { projectId, exitCode: code, endedMs: Date.now(), lines: this.log.slice(-30), forced: this.forced }, warning, foreign });
    this.forced = false;
    this.emit('exit', code);
    return reason;
  }

  private stopDev(): void {
    this.runtimeMirror?.stop(); this.runtimeMirror = null;
    if (this.devHeadFile) { void fs.rm(this.devHeadFile, { force: true }); this.devHeadFile = null; }
    if (this.dev?.pid && this.dev.exitCode === null) {
      const pid = this.dev.pid;
      const kill = this.endDevTree(pid).then(failure => { if (failure) this.devFailures.push(failure); }).finally(() => { this.devKills.delete(kill); });
      this.devKills.add(kill);
    }
    this.dev = null;
  }
  /** Replaceable in tests. */
  devExitConfirmMs = 5_000;
  /**
   * Ends the Dev server: the root through the child handle held, every other member through a handle checked against its first-seen start time. Resolves with what was still running after the bound, or null.
   */
  private async endDevTree(pid: number, rootGone = false): Promise<string | null> {
    const tree = this.devTrees.get(pid);
    // One deadline covers the last read, the kills and the wait for exit, so an inconclusive cleanup is reported instead of piling up.
    const until = Date.now() + this.devExitConfirmMs;
    if (tree) {
      tree.ending = true; tree.deadline = until; clearInterval(tree.timer);
      // A last look while the root still stands sees the whole chain; one that does not answer in time leaves the membership uncertain.
      const looked = await this.within(tree.look(true).then(() => true), until);
      if (!looked) tree.unknown = true;
    }
    // The root is ended through the child handle this runner holds (never by number), so its id cannot have passed to another program.
    const held = !!tree && this.handleHeld(tree);
    let rootOpen = false;
    if (tree && held) {
      const exited = new Promise<boolean>(resolve => tree.child.once('exit', () => resolve(true)));
      let sent = false;
      try { sent = this.endRoot(tree.child); } catch { sent = false; }
      if (!sent || await this.within(exited, until) !== true) rootOpen = true;
    } else if (!tree && !rootGone) rootOpen = true;
    this.devTrees.delete(pid);
    let unverified = false;
    const alive: number[] = [];
    // Known descendants are ended next, each through a handle checked against the start time first seen.
    if (tree) {
      const survivors = await this.endMembers(tree, until);
      if (survivors === null) unverified = true; else alive.push(...survivors);
    }
    // Commands given up at the deadline are still awaited for their own end (each carries a timeout), so none runs on after Stop answers.
    const late = this.abandoned.splice(0);
    if (late.length) await Promise.race([Promise.allSettled(late), sleep(this.devExitConfirmMs)]);
    if (alive.length) return this.unconfirmed(`the Dev server (pid ${alive.join(', ')}) was still running ${this.devExitConfirmMs / 1000} s after it was ended`);
    if (unverified) return this.unconfirmed(`the Dev server's process tree (root ${pid}; the process list could not be read, so its processes could not be confirmed ended)`);
    // A root never seen in a process list has no start time to bind to, so who descends from it cannot be told.
    if (tree && tree.root === null) return this.unconfirmed(`the Dev server's process tree (root ${pid} was never seen in a process list, so which processes are its own is unknown)`);
    if (tree?.unknown) return this.unconfirmed(`the Dev server's process tree (root ${pid}; a look at its processes failed or found one whose parent was gone, so some may not have been found)`);
    if (rootOpen) return this.unconfirmed(`the Dev server (root pid ${pid}) could not be shown ended through its process handle`);
    return null;
  }
  /**
   * Ends the tracked descendants that are still the very processes first seen (same id and start time). Each one is ended through a handle
   * whose start time is checked against the one first seen, and the list is read again before the next, so an id that another program
   * took is never signalled by this path. Returns what still ran at the deadline, or null when the process list could not be read.
   */
  private async endMembers(tree: DevTree, until: number): Promise<number[] | null> {
    const ended = new Set<number>();
    // A command that reaches the budget is ended with it (its own timeout), never left running; no read starts once the budget is spent.
    const read = () => Date.now() >= until ? Promise.resolve(null) : this.within(this.snapshot(this.budget(until)), until);
    let last: number[] | null = null;
    const failed = new Set<number>();
    for (;;) {
      const rows = await read();
      // Out of budget: what the last list showed still running is the answer; with no list at all the tree is unconfirmed.
      if (!rows) return Date.now() >= until ? last : null;
      // Descendants that appeared since the last look are owned too, so a child forked late is ended and waited for like the earlier ones.
      const seen = findDescendants(rows, tree.child.pid!, this.rootBinding(tree, this.handleHeld(tree)), tree.members, tree.since);
      for (const [pid, created] of seen.members) tree.members.set(pid, created);
      if (seen.gaps) tree.unknown = true;
      const live = [...tree.members].filter(([pid, created]) => rows.some(r => r.pid === pid && r.created === created)).map(([pid]) => pid).filter(p => p !== process.pid);
      // A member whose end failed stays a survivor even when a later list no longer shows it.
      const open = [...new Set([...live, ...failed])];
      if (!live.length) return open;
      last = open;
      if (Date.now() >= until) return open;
      const next = live.find(p => !ended.has(p));
      if (next === undefined) { await sleep(100); continue; }
      ended.add(next);
      // Through a handle checked against the start time first seen: a member whose id another program took is never ended, and one that does not answer stays a survivor.
      const outcome = await this.within(this.endProcess(next, tree.members.get(next)!, this.budget(until)), until).catch(() => null);
      if (outcome !== 'ended' && outcome !== 'gone' && outcome !== 'mismatch') failed.add(next);
    }
  }
  private budget(until: number): number { return Math.max(1, until - Date.now()); }
  /** Every command here carries the remaining budget as its own timeout, so it ends by the deadline and its end is what this waits for; the grace only backs up a command that never reports. */
  private commandGraceMs = 1_000;
  private readonly abandoned: Array<Promise<unknown>> = [];
  private async within<T>(work: Promise<T>, until: number): Promise<T | null> {
    const result = await Promise.race([work.then(value => ({ value })), sleep(Math.max(0, until - Date.now()) + this.commandGraceMs).then(() => null)]);
    if (result) return result.value;
    this.abandoned.push(work.catch(() => {}));
    return null;
  }
  /** While this runner holds the root's child handle its id cannot belong to another program; once the handle is gone, only a start time taken while it was held names the root. */
  private handleHeld(tree: DevTree): boolean { return tree.child.exitCode === null && tree.child.signalCode === null; }
  private rootBinding(tree: DevTree, held: boolean): bigint | null { return tree.root ?? (held ? null : UNBOUND_ROOT); }
  private async stillRunning(pids: number[], until = Date.now() + this.devExitConfirmMs): Promise<number[]> {
    let alive = pids.filter(p => this.processAlive(p));
    while (alive.length && Date.now() <= until) { await sleep(50); alive = alive.filter(p => this.processAlive(p)); }
    return alive;
  }
  private unconfirmed(failure: string): string { this.addLog(`[panel] ${failure}`); return failure; }
  /** Replaceable in tests. */
  devClock = () => Date.now();
  snapshot: typeof processSnapshot = processSnapshot;
  endProcess: typeof endProcessByIdentity = endProcessByIdentity;
  /** Ends the Dev root through the child handle this runner holds; replaceable in tests. */
  endRoot: (child: ChildProcess) => boolean = child => child.kill('SIGKILL');
  /** The Dev server's processes seen from the launch on, by root: what Stop must still end after the root itself is gone. */
  private readonly devTrees = new Map<number, DevTree>();
  private trackDevTree(child: ChildProcess): void {
    const root = child.pid;
    if (!root || this.devTrees.has(root)) return;
    const since = fileTimeOf(this.devClock() - 2_000);
    const tree: DevTree = { child, since, root: null, members: new Map(), unknown: false, inflight: null, next: null, look: async () => {} };
    const once = async () => {
      const heldBefore = this.handleHeld(tree);
      // The last look of a retirement runs inside its budget like every other command.
      // Every look carries a timeout no longer than the retirement's, so one still running when Stop comes ends within that bound.
      const rows = await this.snapshot(tree.deadline === undefined ? Math.min(15_000, this.devExitConfirmMs) : this.budget(tree.deadline));
      if (!rows) { tree.unknown = true; return; }
      const seen = findDescendants(rows, root, this.rootBinding(tree, heldBefore && this.handleHeld(tree)), tree.members, since);
      tree.root ??= seen.root;
      if (seen.gaps) tree.unknown = true;
      for (const [pid, created] of seen.members) tree.members.set(pid, created);
      // A successful read never clears a failed one: it cannot show a process that came and went between the two.
    };
    const start = () => {
      // No look starts after the retirement's budget closed.
      if (tree.deadline !== undefined && Date.now() > tree.deadline) return Promise.resolve();
      const p: Promise<void> = once().finally(() => { if (tree.inflight === p) tree.inflight = null; }); tree.inflight = p; return p;
    };
    // Looks are coalesced: at most one runs and one waits, so a slow process list never builds a backlog. A fresh look starts after the one running.
    tree.look = (fresh = false) => {
      if (!tree.inflight) return start();
      if (!fresh) return tree.inflight;
      return tree.next ??= tree.inflight.then(() => { tree.next = null; return start(); });
    };
    this.devTrees.set(root, tree);
    void tree.look();
    tree.timer = setInterval(() => { void tree.look(); }, 1_000);
    tree.timer.unref();
    // The root leaving on its own leaves whatever it started: end those now, and keep the outcome for the next Stop.
    child.once('exit', () => {
      if (this.devTrees.get(root) !== tree || tree.ending) return;
      const kill = this.endDevTree(root, true).then(failure => { if (failure) this.devFailures.push(failure); }).finally(() => { this.devKills.delete(kill); });
      this.devKills.add(kill);
    });
  }
  /** Dev server kills started by `stopDev`; Stop answers only once each has ended, and fails if a process survived. */
  private readonly devKills = new Set<Promise<void>>();
  /** What those kills could not confirm ended, kept after a kill finished until a Stop reported it. */
  private readonly devFailures: string[] = [];

  /** Clean stop; forced only if the host is still there after the grace period. */
  async stop(graceMs = STOP_GRACE_MS): Promise<void> {
    const failures: string[] = [];
    const prefix = 'Stop could not confirm the end of ';
    let other: Error | null = null;
    // The Dev results are drained even when the rest of the shutdown failed: both are reported together.
    try { await this.stopOwned(graceMs); } catch (error) {
      const message = (error as Error)?.message ?? String(error);
      if (message.startsWith(prefix)) failures.push(message.slice(prefix.length)); else other = error instanceof Error ? error : new Error(message);
    }
    while (this.devKills.size) await Promise.allSettled([...this.devKills]);
    failures.push(...this.devFailures.splice(0));
    if (other && !failures.length) throw other;
    if (failures.length) throw new Error(`${other ? `${other.message}; ` : ''}${prefix}${failures.join('; ')}`);
  }
  private async stopOwned(graceMs: number): Promise<void> {
    const epoch = ++this.startEpoch;
    // A late answer from the host can no longer start this run.
    this.placement?.settle(new Error('The launch was stopped')); this.placement = null;
    this.launch?.settle(new Error('The launch was stopped')); this.launch = null;
    // Snapshot the complete owned shutdown transaction before its first await. An old host
    // may exit and a replacement may start while applied lane cleanup is still pending.
    const input = this.nativeInput, observation = this.rawObserver, reservation = this.handReservation;
    const preview = this.preview, host = this.host, closed = this.hostClosed, dev = this.dev, projectId = this.s.projectId!;
    this.nativeInput = null; this.rawObserver = null; this.handReservation = null;
    // Announced before the input cleanup below, which can take seconds: every page shows the run state the panel
    // publishes, and the page that pressed Stop already shows Stopping.
    if (this.s.phase === 'starting' || this.s.phase === 'running') this.set({ phase: 'stopping' });
    this.deliveredObserver?.close('source-retired'); this.deliveredObserver = null; this.appliedPause = null;
    await input?.stop(); // actual cleanup while the old document and live producer still exist
    observation?.close('source-retired');
    await reservation?.close();
    const current = () => this.startEpoch === epoch;
    if (!current()) { if (host && closed) await closed; return; }
    if (preview?.pid) {
      this.previewStopping = true;
      this.set({ phase: 'stopping' });
      const exited = new Promise<void>((resolve) => preview.once('close', () => resolve()));
      await this.kill(preview.pid, true);
      const done = await Promise.race([exited.then(() => true), sleep(Math.min(graceMs, 5_000)).then(() => false)]);
      if (!done && current() && this.preview === preview) {
        this.preview = null;
        this.previewStopping = false;
        this.stopDev();
        this.addLog('[panel] preview browser stopped');
        this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId, exitCode: null, endedMs: Date.now(), lines: this.log.slice(-30), forced: true } });
        // Idle is published for the page, but Stop must not say it succeeded while the browser is still there.
        const alive = await this.stillRunning([preview.pid]);
        if (alive.length) throw new Error(`Stop could not confirm the end of ${this.unconfirmed(`the preview browser (pid ${alive.join(', ')}) was still running ${this.devExitConfirmMs / 1000} s after it was ended`)}`);
        // The browser's own exit registers its profile cleanup: a browser seen dead before that was reported has not handed it over yet.
        if (!await Promise.race([exited.then(() => true), sleep(1_000).then(() => false)])) throw new Error(`Stop could not confirm the end of ${this.unconfirmed('the preview browser (its exit was not reported, so its profile cleanup could not be joined)')}`);
      }
      while (current() && this.preview === preview && this.s.phase !== 'idle') await sleep(20);
      return;
    }
    if (!host?.pid) {
      if (dev?.pid && dev.exitCode === null) {
        this.set({ phase: 'stopping' });
        this.dev = null;
        const survivor = await this.endDevTree(dev.pid);
        if (!current()) return;
        this.addLog('[panel] dev preview stopped');
        this.set({ phase: 'idle', pid: null, devUrl: null, last: { projectId, exitCode: null, endedMs: Date.now(), lines: this.log.slice(-30), forced: false } });
        if (survivor) throw new Error(`Stop could not confirm the end of ${survivor}`);
      } else {
        this.stopDev();
        if (this.s.phase !== 'idle') this.set({ phase: 'idle' });
      }
      return;
    }
    await this.stopHost(host, closed!, graceMs);
  }

  /** Replaceable in tests: whether a process still exists. */
  processAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };

  /** Keep ownership until the designated child's close handler has finished. */
  private async stopHost(host: ChildProcess, closed: Promise<void>, graceMs: number): Promise<void> {
    if (this.host !== host) { await closed; return; }
    this.set({ phase: 'stopping' });
    if (!host.pid || host.exitCode !== null || host.signalCode !== null) { await closed; return; }
    const hidden = host.spawnargs.includes('--background=on') || host.spawnargs.includes('--background=1');
    const done = await closeUntilGone(this.kill, host.pid, hidden, graceMs, closed, () => host.exitCode === null && host.signalCode === null);
    if (!done && this.host === host) {
      this.forced = true;
      this.addLog(`[panel] the host did not exit within ${graceMs / 1000} s: ending it by force`);
      await this.kill(host.pid, true);
    }
    await closed;
  }

  /** Bounded app-shell closure cannot stop a native host or a stale/stopping preview. */
  async closePreview(stop: () => Promise<void> = () => this.stop()): Promise<void> {
    if (!this.preview || this.s.phase !== 'running') throw new Error('no browser preview is running');
    await stop();
  }

  private shots = new Map<string, { resolve(stereo: boolean): void; reject(error: Error): void }>();
  private shotAnswered(answer: { id?: unknown; ok?: unknown; stereo?: unknown }): void {
    const waiting = typeof answer.id === 'string' ? this.shots.get(answer.id) : undefined;
    if (!waiting) return;
    if (answer.ok === true) waiting.resolve(answer.stereo === true);
    else waiting.reject(new Error('The display host could not save its page'));
  }

  /**
   * Has the running display host save its page, as drawn, to `file` as a PNG. Resolves with whether the view was in 3D
   * when it was saved, so a stereo capture keeps both eyes side by side. A host built before this command never answers.
   */
  captureHostPage(file: string, timeoutMs = SCREENSHOT_TIMEOUT_MS): Promise<{ stereo: boolean }> {
    const child = this.host, pipe = child?.stdin;
    if (!child || this.s.phase !== 'running' || !pipe?.writable || typeof this.s.status?.frameGovernor !== 'boolean') return Promise.reject(new Error('The display host is not running'));
    // One line, `c<id>,<path>`: the id comes back in the host's answer, and the path may hold commas.
    if (/[\r\n\0]/.test(file)) return Promise.reject(new Error('The screenshot path is not valid'));
    const id = randomUUID().replaceAll('-', '').slice(0, 12);
    return new Promise((resolve, reject) => {
      const finish = (error?: Error, stereo = false) => {
        clearTimeout(timer); this.shots.delete(id); this.off('state', ended);
        if (error) reject(error); else resolve({ stereo });
      };
      const ended = () => { if (this.host !== child || this.s.phase !== 'running') finish(new Error('The run ended before the screenshot was saved')); };
      const timer = setTimeout(() => finish(new Error('The display host did not answer the screenshot request')), timeoutMs);
      this.shots.set(id, { resolve: stereo => finish(undefined, stereo), reject: error => finish(error) });
      this.on('state', ended);
      pipe.write(`c${id},${file}\n`, error => { if (error) finish(error); });
    });
  }

  /** The running browser preview's page as a PNG, read through the connection its browser was started with. */
  async capturePreviewPage(): Promise<Buffer> {
    const child = this.preview;
    if (!child || this.s.phase !== 'running' || this.s.platform !== 'browser') throw new Error('No browser preview is running');
    const capture = previewPageCapture(child);
    if (!capture) throw new Error('This browser was not started with a screenshot connection. Stop the preview and start it again.');
    return capture();
  }

  /** Publishes the accepted browser projection so the panel follows the live preview, not its launch preference. */
  setPreviewView(flat: boolean): void {
    if (!this.preview || this.s.phase !== 'running') throw new Error('no browser preview is running');
    if (this.s.flat !== flat) this.set({ flat });
  }

  /** Changes the managed mono camera projection and, for a display session, its physical 2D/3D view. */
  async setView(flat: boolean): Promise<void> {
    if (this.s.phase !== 'running' || !this.s.channelUrl) throw new Error('no app is running');
    if (this.s.switchView && !this.s.switchable) throw new Error('this host cannot switch between 2D and 3D: its display has no switchable session');
    await this.sendProjection(this.s.channelUrl, flat);
    if (this.s.switchView) await this.send(this.s.channelUrl, !flat);
    this.addLog(`[panel] asked the host for ${flat ? '2D / Orthographic' : '3D / Perspective'}`);
    this.set({ flat });  // projection applies at once; a switchable host's next status line confirms the view
  }

  /**
   * Has the running host listen for another Debug overlay shortcut. Only a host that reports the shortcut it listens for
   * reads the command: an older one would take the shortcut's digits as frame-governor switches.
   */
  setDebugShortcut(shortcut: string): void {
    const pipe = this.host?.stdin;
    if (this.s.phase !== 'running' || !pipe?.writable || typeof this.s.status?.debugShortcut !== 'string' || !validShortcut(shortcut)) return;
    pipe.write(`k${shortcut}\n`);
    this.addLog(`[panel] asked the host to show the Debug overlay with ${shortcut}`);
  }

  /** A write reaching the pipe does not establish that the browser applied the new limit. */
  setFrameGovernor(projectId: string, runEpoch: string, enabled: boolean): Promise<HostStatusLine> {
    return this.governorCommand(projectId, runEpoch, enabled ? '1' : '0', status => status.frameGovernor === enabled);
  }

  /** Sync render with tracking's steppers for this run only. The host starts again from the full rate, as switching it on does. */
  setFrameGovernorTuning(projectId: string, runEpoch: string, tuning: GovernorTuning): Promise<HostStatusLine> {
    return this.governorCommand(projectId, runEpoch, `t${tuning.frameGovernorMinFps},${tuning.frameGovernorTargetHz},${tuning.frameGovernorStepFps}\n`,
      status => GOVERNOR_TUNING.every(setting => status[setting.key] === tuning[setting.key]), true);
  }

  private async governorCommand(projectId: string, runEpoch: string, command: string, applied: (status: HostStatusLine) => boolean, tuning = false): Promise<HostStatusLine> {
    const child = this.host, pipe = child?.stdin;
    const current = () => child === this.host && this.s.phase === 'running' && this.s.projectId === projectId && this.s.capture?.epoch === runEpoch;
    if (!child || !pipe?.writable || projectId === DEBUG_SESSION_ID || !current() || typeof this.s.status?.frameGovernor !== 'boolean'
      || (tuning && GOVERNOR_TUNING.some(setting => typeof this.s.status![setting.key] !== 'number')))
      throw new Error('Sync render with tracking is unavailable for this run');
    if (this.governorPending === child) throw new Error('A Sync render with tracking change is already pending');
    if (applied(this.s.status)) return this.s.status;
    this.governorPending = child;
    try {
      return await confirmGovernorCommand(this, pipe, command, current, applied);
    } finally {
      if (this.governorPending === child) this.governorPending = null;
    }
  }

  /** Show or hide input debug images during a run without restarting the host. */
  async setCameras(enabled: boolean): Promise<void> {
    if (this.s.phase !== 'running' || !this.s.channelUrl) throw new Error('no app is running');
    if (!this.s.cameraAvailable) throw new Error('this app has no input camera views');
    await this.sendCameras(this.s.channelUrl, enabled);
    this.set({ cameraView: enabled });
  }

  /** The host printed its observer receipt: from now on its document hook owns Pause (the host never sends kPause=1). */
  adoptAppliedPause(producer: DeliveredProducer): void {
    const run: AppliedPauseRun = { producer, authority: appliedPauseAuthority(producer.bootstrap.token), runEpoch: producer.info.runEpoch, documentEpoch: null, sourceEpoch: null, revision: 0, commandId: null, paused: false, pending: null };
    this.appliedPause = run;
    // The document's own in-band record confirms an edge even when the host result is lost or held.
    producer.onControl = event => { if (this.appliedPause === run && event.phase === 'applied') this.settleAppliedPause(run, { kind: 'control', runEpoch: run.runEpoch, phase: 'applied', commandId: event.commandId, revision: event.revision, paused: event.paused, documentEpoch: event.documentEpoch, sequence: event.sequence }); };
  }
  private settleAppliedPause(run: AppliedPauseRun, result: AppliedPauseResult): void {
    const pending = run.pending; if (!pending || this.appliedPause !== run || result.runEpoch !== run.runEpoch) return;
    const own = result.commandId === pending.commandId && result.revision === pending.revision;
    if (result.phase === 'applied' && own && result.paused === pending.paused) { run.revision = pending.revision; run.commandId = pending.commandId; run.paused = pending.paused; }
    else if ((result.phase === 'refused' && own) || (result.phase === 'status' && result.status === 'unknown' && result.commandId === pending.commandId)) {
      // Not applied: the host's own applied state stays authoritative (a refusal consumes no state).
      const applied = result.applied; if (!applied || typeof applied.paused !== 'boolean' || !Number.isSafeInteger(applied.revision)) return;
      run.revision = applied.revision; run.commandId = applied.commandId; run.paused = applied.paused;
    } else return;
    run.pending = null; if (result.phase !== 'status') run.producer.receipt(result);
    this.addLog(`[panel] ${run.paused ? 'paused' : 'resumed'} the app (applied revision ${run.revision})`);
    this.set({ paused: run.paused, ...(this.s.capture ? { capture: { ...this.s.capture, pauseKnown: true, changedAtMs: performance.now() } } : {}) });
  }
  private async reconcileAppliedPause(run: AppliedPauseRun, url: string, exchange: AppliedPauseExchange): Promise<void> {
    const pending = run.pending; if (!pending) return;
    // One status query keyed by the command: never a resend.
    try { this.settleAppliedPause(run, await exchange(url, APPLIED_PAUSE_STATUS, { commandId: pending.commandId, authority: run.authority }, r => r.runEpoch === run.runEpoch && r.commandId === pending.commandId)); } catch { /* still unknown */ }
  }
  private async setAppliedPaused(run: AppliedPauseRun, paused: boolean, exchange: AppliedPauseExchange, epoch: number, url: string): Promise<void> {
    const current = () => this.startEpoch === epoch && this.s.phase === 'running' && this.s.channelUrl === url && this.appliedPause === run;
    if (!current()) throw new Error('Pause target retired');
    if (run.pending) { await this.reconcileAppliedPause(run, url, exchange); if (!current()) throw new Error('Pause target retired'); if (run.pending) throw new Error('Previous Pause application is unverified'); }
    let command: AppliedPauseCommand;
    try { command = run.producer.command(paused); }
    catch (error) {
      if ((error as Error).message === 'control-uncertain') throw new Error('Previous Pause application is unverified');
      // Observation retired (or never registered): the hook still owns Pause, possibly in a newer document. Ask the
      // host which document its hook serves now and the run's applied state; that document's receipts decide.
      let now: AppliedPauseResult | null = null;
      try { now = await exchange(url, APPLIED_PAUSE_STATUS, { authority: run.authority }, r => r.runEpoch === run.runEpoch && r.phase === 'status' && r.status === 'current'); } catch { /* unreachable host */ }
      if (!current()) throw new Error('Pause target retired');
      const applied = now?.applied;
      if (!now || !applied || typeof applied.paused !== 'boolean' || !Number.isSafeInteger(applied.revision)) throw new Error('the host did not report the current Pause state');
      if (!now.documentEpoch || !now.sourceEpoch) throw new Error('the app has no registered document yet');
      run.revision = applied.revision; run.commandId = applied.commandId; run.paused = applied.paused;
      command = { version: 1, runEpoch: run.runEpoch, documentEpoch: now.documentEpoch, sourceEpoch: now.sourceEpoch, commandId: randomUUID(), revision: applied.revision + 1, baseRevision: applied.revision, paused };
    }
    run.documentEpoch = command.documentEpoch; run.sourceEpoch = command.sourceEpoch; run.revision = command.baseRevision; run.pending = command;
    // Uncertainty is published at intent, before anything is sent.
    if (this.s.capture) this.set({ capture: { ...this.s.capture, pauseKnown: false, changedAtMs: performance.now() } });
    let result: AppliedPauseResult | null = null;
    try { result = await exchange(url, SET_APPLIED_PAUSE, { ...command, authority: run.authority }, r => r.runEpoch === run.runEpoch && r.commandId === command.commandId && r.revision === command.revision && (r.phase === 'applied' || r.phase === 'refused')); }
    catch { if (current()) await this.reconcileAppliedPause(run, url, exchange); }
    if (!current()) throw new Error('Pause target retired');
    if (result) this.settleAppliedPause(run, result);
    if (run.pending === command) throw new Error('Pause application was not confirmed');
    // The host result can overtake the document's own in-band record, which the live producer still waits for. Wait for
    // it (bounded by the producer's deadline, which retires the source), so an immediate opposite edge is not refused.
    if (result?.phase === 'applied' && result.sequence !== null && result.sequence !== undefined) {
      const until = performance.now() + DELIVERED_CONTROL_DEADLINE_MS + 100;
      while (run.producer.uncertain && current() && performance.now() < until) await new Promise(r => setTimeout(r, 5));
    }
    if (result?.phase === 'refused') throw new Error(`Pause refused: ${result.reason ?? 'refused'}`);
  }

  /** Pause holds the running app's frame loop; the last frame stays on screen until Resume. */
  async setPaused(paused: boolean, send = sendSetPause, exchange: AppliedPauseExchange = exchangeAppliedPause): Promise<void> {
    if (this.s.phase !== 'running' || !this.s.channelUrl || (this.s.headset && !this.s.headset.frameReady)) throw new Error('no native app is running');
    const epoch=this.startEpoch,url=this.s.channelUrl;
    // One Pause application at a time, as on the legacy path: a second call never interleaves its status query or command
    // with an edge still in flight, so the panel's paused state follows the host's applied order.
    if (this.appliedPause) {
      // Idle: start now, so uncertainty is still published at intent, synchronously with the call. Busy: queue behind.
      const run=this.appliedPause,start=()=>this.setAppliedPaused(run,paused,exchange,epoch,url);
      const work=this.appliedPauseCalls>0?this.pauseWork.catch(()=>{}).then(start):start();
      this.appliedPauseCalls++;const tracked=work.finally(()=>{this.appliedPauseCalls--;});this.pauseWork=tracked;return tracked;
    }
    const current=()=>this.startEpoch===epoch&&this.s.phase==='running'&&this.s.channelUrl===url;
    const work=this.pauseWork.catch(()=>{}).then(async()=>{
      if(!current())throw new Error('Pause target retired');const sentAt=performance.now();
      try{await send(url,paused);}catch(error){if(current()&&this.s.capture)this.set({capture:{...this.s.capture,pauseKnown:false,changedAtMs:sentAt}});throw error;}
      if(!current())throw new Error('Pause target retired');
      this.addLog(`[panel] ${paused ? 'paused' : 'resumed'} the app's frame loop`);
      this.set({paused,...(this.s.capture?{capture:{...this.s.capture,pauseKnown:true,changedAtMs:performance.now()}}:{})});
    });this.pauseWork=work;await work;
  }

  /** Stops a host the panel did not start, the clean way. */
  async stopForeign(pid: number, graceMs = STOP_GRACE_MS): Promise<void> {
    // The same retry-then-forced order as the panel's own host: a hidden or busy host may ignore a close request.
    // The poll stops with the grace, so a process that outlives it (the force kill follows) leaves no timer running.
    let polling = true;
    const exited = (async () => { while (polling && this.processAlive(pid)) await sleep(100); })();
    const gone = await closeUntilGone(this.kill, pid, true, graceMs, exited).finally(() => { polling = false; });
    if (!gone) {
      this.addLog(`[panel] the other host (pid ${pid}) did not exit within ${graceMs / 1000} s: ending it by force`);
      await this.kill(pid, true);
    }
    this.set({ foreign: this.s.foreign.filter((f) => f.pid !== pid) });
  }
}

