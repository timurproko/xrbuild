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
import { catalog, executeCheck, headsetPackageIdentity, preparationFor, prerequisitesFor, type CheckIO, type Finding, type TestWait } from '@xr-build/pc-checks/engine';
import { HttpError, readJson, sendJson } from './http.ts';
import { runtimeBlock } from '../ui/shared/models/runtime-block.ts';
import { brokenResult, missingResult, shareReading, stageOf } from './debug-test-readings.ts';
import { BuildNeeds, type BuildPorts } from './debug-test-builds.ts';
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
  /** Headset setup's rows; with an app identity, also that app's signing. */
  setup(identity?: SetupIdentity): Promise<PackagerSetupStatus>;
  install(identity: SetupIdentity | undefined, step: string, acceptTerms: boolean): Promise<StartedJob>;
  headset(): Promise<HeadsetState>;
  /** Installs XR Build Dev on the Quest; `update` replaces an older copy first. */
  installRuntime(acceptTerms: boolean, update: boolean): Promise<StartedJob>;
  /** The job once it ended. */
  wait(job: StartedJob): Promise<StartedJob>;
};
const RUNTIME = 'xr-build-dev', ADB = 'platform-tools';
/** A failure's first line in a few words, with folder paths reduced to their last name. */
export const shortReason = (text: string) => {
  const line = (text.split(/\r?\n/).find(part => part.trim()) ?? '').trim().replace(/(?:[A-Za-z]:)?[\\/](?:[^\s'"`\\/]+[\\/])+([^\\/\s'"`]+)/g, '$1');
  return (line.length > 120 ? `${line.slice(0, 119)}…` : line) || 'Install failed.';
};
const setupItem = ({ id, label, state, detail, installable, termsUrl, update }: PackagerSetupStep): TestPrerequisite => state === 'ready' ? { id, label, state }
  : { id, label, state, ...(detail && (update || !installable || state === 'blocked') ? { detail: update ? 'Needs update' : detail } : {}),
    ...(installable ? { installable } : {}), ...(termsUrl ? { termsUrl } : {}), ...(update ? { update } : {}) };
type Ports = { /** The panel's app run as the Apps page reads it, for the test's status word and dot. */ appRun?(): NonNullable<CheckRun['appRun']>; prerequisites?: PrerequisitePorts; /** Where a test's builds are read; without it, a test lists none. */ builds?: BuildPorts; core: string; port: number; archive: TestArchive; busy(): boolean; changed(run: string): void; log(text: string): void; available(): Promise<boolean>;
  /** Holds the host for a test; `browser` is where its Browser launches open. */ hold(browser?: string | null): () => void;
  /** The program holding the connection from a client port, or null when it cannot be read. */ requester?(clientPort: number): Promise<string | null>;
  /** The panel's Output lines since a time, for the report of a headset run. */ outputLines?(since: number): { at: number; line: string }[];
  watchPackage?(projectId: string, line: (text: string) => void): () => void;
  /** Ends a capture still recording when the run ends. */ endCaptures?(): Promise<void> };
export class DebugTests {
  private readonly ports: Ports;
  private active: CheckRun | null = null;
  private cancel: AbortController | null = null;
  private leaseHeader: string | null = null;
  ownsRequest(req: IncomingMessage) { return !!this.leaseHeader && this.leaseHeader === req.headers['x-xrb-check-session']; }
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
  constructor(ports: Ports, runCheck = executeCheck) { this.ports = ports; this.runCheck = runCheck; this.builds = ports.builds ? new BuildNeeds(ports.builds) : null; }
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
  private async start(body: Record<string, unknown>, clientPort?: number) {
    const { check, part, platform, app } = body, spec = choices.find(c => c.id === check);
    if (!spec || typeof part !== 'string' || part !== 'all' && !spec.parts.some(p => p.id === part) || typeof platform !== 'string' || !spec.platforms.includes(platform) || typeof app !== 'string' || app.length > 200) throw new HttpError(400, 'Choose a compatible test, part and platform.');
    const exe = spec.id === 'installed-package' && body.exe === this.selectedExe?.id ? this.selectedExe : null;
    if (spec.id === 'installed-package' && !exe) throw new HttpError(400, 'Choose the installed Windows application first.');
    if (spec.id !== 'installed-package' && !['record','turn','tune'].includes(spec.id) && !app) throw new HttpError(400, 'Choose a workspace app.');
    if (this.active || this.pending || this.closing || this.ports.busy()) throw new HttpError(409, 'Stop the existing run before starting a test.');
    if (this.installing) throw new HttpError(409, 'Wait for the install under Prerequisites to finish.');
    this.pending = true;
    let lease: ExclusiveLock | null = null, release: (() => void) | undefined;
    // The check asks for its launches from the panel's own process, so a Browser launch opens in the browser this test was
    // started from. It is read now, while this request still holds its connection.
    const browser = clientPort && this.ports.requester ? this.ports.requester(clientPort) : Promise.resolve(null);
    try {
      // Everything the test needs installed or built is ready before it starts, read again now; its window never installs,
      // rebuilds, updates or asks for a license.
      const unmet = (await this.prerequisites(spec.id, platform, part, true)).items.find(item => item.state !== 'ready');
      if (unmet) throw new HttpError(409, `${unmet.label} is not ready. ${unmet.fix === 'rebuild' ? 'Rebuild' : unmet.fix === 'update' ? 'Update' : 'Install'} it under Prerequisites.`);
      if (exe) {
        const stat = await fs.promises.lstat(exe.file);
        if (!stat.isFile() || stat.size !== exe.size || stat.mtimeMs !== exe.mtime) throw new HttpError(409, 'The installed app changed. Choose it again.');
      }
      lease = await this.ports.archive.lock(); await this.ports.archive.recover();
      let build = 'unavailable';
      try { build = (await exec('git',['-C',this.ports.core,'rev-parse','HEAD'],{ encoding:'utf8', windowsHide:true, timeout:3000 })).stdout.trim(); } catch { /* An installed distribution need not contain Git metadata. */ }
      if (this.closing || this.ports.busy()) throw new HttpError(409, 'Another run started before this test.');
      release = this.ports.hold(await browser);
      const selection: CheckSelection = { check: spec.id, part, platform, app };
      const run: CheckRun = { ...selection, appLabel:exe ? path.basename(exe.file) : !app ? 'Cameras' : undefined, preparation:{steps:preparationFor(spec.id,part),current:0}, id: randomUUID(), build, start: Date.now(), status:'Running', outcome:'running', current:null, completed:[], prompt:null, instruction:'Preparing the selected check.', attempt:1, files:[], shareableLog:true };
      await this.ports.archive.begin(run);
      const cancel = new AbortController(); this.active = run; this.cancel = cancel; this.leaseHeader = randomUUID(); this.saveError = null;
      this.work = this.execute(run, exe?.file ?? null, cancel.signal).catch(error => { this.recovered = null; this.saveError = 'Could not save the finalized report.'; this.ports.log(`${this.saveError} ${(error as Error).message}`); }).finally(async () => {
        this.respond = null; this.next = null; this.leaseHeader = null; this.cancel = null; this.active = null;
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
  private async prerequisites(check: string, platform: string, part: string, fresh = false): Promise<TestPrerequisites> {
    const port = this.ports.prerequisites, needs = prerequisitesFor(check, platform, part), groups = port ? needs : [];
    const items: TestPrerequisite[] = [], adbLabel = 'Android platform-tools (adb)';
    const rows = async (identity?: SetupIdentity) => (await port!.setup(identity).catch(() => null))?.steps ?? [];
    if (port && groups.includes('headset-setup')) {
      const steps = await rows(headsetPackageIdentity);
      if (!steps.length) items.push({ id: 'headset-setup', label: 'Headset setup', state: 'blocked', detail: 'Could not be checked' });
      for (const step of steps) items.push(setupItem(step));
    }
    const headset = port && (groups.includes('adb') || groups.includes('xr-build-dev')) ? await port.headset().catch(() => null) : null;
    if (port && groups.includes('adb')) {
      // The adb the Headset status uses counts as installed, so this row never disagrees with a connected Quest.
      const step = headset?.tools ? undefined : (await rows()).find(row => row.id === ADB);
      items.push(headset?.tools ? { id: ADB, label: adbLabel, state: 'ready' } : step ? setupItem(step) : { id: ADB, label: adbLabel, state: 'blocked', detail: 'Could not be checked' });
    }
    if (port && groups.includes('xr-build-dev')) {
      const label = 'XR Build Dev on the Quest', adb = items.find(item => item.id === ADB), runtime = headset?.runtime ?? null;
      items.push(adb?.state !== 'ready' ? { id: RUNTIME, label, state: 'blocked', detail: `Needs ${adbLabel} first` }
        : runtime === 'checking' ? { id: RUNTIME, label, state: 'blocked', detail: 'Checking the Quest' }
        : !runtime ? { id: RUNTIME, label, state: 'blocked', detail: 'Connect the Quest over USB to check' }
        : runtimeBlock(runtime) ? { id: RUNTIME, label, state: 'blocked', detail: runtimeBlock(runtime)! }
        : runtime.installed && !runtime.outdated ? { id: RUNTIME, label, state: 'ready' }
        : { id: RUNTIME, label, state: 'missing', installable: true, ...(runtime.termsUrl ? { termsUrl: runtime.termsUrl } : {}),
          ...(runtime.outdated ? { update: true, detail: 'Needs update' } : {}) });
    }
    if (this.builds) items.push(...await this.builds.rows(needs, check, part, fresh));
    for (const item of items) {
      if (item.state === 'ready') this.failures.delete(item.id);
      const failed = this.failures.get(item.id);
      if (failed) item.failed = failed;
    }
    return { items, ready: items.every(item => item.state === 'ready') && !this.installing, installing: this.installing };
  }

  /** Starts one item's install from Prerequisites, with the license acceptance the person gave on its row. */
  private async installPrerequisite(body: Record<string, unknown>): Promise<StartedJob> {
    const { check, platform, part, step, acceptTerms } = body, port = this.ports.prerequisites;
    if (typeof check !== 'string' || typeof platform !== 'string' || typeof part !== 'string' || typeof step !== 'string' || typeof acceptTerms !== 'boolean') throw new HttpError(400, 'Choose a prerequisite and its license acceptance.');
    if (this.active || this.pending || this.ports.busy()) throw new HttpError(409, 'Stop the running test before installing.');
    if (this.installing || !port) throw new HttpError(409, 'Another install is running.');
    const spec = choices.find(c => c.id === check);
    if (!spec || !spec.platforms.includes(platform)) throw new HttpError(400, 'Choose a test and platform.');
    const item = (await this.prerequisites(spec.id, platform, part)).items.find(entry => entry.id === step);
    if (!item || item.state !== 'missing' || !item.installable) throw new HttpError(409, 'This prerequisite cannot be installed now.');
    if (item.termsUrl && !acceptTerms) throw new HttpError(409, 'Accept the license before installing.');
    this.installing = step; this.failures.delete(step);
    const failed = (error: unknown) => { this.failures.set(step, shortReason(error instanceof Error ? error.message : String(error))); };
    let job: StartedJob;
    try {
      job = step === RUNTIME ? await port.installRuntime(acceptTerms, !!item.update)
        : await port.install(prerequisitesFor(check, platform, part).includes('headset-setup') ? headsetPackageIdentity : undefined, step, acceptTerms);
    } catch (error) { this.installing = null; failed(error); this.ports.changed(''); throw error; }
    // The outcome stays on the item's row after the progress dialog closes, whichever page started the install.
    void port.wait(job).then(done => { if (done.state === 'failed') failed(done.error ?? 'Install failed.'); }, failed)
      .finally(() => { this.installing = null; this.ports.changed(''); });
    return job;
  }

  /** The first item the run's test needs that is no longer ready, if any. */
  private async lost(run: CheckRun): Promise<TestPrerequisite | undefined> {
    return (await this.prerequisites(run.check, run.platform, run.part, true)).items.find(item => item.state !== 'ready');
  }

  private async execute(run: CheckRun, exe: string | null, signal: AbortSignal) {
    const { archive } = this.ports, observations: unknown[] = [], events: { at: number; stage: string }[] = [];
    // A capture taken from the header while this run is active is part of its report, under the step it happened in.
    this.note = kind => { observations.push({ part: run.current, attempt: run.attempt, question: 'Capture taken', answer: kind }); update('capture'); };
    let writes = Promise.resolve(), journalError: unknown, incomplete = false;
    // What the check found broken in what it tested, each as a short sentence: any one makes the run failed, not incomplete.
    const faults: string[] = [], fault = (text: string | null) => { if (text && !faults.includes(text)) faults.push(text); };
    // What the check took that is not a valid reading, each as a short sentence: the run's reason when it reads incomplete.
    const gaps: string[] = [];
    const startedParts: string[] = [], bench = ['turn','tune'].includes(run.check);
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
      run.steps = stepResults();
      if (events.length < 1000) events.push({ at: Date.now(), stage });
      const version = structuredClone(run), evidence = structuredClone(observations), timeline = structuredClone(events);
      writes = writes.then(async () => { await archive.checkpoint(version, evidence, timeline); await archive.save(version); }).catch(error => { journalError = error; this.cancel?.abort(); });
      if (stage !== 'wait') this.ports.log(`${run.check}: ${run.instruction}`);
      this.ports.changed(run.id);
    };
    const question = async (text: string, options: string[], recovery = false, display?: { question: string; settings?: string }, accepted?: (answer: string) => void, questionSignal = signal) => {
      questionSignal.throwIfAborted();
      const other = !recovery && options.includes('Other');
      run.prompt = { id: randomUUID(), question: display?.question ?? text, choices: other ? options.filter(option => option !== 'Other') : options, recovery, ...(other ? { other } : {}), settings:display?.settings }; run.instruction = text; run.displayInstruction = display?.question; run.wait = undefined; update(recovery ? 'recovery' : 'observation');
      let stop: () => void = () => {};
      try { return await new Promise<string>((resolve, reject) => {
        this.respond = answer => { accepted?.(answer); resolve(answer); }; stop = () => reject(questionSignal.reason); questionSignal.addEventListener('abort', stop, { once:true });
      }); } finally { questionSignal.removeEventListener('abort', stop); this.respond = null; run.prompt = null; }
    };
    const io: CheckIO = {
      ownedOnly:true, signal, sessionHeader:this.leaseHeader!,
      prerequisites: async () => { const item = await this.lost(run); if (item) throw new Error(`${item.label} is no longer ready. See Prerequisites.`); },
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
      // App launch's own Open inside WebXR Hands' Browser step is not one of WebXR Hands' steps.
      part: id => { if (!choices.find(c=>c.id === run.check)!.parts.some(p=>p.id === id)) return; if (!startedParts.includes(id)) startedParts.push(id); if (!bench && run.current && run.current !== id) complete(run.current); run.current = id; run.displayInstruction = undefined; run.wait = undefined; update('part:'+id); },
      instruction: (text, preparation, displayInstruction, stage, wait) => {
        if (signal.aborted) return;
        if (!run.current && preparation && run.preparation) {
          const stage = run.preparation.steps.indexOf(preparation);
          if (stage >= 0) run.preparation.current = stage;
        }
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
        if (run.check === 'pointer-input' && (evidence.saved ? evidence.saved.changed === null || evidence.saved.temporaryCleared === null : !evidence.diagnostic || evidence.hands === null)) short = true;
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
      watchPackage: this.ports.watchPackage,
      createLog: file => {
        fs.writeFileSync(file, '', { flag:'wx', mode:0o600 });
        const record = (line = '') => fs.appendFileSync(file, diagnosticLog(line)+'\n');
        return { record, say: record, progress: (line, keep) => { if (keep) record(line); }, clearProgress() {}, endProgress() {} };
      },
    };
    try {
      for (;;) {
        try {
          await this.runCheck({ ...run, exe, app: run.app || null, port:this.ports.port, out:archive.folder(run), render:null, tracking:null, step:null }, io);
          signal.throwIfAborted();
          if (!bench && run.current) complete(run.current);
          if (!parts.every(p=>run.completed.includes(p.id))) incomplete = true;
          run.outcome = faults.length ? 'failed' : incomplete ? 'incomplete' : 'recorded';
          run.instruction = faults.length ? faults.join(' ') : incomplete ? gaps.join(' ') || 'Required observations are missing.' : 'Measurements recorded.'; break;
        } catch (error) {
          signal.throwIfAborted();
          const reason = (error as Error).message; run.diagnostic = reason; run.instruction = reason; update('failed');
          // Something the test needs went missing after Play: the run ends and the item shows under Prerequisites again.
          const gone = await this.lost(run).catch(() => undefined);
          if (gone) throw new Error(`${gone.label} is no longer ready. See Prerequisites.`);
          if (run.attempt > 1 || run.current || /could not confirm cancellation|could not remove|could not close/i.test(reason)) throw error;
          if (await question(reason, ['Retry preparation','Save failure'], true) !== 'Retry preparation') throw error;
          run.attempt++; run.current = null; run.substeps = undefined; if (run.preparation) run.preparation.current = 0; run.instruction = 'Checking prerequisites again.'; update('retry');
        }
      }
    } catch (error) {
      run.outcome = signal.aborted ? 'stopped' : 'failed'; run.instruction = signal.aborted ? 'Stopped.' : (error as Error).message;
      // A failure the check gives under its steps (App launch's, after all of them ran) marks those steps, not the last one.
      const under = ((error as { faults?: Finding[] }).faults ?? []).map(placed).filter(({ part }) => parts.some(p=>p.id === part));
      for (const { part } of under) found(part, 'failed');
      if (signal.aborted || !under.length) ended = run.outcome;
    }
    finally {
      this.note = null;
      // A Hands take still recording belongs to this run: it is saved before the run's report closes.
      await this.ports.endCaptures?.().catch(error => this.ports.log(`Could not end the capture: ${(error as Error).message}`));
      run.prompt = null; run.substeps = undefined; run.wait = undefined; update(run.outcome); await writes;
      if (journalError) throw journalError;
      // A failed run keeps its reason and the panel's Output lines, so the report alone says why a headset check gave up.
      const output = this.ports.outputLines?.(run.start) ?? [];
      await archive.finish({...run,status:'Done'}, observations, events, { ...(run.outcome === 'recorded' ? {} : { reason: run.instruction.replace(/[A-Za-z]:[\\/][^\s'"]*/g, '[path]') }), ...(output.length ? { output } : {}) });
    }
  }
  async handle(req: IncomingMessage, res: ServerResponse, route: string) {
    if (!await this.ports.available()) throw new HttpError(404, 'Debug is unavailable.');
    res.setHeader('cache-control','no-store');
    if (req.method === 'GET' && route === '') {
      let recovery: string | null = null;
      try { await (this.recovered ??= this.ports.archive.recoverIfIdle().catch(error => { this.recovered = null; throw error; })); }
      catch (error) { recovery = `Could not recover the last report. ${error instanceof Error ? error.message : String(error)}`; }
      const history = await this.ports.archive.history();
      sendJson(res,200,{ catalog:choices, busy:!!recovery || this.ports.busy(), active:this.active ? { ...this.active, stopping: !!this.cancel?.signal.aborted, appRun: this.ports.appRun?.() } : null, history, exe:this.exeChoice(), error:recovery ?? this.saveError, now:Date.now() }); return true;
    }
    if (req.method !== 'POST') throw new HttpError(405,'Unsupported test operation.');
    const body = await readJson<Record<string,unknown>>(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400,'Expected a test selection.');
    if (route === '/pick') { if (this.active || this.pending) throw new HttpError(409,'A test is running.'); sendJson(res,200,await this.pick()); }
    else if (route === '/start') sendJson(res,202,await this.start(body, clientPortOf(req)));
    else if (route === '/capture') {
      if (!this.active || !this.note || body.kind !== 'photo' && body.kind !== 'video' && body.kind !== 'hands') throw new HttpError(409,'No test is running to note a capture in.');
      this.note(body.kind === 'photo' ? 'Photo' : body.kind === 'video' ? 'Video' : 'Hands'); sendJson(res,200,{ noted:true });
    }
    else if (route === '/prerequisites') {
      const { check, platform, part } = body, spec = choices.find(c => c.id === check);
      if (!spec || typeof platform !== 'string' || !spec.platforms.includes(platform) || typeof part !== 'string') throw new HttpError(400, 'Choose a test and platform.');
      sendJson(res, 200, await this.prerequisites(spec.id, platform, part, body.fresh === true));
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
