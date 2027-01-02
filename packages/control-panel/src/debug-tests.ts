import fs from 'node:fs';
import { clientPortOf } from './client-port.ts';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import type { Job } from './jobs.ts';
import type { PackagerSetupStatus, PackagerSetupStep } from '../ui/shared/models/package-setup.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { catalog, executeCheck, playClock, until, familyOf, headsetPackageIdentity, prerequisitesFor, wifiOnly, type CheckIO, type PlayClock, type Finding, type TestWait } from '@xr-build/pc-checks/engine';
import { HttpError, readJson, sendJson } from './http.ts';
import { runtimeBlock } from '../ui/shared/models/runtime-block.ts';
import { brokenResult, missingResult, shareReading, stageOf } from './debug-test-readings.ts';
import { BuildNeeds, type BuildPorts } from './debug-test-builds.ts';
import { QUEST_ROWS, TestPreparation, type Prepared, type PreparationPorts, type PreparationSelection } from './debug-test-preparation.ts';
import { TestArchive } from './debug-test-archive.ts';
import { diagnosticLog, diagnosticText } from './debug-test-diagnostics.ts';
import { plainDirectoryParents, type ExclusiveLock } from './private-storage.ts';
import type { CheckItem, CheckRun, CheckSelection, StepOutcome, TestPrerequisite, TestPrerequisites } from '../ui/shared/models/debug-tests.ts';

const exec = promisify(execFile);
const choices: CheckItem[] = catalog();
/** Whether the count the window shows is still `wait`, which a test ending that wait early takes away. */
const sameWait = (shown: TestWait | undefined, wait: TestWait) => shown?.until === wait.until && shown.then === wait.then;
const picker = `Add-Type -AssemblyName System.Windows.Forms
$owner=New-Object System.Windows.Forms.Form; $owner.TopMost=$true; $owner.ShowInTaskbar=$false; $owner.Opacity=0
$d=New-Object System.Windows.Forms.OpenFileDialog; $d.Filter='Windows application (*.exe)|*.exe'; $d.CheckFileExists=$true
try { $owner.Show(); $owner.Activate(); if ($d.ShowDialog($owner) -eq 'OK') { [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Write($d.FileName) } } finally { $d.Dispose(); $owner.Dispose() }`;

type SetupIdentity = Readonly<Record<string, string>>;
/** XR Build Dev on the Quest connected by USB, as Headset reads it: null while no Quest answers there. */
export type RuntimeState = { installed: boolean; outdated?: boolean; termsUrl?: string; reason?: string; unverified?: true } | null | 'checking';
/** The Quest connection as the Headset status shows it: `tools` is the adb the panel reaches the Quest through. */
export type HeadsetState = { tools: boolean; runtime: RuntimeState };
/**
 * What the panel installs for a test before Play. Without it, a test lists no prerequisites: tests that run checks with
 * stub ports start straight away.
 */
type StartedJob = Omit<Job, 'lines'>;
type PrerequisitePorts = {
  /** Headset setup's rows; with an app identity, also that app's signing. `fresh` reads them again rather than reuse an answer. */
  setup(identity?: SetupIdentity, fresh?: boolean): Promise<PackagerSetupStatus>;
  install(identity: SetupIdentity | undefined, step: string, acceptTerms: boolean): Promise<StartedJob>;
  /** The Quest over the cable, or over Wi-Fi for a step that runs over Wi-Fi alone. */
  headset(connection?: 'cable' | 'wifi'): Promise<HeadsetState>;
  /** How many Hands presets are saved besides the default one, for a test that runs the app with two of them. */
  presets?(): Promise<number>;
  /** Installs XR Build Dev on the Quest; `update` replaces an older copy first. */
  installRuntime(acceptTerms: boolean, update: boolean, connection?: 'cable' | 'wifi'): Promise<StartedJob>;
  /** The job once it ended. */
  wait(job: StartedJob): Promise<StartedJob>;
};
const RUNTIME = 'xr-build-dev', ADB = 'platform-tools', PRESETS = 'hands-presets', RECORDING = 'camera-recording';
const RUNTIME_LABEL = 'XR Build Dev on the Quest', ADB_LABEL = 'Android platform-tools (adb)', PRESETS_LABEL = 'At least two saved Hands presets', RECORDING_LABEL = 'Camera recording';
/** A preparation row's button, as Play's refusal names it. */
const VERBS = { build: 'Build', prepare: 'Prepare', install: 'Install', verify: 'Verify', setup: 'Set up' } as const;
/** A failure's first line in a few words, with folder paths reduced to their last name. */
export const shortReason = (text: string) => {
  const line = (text.split(/\r?\n/).find(part => part.trim()) ?? '').trim().replace(/(?:[A-Za-z]:)?[\\/](?:[^\s'"`\\/]+[\\/])+([^\\/\s'"`]+)/g, '$1');
  return (line.length > 120 ? `${line.slice(0, 119)}…` : line) || 'Install failed.';
};
const setupItem = ({ id, label, state, detail, installable, termsUrl, update }: PackagerSetupStep): TestPrerequisite => state === 'ready' ? { id, label, state }
  : { id, label, state, ...(detail && (update || !installable || state === 'blocked') ? { detail: update ? 'Needs update' : detail } : {}),
    ...(installable ? { installable } : {}), ...(termsUrl ? { termsUrl } : {}), ...(update ? { update } : {}) };
type Ports = { playMs?: number; /** The panel's app run as the Apps page reads it, for the test's status word and dot. */ appRun?(): NonNullable<CheckRun['appRun']>; prerequisites?: PrerequisitePorts;
  /** What a test copies, builds, installs or verifies before Play, as Prerequisites rows; only with `prerequisites`. */ preparation?: PreparationPorts; /** Where a test's builds are read; without it, a test lists none. */ builds?: BuildPorts; core: string; port: number; archive: TestArchive; busy(): boolean; changed(run: string): void; log(text: string): void; available(): Promise<boolean>;
  /** Holds the host for a test; `browser` is where its Browser launches open. */ hold(browser?: string | null): () => void;
  /** Ends and awaits anything the running test started that still writes to its result, such as a video probe. */ settle?(signal: AbortSignal): Promise<{ lines: string[]; unconfirmed: boolean }>;
  /** The program holding the connection from a client port, or null when it cannot be read. */ requester?(clientPort: number): Promise<string | null>;
  /** The panel's Output lines since a time, for the report of a headset run. */ outputLines?(since: number): { at: number; line: string }[];
  /** Ends a capture still recording when the run ends. */ endCaptures?(signal: AbortSignal): Promise<void> };
export class DebugTests {
  private readonly ports: Ports;
  private active: CheckRun | null = null;
  launchSignal?: AbortSignal;
  /** The Play clock's cleanup cutoff, handed to what a test's requests start, so nothing they started sends to a device after it. */
  launchCutoff?: AbortSignal;
  /** Headset setup's rows as its last read named them, for the names a page draws before its first read. */
  private setupNames: { id: string; label: string }[] | null = null;
  private cancel: AbortController | null = null;
  private leaseHeader: string | null = null;
  ownsRequest(req: IncomingMessage) { return !!this.leaseHeader && this.leaseHeader === req.headers['x-xrb-check-session']; }
  /** A fresh private folder in the running test's own result, for the media the test keeps. */
  async reserveMedia(label: string) {
    if (!this.active) throw new Error('The diagnostic run ended before the media folder was reserved.');
    return this.ports.archive.mediaFolder(this.active, label);
  }
  async reserveCopy(directory: string) {
    if (!this.active) throw new Error('The diagnostic run ended before the copy was reserved.');
    await this.ports.archive.reserveCopy(this.active,directory);
  }
  private respond: ((answer: string) => void) | null = null;
  private next: AbortController | null = null;
  /** The install running from Prerequisites, and each item's last failed install, by item id. */
  private installing: string | null = null;
  private readonly failures = new Map<string, string>();
  private selectedExe: { file: string; id: string; size: number; mtime: number } | null = null;
  private work: Promise<void> | null = null;
  private pending = false;
  private closing = false;
  private recovered: Promise<void> | null = null;
  private saveError: string | null = null;
  private note: ((kind: string) => void) | null = null;
  private readonly runCheck: typeof executeCheck;
  private readonly builds: BuildNeeds | null;
  private readonly preparation: TestPreparation | null;
  constructor(ports: Ports, runCheck = executeCheck) { this.ports = ports; this.runCheck = runCheck; this.builds = ports.builds ? new BuildNeeds(ports.builds) : null; this.preparation = ports.prerequisites && ports.preparation ? new TestPreparation(ports.preparation) : null; }
  async close() { this.closing = true; this.cancel?.abort(); await this.work; }
  private async pick() {
    if (process.platform !== 'win32') throw new HttpError(409, 'Choose an installed application on Windows.');
    const result = await exec('powershell.exe', ['-NoProfile','-NonInteractive','-STA','-Command',picker], { windowsHide: true, timeout: 120000, maxBuffer: 32768 }).catch(error => {
      if (error.killed) throw new HttpError(409, 'File selection timed out. Choose the installed app again.');
      throw error;
    });
    const file = result.stdout.trim();
    if (!file) throw new HttpError(409, 'No application selected.');
    if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.exe') throw new HttpError(400, 'Choose an installed .exe.');
    await plainDirectoryParents(path.dirname(file));
    const stat = await fs.promises.lstat(file);
    if (!stat.isFile() || stat.nlink !== 1) throw new HttpError(400, 'Choose a regular installed executable.');
    this.selectedExe = { file, id: randomUUID(), size: stat.size, mtime: stat.mtimeMs };
    return this.exeChoice();
  }
  private exeChoice() { return this.selectedExe ? { id: this.selectedExe.id, name: path.basename(this.selectedExe.file) } : null; }
  private async start(body: Record<string, unknown>, play: PlayClock, started: number, clientPort?: number) {
    const { check, part, platform, app } = body, spec = choices.find(c => c.id === check);
    if (!spec || typeof part !== 'string' || part !== 'all' && !spec.parts.some(p => p.id === part) || typeof platform !== 'string' || !spec.platforms.includes(platform) || typeof app !== 'string' || app.length > 200) throw new HttpError(400, 'Choose a compatible test, part and platform.');
    const exe = spec.id === 'installed-package' && body.exe === this.selectedExe?.id ? this.selectedExe : null;
    if (spec.id === 'installed-package' && !exe) throw new HttpError(400, 'Choose the installed Windows application first.');
    if (spec.id !== 'installed-package' && !['record','turn','tune'].includes(familyOf(spec.id)) && !app) throw new HttpError(400, 'Choose a workspace app.');
    if (this.active || this.pending || this.closing || this.ports.busy()) throw new HttpError(409, 'Stop the existing run before starting a test.');
    if (this.installing) throw new HttpError(409, 'Wait for the install under Prerequisites to finish.');
    this.pending = true;
    let lease: ExclusiveLock | null = null, release: (() => void) | undefined;
    // The check asks for its launches from the panel's own process, so a Browser launch opens in the browser this test was
    // started from. It is read now, while this request still holds its connection.
    const browser = clientPort && this.ports.requester ? this.ports.requester(clientPort).catch(() => null) : Promise.resolve(null);
    try {
      // Everything the test needs installed or built is ready before it starts, read again now; its window never installs,
      // rebuilds, updates or asks for a license.
      const ready = await until(play.work, () => this.prerequisites(spec.id, platform, part, true, app))
        .catch(error => { if (!play.work.aborted) throw error; return null; });
      const unmet = ready?.items.find(item => item.state !== 'ready');
      if (unmet) throw new HttpError(409, unmet.state === 'blocked' && unmet.detail ? `${unmet.label} is not ready: ${unmet.detail}.`
        : `${unmet.label} is not ready. ${unmet.fix === 'rebuild' ? 'Rebuild' : unmet.fix === 'update' ? 'Update' : unmet.verb ? VERBS[unmet.verb] : 'Install'} it under Prerequisites.`);
      if (exe) {
        const stat = await until(play.save, () => fs.promises.lstat(exe.file));
        if (!stat.isFile() || stat.size !== exe.size || stat.mtimeMs !== exe.mtime) throw new HttpError(409, 'The installed app changed. Choose it again.');
      }
      const opening = this.ports.archive.lock();
      lease = await until(play.save, () => opening).catch(error => { void opening.then(lock => lock.release()).catch(() => {}); throw error; });
      const recovery = this.ports.archive.recover();
      try { await until(play.save, () => recovery); }
      catch (error) { const held = lease; lease = null; void recovery.finally(() => held.release()).catch(() => {}); throw error; }
      let build = 'unavailable';
      try { if (!play.work.aborted) build = (await exec('git',['-C',this.ports.core,'rev-parse','HEAD'],{ encoding:'utf8', windowsHide:true, signal:play.work, timeout:3000 })).stdout.trim(); } catch { /* An installed distribution need not contain Git metadata. */ }
      const requester = await until(play.work, () => browser).catch(() => null);
      play.save.throwIfAborted();
      if (this.closing || this.ports.busy()) throw new HttpError(409, 'Another run started before this test.');
      release = this.ports.hold(requester);
      const selection: CheckSelection = { check: spec.id, part, platform, app };
      const run: CheckRun = { ...selection, appLabel:exe ? path.basename(exe.file) : !app ? 'Cameras' : undefined, id: randomUUID(), build, start: started, status:'Running', outcome:'running', current:null, completed:[], prompt:null, instruction:'Starting the test.', attempt:1, files:[], shareableLog:true };
      await until(play.save, () => this.ports.archive.begin(run, play.save));
      const cancel = new AbortController(); this.active = run; this.cancel = cancel; this.leaseHeader = randomUUID(); this.saveError = null;
      this.launchSignal = AbortSignal.any([cancel.signal, play.work]); this.launchCutoff = play.cleanup;
      this.work = this.execute(run, exe?.file ?? null, cancel.signal, play).catch(error => { this.recovered = null; this.saveError = 'Could not save the finalized report.'; this.ports.log(`${this.saveError} ${(error as Error).message}`); }).finally(async () => {
        this.respond = null; this.next = null; this.leaseHeader = null; this.launchSignal = undefined; this.launchCutoff = undefined; this.cancel = null; this.active = null;
        try { await lease!.release(); } finally { release!(); this.ports.changed(run.id); }
      });
      return run;
    } catch (error) { await lease?.release(); release?.(); throw error; }
    finally { this.pending = false; }
  }
  /**
   * The items the chosen test, platform and part need installed or built, each with its state, as Prerequisites lists
   * them. `fresh` reads every build again rather than use a recent answer.
   */
  private async prerequisites(check: string, platform: string, part: string, fresh = false, app = '', running = false): Promise<TestPrerequisites> {
    const port = this.ports.prerequisites, needs = prerequisitesFor(check, platform, part), groups = port ? needs : [], wifi = wifiOnly(check, part);
    // During a run the read asks whether a tool went missing since Play, which no kept answer can tell.
    const rows = async (identity?: SetupIdentity) => (await port!.setup(identity, running).catch(() => null))?.steps ?? [];
    // Each read is independent of the others, so they run at once: the page waits for the slowest, not for their sum.
    const [prepared, setup, headset, built, presets, recording] = await Promise.all([
      this.preparation ? this.preparation.rows(this.selectionOf(check, platform, part, app), fresh, running) : [],
      port && groups.includes('headset-setup') ? rows(headsetPackageIdentity) : null,
      port && (groups.includes('adb') || groups.includes('xr-build-dev')) ? port.headset(wifi ? 'wifi' : 'cable').catch(() => null) : null,
      this.builds ? this.builds.rows(needs, check, part, fresh) : [],
      port?.presets && check === 'handpresets' ? port.presets().catch(() => null) : undefined,
      needs.includes(RECORDING) ? this.ports.archive.recording().catch(() => undefined) : null]);
    // The rows that need no headset come first, then those that read or change the Quest; the connected Quest is the last.
    const quest: TestPrerequisite[] = [];
    const items: TestPrerequisite[] = [];
    if (setup) {
      if (!setup.length) items.push({ id: 'headset-setup', label: 'Headset setup', state: 'blocked', detail: 'Could not be checked' });
      else this.setupNames = setup.map(({ id, label }) => ({ id, label }));
      for (const step of setup) items.push(setupItem(step));
    }
    if (port && groups.includes('adb')) {
      // The adb the Headset status uses counts as installed, so this row never disagrees with a connected Quest.
      const step = headset?.tools ? undefined : (setup ?? await rows()).find(row => row.id === ADB);
      items.push(headset?.tools ? { id: ADB, label: ADB_LABEL, state: 'ready' } : step ? setupItem(step) : { id: ADB, label: ADB_LABEL, state: 'blocked', detail: 'Could not be checked' });
    }
    if (port && groups.includes('xr-build-dev')) {
      const label = RUNTIME_LABEL, adb = items.find(item => item.id === ADB), runtime = headset?.runtime ?? null;
      quest.push(adb?.state !== 'ready' ? { id: RUNTIME, label, state: 'blocked', detail: `Needs ${ADB_LABEL} first` }
        : runtime === 'checking' ? { id: RUNTIME, label, state: 'blocked', detail: 'Checking the Quest' }
        : !runtime ? { id: RUNTIME, label, state: 'blocked', detail: `Connect the Quest over ${wifi ? 'Wi-Fi' : 'USB'} to check` }
        : runtimeBlock(runtime) ? { id: RUNTIME, label, state: 'blocked', detail: runtimeBlock(runtime)! }
        : runtime.installed && !runtime.outdated ? { id: RUNTIME, label, state: 'ready' }
        : { id: RUNTIME, label, state: 'missing', installable: true, ...(runtime.termsUrl ? { termsUrl: runtime.termsUrl } : {}),
          ...(runtime.outdated ? { update: true, detail: 'Needs update' } : {}) });
    }
    items.push(...built);
    if (presets !== undefined) items.push(presets === null ? { id: PRESETS, label: PRESETS_LABEL, state: 'blocked', detail: 'Could not be checked' }
      : presets >= 2 ? { id: PRESETS, label: PRESETS_LABEL, state: 'ready' } : { id: PRESETS, label: PRESETS_LABEL, state: 'blocked', detail: `${presets === 1 ? 'One' : 'None'} saved. Add presets under Hands` });
    // A replay test reads the newest Camera recording its results keep; the Camera recording test makes one.
    if (needs.includes(RECORDING)) items.push(recording === undefined ? { id: RECORDING, label: RECORDING_LABEL, state: 'blocked', detail: 'Could not be checked' }
      : recording ? { id: RECORDING, label: RECORDING_LABEL, state: 'ready' } : { id: RECORDING, label: RECORDING_LABEL, state: 'blocked', detail: 'Run Camera recording first' });
    items.push(...prepared.filter(item => !QUEST_ROWS.includes(item.id)), ...quest, ...prepared.filter(item => QUEST_ROWS.includes(item.id)));
    for (const item of items) {
      if (item.state === 'ready') this.failures.delete(item.id);
      const failed = this.failures.get(item.id);
      if (failed) item.failed = failed;
    }
    return { items, ready: items.every(item => item.state === 'ready') && !this.installing, installing: this.installing };
  }

  /**
   * The rows a read would list, each named but not yet read: what a page that knows nothing about this selection draws at
   * once, with Refreshing, until the read itself answers. Headset setup's own rows are named as its last read named them.
   */
  private names(check: string, platform: string, part: string, app: string): TestPrerequisites {
    const port = this.ports.prerequisites, needs = prerequisitesFor(check, platform, part), groups = port ? needs : [];
    const named = ({ id, label }: { id: string; label: string }): TestPrerequisite => ({ id, label, state: 'blocked' });
    const items: TestPrerequisite[] = [], quest: TestPrerequisite[] = [];
    if (groups.includes('headset-setup')) items.push(...(this.setupNames ?? [{ id: 'headset-setup', label: 'Headset setup' }]).map(named));
    if (groups.includes('adb')) items.push(named({ id: ADB, label: ADB_LABEL }));
    if (groups.includes('xr-build-dev')) quest.push(named({ id: RUNTIME, label: RUNTIME_LABEL }));
    if (this.builds) items.push(...this.builds.names(needs).map(named));
    if (port?.presets && check === 'handpresets') items.push(named({ id: PRESETS, label: PRESETS_LABEL }));
    if (needs.includes(RECORDING)) items.push(named({ id: RECORDING, label: RECORDING_LABEL }));
    const prepared = this.preparation ? this.preparation.names(this.selectionOf(check, platform, part, app)).map(named) : [];
    items.push(...prepared.filter(item => !QUEST_ROWS.includes(item.id)), ...quest, ...prepared.filter(item => QUEST_ROWS.includes(item.id)));
    return { items, ready: false, installing: this.installing, checking: true };
  }

  private selectionOf(check: string, platform: string, part: string, app: string): PreparationSelection { return { check, platform, part, app, exe: check === 'installed-package' ? this.selectedExe : null }; }

  /** Starts one item's install or preparation from Prerequisites, with the license acceptance the person gave on its row. */
  private async installPrerequisite(body: Record<string, unknown>): Promise<StartedJob> {
    const { check, platform, part, step, acceptTerms } = body, port = this.ports.prerequisites, app = typeof body.app === 'string' ? body.app : '';
    if (typeof check !== 'string' || typeof platform !== 'string' || typeof part !== 'string' || typeof step !== 'string' || typeof acceptTerms !== 'boolean') throw new HttpError(400, 'Choose a prerequisite and its license acceptance.');
    if (this.active || this.pending || this.ports.busy()) throw new HttpError(409, 'Stop the running test before installing.');
    if (this.installing || !port) throw new HttpError(409, 'Another install is running.');
    const spec = choices.find(c => c.id === check);
    if (!spec || !spec.platforms.includes(platform)) throw new HttpError(400, 'Choose a test and platform.');
    const item = (await this.prerequisites(spec.id, platform, part, false, app)).items.find(entry => entry.id === step);
    if (!item || item.state !== 'missing' || !item.installable) throw new HttpError(409, 'This prerequisite cannot be installed now.');
    if (item.termsUrl && !acceptTerms) throw new HttpError(409, 'Accept the license before installing.');
    this.installing = step; this.failures.delete(step);
    const failed = (error: unknown) => { this.failures.set(step, shortReason(error instanceof Error ? error.message : String(error))); };
    let job: StartedJob;
    try {
      job = item.verb && this.preparation ? await this.preparation.start(step, this.selectionOf(spec.id, platform, part, app))
        : step === RUNTIME ? await port.installRuntime(acceptTerms, !!item.update, wifiOnly(spec.id, part) ? 'wifi' : 'cable')
        : await port.install(prerequisitesFor(check, platform, part).includes('headset-setup') ? headsetPackageIdentity : undefined, step, acceptTerms);
    } catch (error) { this.installing = null; failed(error); this.ports.changed(''); throw error; }
    // The outcome stays on the item's row after the progress dialog closes, whichever page started the install.
    void port.wait(job).then(done => { if (done.state === 'failed') failed(done.error ?? 'Install failed.'); }, failed)
      .finally(() => { this.installing = null; this.ports.changed(''); });
    return job;
  }

  /** The first item the run's test needs that is no longer ready, if any. */
  private async lost(run: CheckRun): Promise<TestPrerequisite | undefined> {
    return (await this.prerequisites(run.check, run.platform, run.part, true, run.app, true)).items.find(item => item.state !== 'ready');
  }

  private async execute(run: CheckRun, exe: string | null, cancelled: AbortSignal, play: PlayClock) {
    const signal = AbortSignal.any([cancelled, play.work]);
    // What Prerequisites prepared for this selection; the check only starts the app with it.
    const selection = this.selectionOf(run.check, run.platform, run.part, run.app), prepared: Prepared = this.preparation?.handoff(selection) ?? {};
    if (prerequisitesFor(run.check, run.platform, run.part).includes(RECORDING)) prepared.recording = await until(signal, () => this.ports.archive.recording()).catch(() => undefined) ?? undefined;
    const { archive } = this.ports, observations: unknown[] = [], events: { at: number; stage: string }[] = [];
    // A capture taken from the header while this run is active is part of its report, under the step it happened in.
    this.note = kind => { observations.push({ part: run.current, attempt: run.attempt, question: 'Capture taken', answer: kind }); update('capture'); };
    let saySaved: ((line: string) => void) | null = null;
    let writes = Promise.resolve(), journalError: unknown, incomplete = false, finalizing = false;
    // What the check found broken in what it tested, each as a short sentence: any one makes the run failed, not incomplete.
    const faults: string[] = [], fault = (text: string | null) => { if (text && !faults.includes(text)) faults.push(text); };
    // What the check took that is not a valid reading, each as a short sentence: the run's reason when it reads incomplete.
    const gaps: string[] = [];
    const startedParts: string[] = [], bench = ['turn','tune'].includes(familyOf(run.check));
    const parts = choices.find(c=>c.id === run.check)!.parts.filter(p=>run.part === 'all' || p.id === run.part);
    // Each step's own result: what the check found under a step marks that step alone. A finding no step can be given to
    // leaves out every step without one of its own, since any of them could be its step.
    const findings = new Map<string, 'failed' | 'incomplete'>();
    let unplaced = false, ended: StepOutcome | undefined;
    // `null` is the run as a whole: a reading taken before any step, or a finding about no step.
    const found = (part: string | null | undefined, kind: 'failed' | 'incomplete') => {
      if (part === null) return;
      const at = part ?? (parts.length === 1 ? parts[0].id : null);
      if (!at) unplaced = true;
      else if (findings.get(at) !== 'failed') findings.set(at, kind);
    };
    const placed = (finding: Finding) => typeof finding === 'string' ? { part: undefined, text: finding } : finding;
    const stepResults = () => Object.fromEntries(startedParts.flatMap(part => {
      const own = findings.get(part) ?? (part === run.current ? ended : undefined) ?? (run.completed.includes(part) && !unplaced ? 'recorded' : undefined);
      return own ? [[part, own] as const] : [];
    }));
    const complete = (id: string) => {if (!run.completed.includes(id)) run.completed.push(id);};
    const update = (stage: string) => {
      if (finalizing) return;
      run.steps = stepResults();
      if (events.length < 1000) events.push({ at: Date.now(), stage });
      const version = structuredClone(run), evidence = structuredClone(observations), timeline = structuredClone(events);
      const pending = writes.then(async () => {
        if (writes !== pending) return;
        await archive.checkpoint(version, evidence, timeline, play.save); await archive.save(version, play.save);
      }).catch(error => { journalError = error; if (!play.save.aborted) this.cancel?.abort(); });
      writes = pending;
      if (stage !== 'wait') this.ports.log(`${run.check}: ${run.instruction}`);
      this.ports.changed(run.id);
    };
    const question = async (text: string, options: string[], recovery = false, display?: { question: string; settings?: string }, accepted?: (answer: string) => void, questionSignal = signal) => {
      questionSignal = AbortSignal.any([signal, questionSignal]);
      questionSignal.throwIfAborted();
      const other = !recovery && options.includes('Other');
      run.prompt = { id: randomUUID(), question: display?.question ?? text, choices: other ? options.filter(option => option !== 'Other') : options, recovery, ...(other ? { other } : {}), settings:display?.settings }; run.instruction = text; run.displayInstruction = display?.question; run.wait = undefined; update(recovery ? 'recovery' : 'observation');
      let stop: () => void = () => {};
      try { return await new Promise<string>((resolve, reject) => {
        this.respond = answer => { accepted?.(answer); resolve(answer); }; stop = () => reject(questionSignal.reason); questionSignal.addEventListener('abort', stop, { once:true });
      }); } finally { questionSignal.removeEventListener('abort', stop); this.respond = null; run.prompt = null; }
    };
    const io: CheckIO = {
      ownedOnly:true, signal, play, sessionHeader:this.leaseHeader!,
      prerequisites: async () => { const item = await until(signal, () => this.lost(run)); if (item) throw new Error(`${item.label} is no longer ready. See Prerequisites.`); },
      recover: async (reason, recoverSignal) => {
        run.diagnostic = reason; run.instruction = reason; update('stalled');
        if (run.attempt > 1 || await question(reason,['Relaunch step','Save failure'],true, undefined, undefined, recoverSignal) !== 'Relaunch step') return false;
        run.attempt++; run.instruction = 'Preparing a fresh launch for this step.'; update('relaunch'); return true;
      },
      advance: () => {
        const press = new AbortController(); this.next = press; run.canAdvance = true; update('advance-offered');
        return { signal: press.signal, end: () => { if (this.next === press) this.next = null; run.canAdvance = false; update('advance-ended'); } };
      },
      completed: id=>{complete(id);update('completed:'+id);},
      // The question, instruction or step that follows saves it.
      substeps: state => { run.substeps = state ?? undefined; },
      part: id => { if (!choices.find(c=>c.id === run.check)!.parts.some(p=>p.id === id)) return; if (!startedParts.includes(id)) startedParts.push(id); if (!bench && run.current && run.current !== id) complete(run.current); run.current = id; run.displayInstruction = undefined; run.wait = undefined; update('part:'+id); },
      instruction: (text, _unused, displayInstruction, stage, wait) => {
        if (signal.aborted) return;
        run.instruction = text; run.displayInstruction = displayInstruction; run.wait = wait ?? undefined; update(stage ?? stageOf(text));
      },
      countdown: (wait, ends) => {
        if (signal.aborted) return;
        if (wait) run.wait = wait;
        else if (!ends || sameWait(run.wait, ends)) run.wait = undefined;
        update('wait');
      },
      answer: (text, options, questionSignal, display) => question(text, options, false, display, answer => {
        if (answer === 'Could not tell') { incomplete = true; found(run.current, 'incomplete'); }
        observations.push({ part:run.current, attempt:run.attempt, question:diagnosticText(text), answer:diagnosticText(answer) });
        run.prompt = null; run.instruction = 'Answer saved. Preparing the next step.'; run.displayInstruction = undefined; run.wait = undefined;
        update('answer');
      }, questionSignal),
      reading: (value,part) => {
        const evidence = shareReading(value), at = part ?? run.current;
        let short = false;
        if (run.check === 'inputs' && (!evidence.diagnostic || evidence.hands === null)) short = true;
        if ((run.check === 'mode' || run.check === 'eyes') && evidence.label === 'Output' && evidence.modeAvailable !== true) short = true;
        if (familyOf(run.check) === 'pointer-input' && evidence.saved && (evidence.saved.changed === null || evidence.saved.temporaryCleared === null)) short = true;
        if (evidence.wake && (!evidence.wake.woke || !evidence.wake.handedBack || !evidence.wake.page || !evidence.wake.entry || !evidence.wake.drew || evidence.wake.lease === null || evidence.wake.wearer === null)) short = true;
        if (evidence.label === 'Rendering' && (!evidence.renderBefore || evidence.renderAfter?.some(v=>!v || v.foveation === null))) short = true;
        if (evidence.label === 'Benchmark replay' && evidence.trackingHz === null) short = true;
        if (evidence.connection?.stopped) short = true;
        if (missingResult(evidence)) short = true;
        if (evidence.movedOn || evidence.skipped) short = true;
        if (short) { incomplete = true; found(at, 'incomplete'); }
        const broken = brokenResult(evidence);
        if (broken) { fault(broken); found(at, 'failed'); }
        if (evidence.installedBuild) run.build = evidence.installedBuild;
        observations.push({part:at,attempt:run.attempt,...evidence}); update('measurement');
      },
      measurements: outcome => {
        for (const { part, text } of (outcome.faults ?? []).map(placed)) { fault(diagnosticText(text)); found(part, 'failed'); }
        for (const { part, text } of (outcome.missing ?? []).map(placed)) { const gap = diagnosticText(text); incomplete = true; found(part, 'incomplete'); if (!gaps.includes(gap)) gaps.push(gap); }
        for (const [index,phase] of (outcome.phases ?? []).entries()) {
          if (!phase.samples.some(s => Number.isFinite(s.pageFps))) { incomplete = true; found(startedParts[index] ?? run.current, 'incomplete'); }
          observations.push({ part:startedParts[index] ?? run.current, samples: phase.samples.map(sample => Object.fromEntries(Object.entries(sample).filter(([key,value]) => ['t','pageFps','frameMs','handsHz','hands','eyeW','eyeH'].includes(key) && typeof value === 'number' && Number.isFinite(value)))) });
        }
      },
      createLog: file => {
        fs.writeFileSync(file, '', { flag:'wx', mode:0o600 });
        const record = (line = '') => fs.appendFileSync(file, diagnosticLog(line)+'\n');
        saySaved = record;
        return { record, say: record, progress: (line, keep) => { if (keep) record(line); }, clearProgress() {}, endProgress() {} };
      },
    };
    try {
      for (;;) {
        try {
          signal.throwIfAborted();
          await until(play.cleanup, () => this.runCheck({ ...run, exe, app: run.app || null, port:this.ports.port, out:archive.folder(run), render:null, tracking:null, step:null, prepared }, io));
          signal.throwIfAborted();
          if (!bench && run.current) complete(run.current);
          if (!parts.every(p=>run.completed.includes(p.id))) incomplete = true;
          run.outcome = faults.length ? 'failed' : incomplete ? 'incomplete' : 'recorded';
          run.instruction = faults.length ? faults.join(' ') : incomplete ? gaps.join(' ') || 'Required observations are missing.' : 'Measurements recorded.'; break;
        } catch (error) {
          signal.throwIfAborted();
          const reason = (error as Error).message; run.diagnostic = reason; run.instruction = reason; update('failed');
          // Something the test needs went missing after Play: the run ends and the item shows under Prerequisites again.
          const gone = await until(signal, () => this.lost(run)).catch(() => undefined);
          if (gone) throw new Error(`${gone.label} is no longer ready. See Prerequisites.`);
          if (run.attempt > 1 || run.current || /could not confirm cancellation|could not remove|could not close/i.test(reason)) throw error;
          if (await question(reason, ['Try again','Save failure'], true) !== 'Try again') throw error;
          run.attempt++; run.current = null; run.substeps = undefined; run.instruction = 'Checking prerequisites again.'; update('retry');
        }
      }
    } catch (error) {
      run.outcome = cancelled.aborted ? 'stopped' : faults.length ? 'failed' : play.work.aborted ? 'incomplete' : 'failed';
      run.instruction = cancelled.aborted ? 'Stopped.' : faults.length ? faults.join(' ') : play.work.aborted ? [...gaps, 'The time limit left readings incomplete.'].join(' ') : (error as Error).message;
      // A failure the check gives under its steps (App launch's, after all of them ran) marks those steps, not the last one.
      const under = ((error as { faults?: Finding[] }).faults ?? []).map(placed).filter(({ part }) => parts.some(p=>p.id === part));
      for (const { part } of under) found(part, 'failed');
      if (signal.aborted || !under.length) ended = run.outcome;
    }
    finally {
      this.note = null;
      const settling = play.cleanup;
      let probeAsked = false, probeSettled = false, probeDoubt = false;
      await until(settling, async () => {
        // A video probe the test started ends first: its recording is stopped (or named unconfirmed) in the saved log before anything else closes.
        const endProbe = async () => {
          probeAsked = true;
          const ended = await this.ports.settle?.(settling);
          probeSettled = true;
          for (const line of ended?.lines ?? []) saySaved?.(line);
          probeDoubt = ended?.unconfirmed === true;
        };
        const steps = [endProbe, () => this.ports.endCaptures?.(settling), () => this.preparation?.settle(selection, settling)];
        for (const step of steps) { settling.throwIfAborted(); await step(); }
      }).catch(error => {
        this.ports.log(`Could not confirm cleanup: ${(error as Error).message}`);
        if (probeAsked && !probeSettled) { saySaved?.('Video probe: cleanup not confirmed before the time limit; its recording may still be running'); probeDoubt = true; }
        if (run.outcome === 'recorded') { run.outcome = 'incomplete'; ended = 'incomplete'; run.instruction = 'Cleanup could not be confirmed.'; }
      });
      if (probeDoubt && run.outcome === 'recorded') { run.outcome = 'incomplete'; ended = 'incomplete'; run.instruction = 'The Quest recording was not confirmed stopped.'; }
      // The dots stay in the saved run, so its result screen draws the row where the run ended.
      run.prompt = null; run.wait = undefined; update(run.outcome); finalizing = true; await until(play.save, () => writes);
      if (journalError) throw journalError;
      // A failed run keeps its reason and the panel's Output lines, so the report alone says why a headset check gave up.
      const output = this.ports.outputLines?.(run.start) ?? [];
      await until(play.save, () => archive.finish({...run,status:'Done'}, observations, events, { ...(run.outcome === 'recorded' ? {} : { reason: run.instruction.replace(/[A-Za-z]:[\\/][^\s'"]*/g, '[path]') }), ...(output.length ? { output } : {}) }, play.save));
    }
  }
  async handle(req: IncomingMessage, res: ServerResponse, route: string) {
    const started = Date.now(), play = route === '/start' && req.method === 'POST' ? playClock(this.ports.playMs) : undefined;
    if (!await (play ? until(play.save, () => this.ports.available()) : this.ports.available())) throw new HttpError(404, 'Debug is unavailable.');
    res.setHeader('cache-control','no-store');
    if (req.method === 'GET' && route === '') {
      let recovery: string | null = null;
      try { await (this.recovered ??= this.ports.archive.recoverIfIdle().catch(error => { this.recovered = null; throw error; })); }
      catch (error) { recovery = `Could not recover the last report. ${error instanceof Error ? error.message : String(error)}`; }
      const history = await this.ports.archive.history();
      sendJson(res,200,{ catalog:choices, busy:!!recovery || this.ports.busy(), active:this.active ? { ...this.active, stopping: !!this.cancel?.signal.aborted, appRun: this.ports.appRun?.() } : null, history, exe:this.exeChoice(), error:recovery ?? this.saveError, now:Date.now() }); return true;
    }
    if (req.method !== 'POST') throw new HttpError(405,'Unsupported test operation.');
    const body = await (play ? until(play.save, () => readJson<Record<string,unknown>>(req)) : readJson<Record<string,unknown>>(req));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400,'Expected a test selection.');
    if (route === '/pick') { if (this.active || this.pending) throw new HttpError(409,'A test is running.'); sendJson(res,200,await this.pick()); }
    else if (route === '/start') sendJson(res,202,await this.start(body, play!, started, clientPortOf(req)));
    else if (route === '/capture') {
      if (!this.active || !this.note || body.kind !== 'photo' && body.kind !== 'video' && body.kind !== 'hands') throw new HttpError(409,'No test is running to note a capture in.');
      this.note(body.kind === 'photo' ? 'Photo' : body.kind === 'video' ? 'Video' : 'Hands'); sendJson(res,200,{ noted:true });
    }
    else if (route === '/prerequisites') {
      const { check, platform, part } = body, spec = choices.find(c => c.id === check);
      if (!spec || typeof platform !== 'string' || !spec.platforms.includes(platform) || typeof part !== 'string') throw new HttpError(400, 'Choose a test and platform.');
      const app = typeof body.app === 'string' ? body.app : '';
      sendJson(res, 200, body.names === true ? this.names(spec.id, platform, part, app) : await this.prerequisites(spec.id, platform, part, body.fresh === true, app));
    } else if (route === '/install') {
      const job = await this.installPrerequisite(body);
      sendJson(res, 202, { ...job, lines: undefined });
    } else if (route === '/answer' || route === '/stop' || route === '/next') {
      const run = this.active; if (!run || body.run !== run.id) throw new HttpError(409,'This run is no longer active.');
      if (route === '/stop') this.cancel?.abort();
      else if (route === '/next') {
        if (!this.next || this.next.signal.aborted || run.prompt) throw new HttpError(409,'This step cannot be moved on now.');
        run.canAdvance = false; this.next.abort(); this.ports.changed(run.id);
      } else {
        const value = body.answer;
        if (!run.prompt || body.prompt !== run.prompt.id || !this.respond || typeof value !== 'string' || !value.trim() || !run.prompt.choices.includes(value) && (run.prompt.recovery || !run.prompt.other || value.length > 40 || /[\x00-\x1f]/.test(value))) throw new HttpError(409,'Answer the current question.');
        const accept = this.respond; this.respond = null; accept(value.trim());
      }
      sendJson(res,200,{ accepted:true });
    } else if (route === '/delete' && typeof body.run === 'string') {
      if (this.active?.id === body.run) throw new HttpError(409,'Stop the test before deleting its result.');
      await this.ports.archive.remove(body.run);
      sendJson(res,200,{ deleted:true });
    } else if (route === '/delete-all' && typeof body.check === 'string') {
      if (this.active && this.active.check === body.check) throw new HttpError(409,'Stop the test before deleting its results.');
      const { deleted, failed } = await this.ports.archive.removeAll(body.check);
      sendJson(res,200,{ deleted, failed });
    } else if (route === '/output' && typeof body.run === 'string') {
      sendJson(res,200,await this.ports.archive.output(body.run));
    } else if (route === '/open-folder' && typeof body.run === 'string') {
      const folder = await this.ports.archive.runFolder(body.run);
      if (process.platform !== 'win32') throw new HttpError(409,'Explorer is available on Windows.');
      const child = spawn('explorer.exe',[`"${folder}"`],{detached:true,stdio:'ignore',windowsVerbatimArguments:true});
      await new Promise<void>((resolve,reject) => child.once('spawn',resolve).once('error',reject)); child.unref();
      sendJson(res,200,{ opened:true });
    } else if (route === '/download-file' && typeof body.run === 'string' && typeof body.artifact === 'string') {
      const file = await this.ports.archive.file(body.run, body.artifact, false, true);
      {
        const handle = await fs.promises.open(file.full, 'r');
        try {
          const stat = await handle.stat();
          if (!stat.isFile() || stat.nlink !== 1) throw new HttpError(409, 'The saved file is no longer available.');
          res.writeHead(200, { 'content-type':'application/octet-stream', 'x-content-type-options':'nosniff',
            'content-disposition':`attachment; filename="${file.name}"`, 'content-length':stat.size });
          await pipeline(handle.createReadStream({ autoClose:false }), res).catch(() => undefined);
        } finally { await handle.close(); }
      }
    } else if (['/file','/locate','/path'].includes(route) && typeof body.run === 'string' && typeof body.artifact === 'string') {
      const share = route === '/file' ? body.artifact === 'report' : body.share === true;
      const file = await this.ports.archive.file(body.run, body.artifact, route === '/file', share);
      if (route === '/locate') {
        if (process.platform !== 'win32') throw new HttpError(409,'Explorer is available on Windows.');
        const child = spawn('explorer.exe',[`/select,"${file.full}"`],{detached:true,stdio:'ignore',windowsVerbatimArguments:true});
        await new Promise<void>((resolve,reject) => child.once('spawn',resolve).once('error',reject)); child.unref();
      }
      sendJson(res,200,route === '/file' ? {text:file.text} : route === '/path' ? {path:file.full} : {revealed:true});
    } else throw new HttpError(404,'Unknown test operation.');
    return true;
  }
}
