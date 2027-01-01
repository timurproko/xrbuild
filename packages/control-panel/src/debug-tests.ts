import fs from 'node:fs';
import { clientPortOf } from './client-port.ts';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { setTimeout as pause } from 'node:timers/promises';
import type { Job } from './jobs.ts';
import type { PackagerSetupStatus } from '../ui/shared/models/package-setup.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { catalog, executeCheck, preparationFor, type CheckIO } from '@xr-build/pc-checks/engine';
import { HttpError, readJson, sendJson } from './http.ts';
import { brokenResult, missingResult, shareReading, stageOf } from './debug-test-readings.ts';
import { TestArchive } from './debug-test-archive.ts';
import { copyWindowsFile, requireFileCopyHost } from './debug-test-clipboard.ts';
import { diagnosticLog, diagnosticText } from './debug-test-diagnostics.ts';
import { plainDirectoryParents, type ExclusiveLock } from './private-storage.ts';
import type { CheckItem, CheckRun, CheckSelection } from '../ui/shared/models/debug-tests.ts';

const exec = promisify(execFile);
const choices: CheckItem[] = catalog();
const picker = `Add-Type -AssemblyName System.Windows.Forms
$owner=New-Object System.Windows.Forms.Form; $owner.TopMost=$true; $owner.ShowInTaskbar=$false; $owner.Opacity=0
$d=New-Object System.Windows.Forms.OpenFileDialog; $d.Filter='Windows application (*.exe)|*.exe'; $d.CheckFileExists=$true
try { $owner.Show(); $owner.Activate(); if ($d.ShowDialog($owner) -eq 'OK') { [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); [Console]::Write($d.FileName) } } finally { $d.Dispose(); $owner.Dispose() }`;

type SetupIdentity = Readonly<Record<string, string>>;
type SetupWait = { identity: SetupIdentity; signal: AbortSignal; installing: Promise<void> | null; update(): void };
type Ports = { headsetSetup?: {
  status(identity: SetupIdentity): Promise<PackagerSetupStatus>;
  install(identity: SetupIdentity, step: string, acceptTerms: boolean, signal: AbortSignal): Promise<Job>;
  wait(job: Job, signal: AbortSignal): Promise<Job>;
}; core: string; port: number; archive: TestArchive; busy(): boolean; changed(run: string): void; log(text: string): void; available(): Promise<boolean>;
  /** Holds the host for a test; `browser` is where its Browser launches open. */ hold(browser?: string | null): () => void;
  /** The program holding the connection from a client port, or null when it cannot be read. */ requester?(clientPort: number): Promise<string | null>;
  /** The panel's Output lines since a time, for the report of a headset run. */ outputLines?(since: number): { at: number; line: string }[]; /** Ends a capture still recording when the run ends. */ endCaptures?(): Promise<void> };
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
  private setupWait: SetupWait | null = null;
  private selectedExe: { file: string; id: string; size: number; mtime: number } | null = null;
  private work: Promise<void> | null = null;
  private pending = false;
  private closing = false;
  private recovered: Promise<void> | null = null;
  private saveError: string | null = null;
  private note: ((kind: string) => void) | null = null;
  private readonly runCheck: typeof executeCheck;
  constructor(ports: Ports, runCheck = executeCheck) { this.ports = ports; this.runCheck = runCheck; }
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
    this.pending = true;
    let lease: ExclusiveLock | null = null, release: (() => void) | undefined;
    // The check asks for its launches from the panel's own process, so a Browser launch opens in the browser this test was
    // started from. It is read now, while this request still holds its connection.
    const browser = clientPort && this.ports.requester ? this.ports.requester(clientPort) : Promise.resolve(null);
    try {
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
  private async prepareHeadsetPackage(run: CheckRun, identity: SetupIdentity, signal: AbortSignal, update: (stage: string) => void) {
    const setup = this.ports.headsetSetup;
    if (!setup) throw new Error('Headset Setup is unavailable.');
    const wait: SetupWait = { identity, signal, installing: null, update: () => update('headset-setup') };
    this.setupWait = wait;
    try {
      for (;;) {
        signal.throwIfAborted();
        if (wait.installing) await wait.installing;
        signal.throwIfAborted();
        const status = await setup.status(identity);
        signal.throwIfAborted();
        if (wait.installing) continue;
        const missing = status.steps?.filter(step => step.state !== 'ready') ?? [];
        if (status.state === 'ready' && !missing.length) return;
        if (status.state === 'unavailable' || !missing.length) throw new Error(status.reason ?? 'Headset Setup could not be checked.');
        if (JSON.stringify(run.headsetSetup?.status) !== JSON.stringify(status)) {
          run.headsetSetup = { status, working: false };
          run.instruction = `Headset Setup: ${missing.map(step => step.label).join(', ')}.`;
          wait.update();
        }
        await pause(1000, undefined, { signal });
      }
    } finally {
      this.setupWait = null;
      delete run.headsetSetup;
      await wait.installing;
    }
  }

  private async installHeadsetTool(run: CheckRun, step: string, acceptTerms: boolean): Promise<Job> {
    const wait = this.setupWait, setup = this.ports.headsetSetup;
    if (!setup || !wait || wait.signal.aborted || !run.headsetSetup || wait.installing) throw new HttpError(409, 'This test is not waiting for a Headset Setup install.');
    const view = run.headsetSetup;
    view.working = true;
    const started = Promise.resolve().then(() => setup.install(wait.identity, step, acceptTerms, wait.signal));
    // The test waits for the admitted job independently of the browser that opened its progress dialog.
    wait.installing = started.then(job => setup.wait(job, wait.signal), () => null).then(() => {}).finally(() => {
      wait.installing = null;
      if (this.setupWait === wait) { view.working = false; wait.update(); }
    });
    wait.update();
    return started;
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
    const complete = (id: string) => {if (!run.completed.includes(id)) run.completed.push(id);};
    const update = (stage: string) => {
      if (events.length < 1000) events.push({ at: Date.now(), stage });
      const { headsetSetup: _liveSetup, ...saved } = run;
      const version = structuredClone(saved), evidence = structuredClone(observations), timeline = structuredClone(events);
      writes = writes.then(async () => { await archive.checkpoint(version, evidence, timeline); await archive.save(version); }).catch(error => { journalError = error; this.cancel?.abort(); });
      this.ports.log(`${run.check}: ${run.instruction}`); this.ports.changed(run.id);
    };
    const question = async (text: string, options: string[], recovery = false, display?: { question: string; settings?: string }, accepted?: (answer: string) => void, questionSignal = signal) => {
      questionSignal.throwIfAborted();
      run.prompt = { id: randomUUID(), question: display?.question ?? text, choices: options, recovery, settings:display?.settings }; run.instruction = text; run.displayInstruction = display?.question; update(recovery ? 'recovery' : 'observation');
      let stop: () => void = () => {};
      try { return await new Promise<string>((resolve, reject) => {
        this.respond = answer => { accepted?.(answer); resolve(answer); }; stop = () => reject(questionSignal.reason); questionSignal.addEventListener('abort', stop, { once:true });
      }); } finally { questionSignal.removeEventListener('abort', stop); this.respond = null; run.prompt = null; }
    };
    const io: CheckIO = {
      ownedOnly:true, signal, sessionHeader:this.leaseHeader!,
      prepareHeadsetPackage: identity => this.prepareHeadsetPackage(run, identity, signal, update),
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
      part: id => { if (!startedParts.includes(id)) startedParts.push(id); if (!bench && run.current && run.current !== id) complete(run.current); run.current = id; run.displayInstruction = undefined; update('part:'+id); },
      instruction: (text, preparation, displayInstruction, stage) => {
        if (signal.aborted) return;
        if (!run.current && preparation && run.preparation) {
          const stage = run.preparation.steps.indexOf(preparation);
          if (stage >= 0) run.preparation.current = stage;
        }
        run.instruction = text; run.displayInstruction = displayInstruction; update(stage ?? stageOf(text));
      },
      answer: (text, options, questionSignal, display) => question(text, options, false, display, answer => {
        if (answer === 'Could not tell') incomplete = true;
        observations.push({ part:run.current, attempt:run.attempt, question:diagnosticText(text), answer:diagnosticText(answer) });
        run.prompt = null; run.instruction = 'Answer saved. Preparing the next step.'; run.displayInstruction = undefined;
        update('answer');
      }, questionSignal),
      reading: (value,part) => {
        const evidence = shareReading(value);
        if (run.check === 'inputs' && (!evidence.diagnostic || evidence.hands === null)) incomplete = true;
        if ((run.check === 'mode' || run.check === 'eyes') && evidence.label === 'Output' && evidence.modeAvailable !== true) incomplete = true;
        if (run.check === 'pointer-input' && (evidence.saved ? evidence.saved.changed === null || evidence.saved.temporaryCleared === null : !evidence.diagnostic || evidence.hands === null)) incomplete = true;
        if (evidence.wake && (!evidence.wake.woke || !evidence.wake.handedBack || !evidence.wake.page || !evidence.wake.entry || !evidence.wake.drew || evidence.wake.lease === null || evidence.wake.wearer === null)) incomplete = true;
        if (evidence.label === 'Rendering' && (!evidence.renderBefore || evidence.renderAfter?.some(v=>!v || v.foveation === null))) incomplete = true;
        if (evidence.label === 'Benchmark replay' && evidence.trackingHz === null) incomplete = true;
        if (evidence.connection?.stopped) incomplete = true;
        if (missingResult(evidence)) incomplete = true;
        fault(brokenResult(evidence));
        if (evidence.movedOn || evidence.skipped) incomplete = true;
        if (evidence.installedBuild) run.build = evidence.installedBuild;
        observations.push({part:part ?? run.current,attempt:run.attempt,...evidence}); update('measurement');
      },
      measurements: outcome => {
        for (const text of outcome.faults ?? []) fault(diagnosticText(text));
        for (const text of (outcome.missing ?? []).map(diagnosticText)) { incomplete = true; if (!gaps.includes(text)) gaps.push(text); }
        for (const [index,phase] of (outcome.phases ?? []).entries()) {
          if (!phase.samples.some(s => Number.isFinite(s.pageFps))) incomplete = true;
          observations.push({ part:startedParts[index] ?? run.current, samples: phase.samples.map(sample => Object.fromEntries(Object.entries(sample).filter(([key,value]) => ['t','pageFps','frameMs','handsHz','hands','eyeW','eyeH'].includes(key) && typeof value === 'number' && Number.isFinite(value)))) });
        }
      },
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
          const parts = choices.find(c=>c.id === run.check)!.parts.filter(p=>run.part === 'all' || p.id === run.part);
          if (!parts.every(p=>run.completed.includes(p.id))) incomplete = true;
          run.outcome = faults.length ? 'failed' : incomplete ? 'incomplete' : 'recorded';
          run.instruction = faults.length ? faults.join(' ') : incomplete ? gaps.join(' ') || 'Required observations are missing.' : 'Measurements recorded.'; break;
        } catch (error) {
          signal.throwIfAborted();
          const reason = (error as Error).message; run.diagnostic = reason; run.instruction = reason; update('failed');
          if (run.attempt > 1 || run.current || /could not confirm cancellation|could not remove|could not close/i.test(reason)) throw error;
          if (await question(reason, ['Retry preparation','Save failure'], true) !== 'Retry preparation') throw error;
          run.attempt++; run.current = null; run.substeps = undefined; if (run.preparation) run.preparation.current = 0; run.instruction = 'Checking prerequisites again.'; update('retry');
        }
      }
    } catch (error) { run.outcome = signal.aborted ? 'stopped' : 'failed'; run.instruction = signal.aborted ? 'Stopped.' : (error as Error).message; }
    finally {
      this.note = null;
      // A Hands take still recording belongs to this run: it is saved before the run's report closes.
      await this.ports.endCaptures?.().catch(error => this.ports.log(`Could not end the capture: ${(error as Error).message}`));
      run.prompt = null; run.substeps = undefined; update(run.outcome); await writes;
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
      sendJson(res,200,{ catalog:choices, busy:!!recovery || this.ports.busy(), active:this.active, history, exe:this.exeChoice(), error:recovery ?? this.saveError }); return true;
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
    else if (route === '/headset-setup') {
      const run = this.active;
      if (!run || body.run !== run.id || run.check !== 'headset-package') throw new HttpError(409, 'This test is no longer waiting for Headset Setup.');
      if (typeof body.step !== 'string' || !/^[a-z0-9-]{1,40}$/.test(body.step) || typeof body.acceptTerms !== 'boolean') throw new HttpError(400, 'Choose a Headset Setup step and its licence acceptance.');
      const job = await this.installHeadsetTool(run, body.step, body.acceptTerms);
      sendJson(res, 202, { ...job, lines: undefined });
    } else if (route === '/answer' || route === '/stop' || route === '/next') {
      const run = this.active; if (!run || body.run !== run.id) throw new HttpError(409,'This run is no longer active.');
      if (route === '/stop') this.cancel?.abort();
      else if (route === '/next') {
        if (!this.next || this.next.signal.aborted || run.prompt) throw new HttpError(409,'This step cannot be moved on now.');
        run.canAdvance = false; this.next.abort(); this.ports.changed(run.id);
      } else {
        const value = body.answer;
        if (!run.prompt || body.prompt !== run.prompt.id || !this.respond || typeof value !== 'string' || !value.trim() || !run.prompt.choices.includes(value) && (run.prompt.recovery || value.length > 40 || /[\x00-\x1f]/.test(value))) throw new HttpError(409,'Answer the current question.');
        const accept = this.respond; this.respond = null; accept(value.trim());
      }
      sendJson(res,200,{ accepted:true });
    } else if (route === '/delete' && typeof body.run === 'string') {
      if (this.active?.id === body.run) throw new HttpError(409,'Stop the test before deleting its result.');
      await this.ports.archive.remove(body.run);
      sendJson(res,200,{ deleted:true });
    } else if (['/copy-file','/download-file'].includes(route) && typeof body.run === 'string' && typeof body.artifact === 'string') {
      if (route === '/copy-file') requireFileCopyHost(req, this.ports.port);
      const file = await this.ports.archive.file(body.run, body.artifact, false, true);
      if (route === '/copy-file') {
        await copyWindowsFile(file.full);
        sendJson(res,200,{copied:true});
      } else {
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
