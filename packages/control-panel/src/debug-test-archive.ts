import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { plainDirectoryParents, takeExclusiveLock, type ExclusiveLock } from './private-storage.ts';
import { diagnosticText, legacyDiagnosticLog } from './debug-test-diagnostics.ts';
import { parseHandTimeline } from './hand-timeline.ts';
import { isSharedResult, isTestLog, isTestTimeline, type CheckRun, type RunFile } from '../ui/shared/models/debug-tests.ts';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const checkId = /^[a-z0-9][a-z0-9-]{0,47}$/;
const keepMs = 30 * 24 * 3600000;
const captureName = /^pc-check-[a-z-]+-\d{4}-\d{2}-\d{2}-\d{6}(?:-[a-z0-9-]+)?\.(?:txt|json)$/;
/** Crash recovery reads these while a run is active; a finalized run no longer needs them. */
const programFiles = ['journal.json', 'evidence.json', 'copy.json'];
/** A text file over this is listed by name and size in Output instead of pasted; a normal run's log and report stay far under it. */
const outputLimit = 1024 * 1024;
const byteSize = (bytes: number) => bytes < 1024 ? `${bytes} B` : bytes < outputLimit ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / outputLimit).toFixed(1)} MB`;
export const appReference = (id: string) => createHash('sha256').update(id).digest('hex').slice(0, 24);

async function textFile(file: string, limit = 2 * 1024 * 1024): Promise<string> {
  await plainDirectoryParents(path.dirname(file));
  const link = await fs.lstat(file);
  if (!link.isFile() || link.nlink !== 1 || link.size > limit) throw new Error('Report is not a readable diagnostic file.');
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    if (stat.ino !== link.ino || stat.dev !== link.dev || stat.nlink !== 1 || stat.size > limit) throw new Error('Diagnostic file changed.');
    const bytes = Buffer.alloc(stat.size + 1), { bytesRead } = await handle.read(bytes);
    if (bytesRead !== stat.size) throw new Error('Diagnostic file changed while reading.');
    return bytes.toString('utf8', 0, bytesRead);
  } finally { await handle.close(); }
}
async function readJson<T>(file: string, missing: T): Promise<T> {
  try { return JSON.parse(await textFile(file)) as T; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return missing; throw error; }
}
async function atomicText(file: string, text: string, signal?: AbortSignal) {
  await plainDirectoryParents(path.dirname(file));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(temp, text, { flag: 'wx', mode: 0o600, signal });
    signal?.throwIfAborted();
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, { force: true }); }
}
const atomic = (file: string, value: unknown, signal?: AbortSignal) => atomicText(file, JSON.stringify(value, null, 2), signal);
const present = (file: string) => fs.lstat(file).then(() => true, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return false; throw error; });
const entriesOf = (folder: string) => fs.readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
  if (error.code === 'ENOENT') return [];
  throw error;
});
async function sameBytes(a: string, b: string) {
  const [left, right] = await Promise.all([fs.readFile(a), fs.readFile(b)]);
  return left.equals(right);
}
/** Moves one file, copying across volumes. False leaves the file where it was: it is busy, or a different file already has its name. */
async function moveFile(from: string, to: string): Promise<boolean> {
  const existing = await fs.lstat(to).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; });
  if (existing) {
    if (!existing.isFile() || !await sameBytes(from, to).catch(() => false)) return false;
    return fs.rm(from).then(() => true, () => false);
  }
  try { await fs.rename(from, to); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EXDEV') return false; }
  try { await fs.copyFile(from, to, fs.constants.COPYFILE_EXCL); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') await fs.rm(to, { force: true });
    return false;
  }
  // A source that cannot be removed now is identical to its copy, and the next start removes it.
  await fs.rm(from).catch(() => undefined);
  return true;
}
const knownFile = (name: string) => isTestLog(name) || captureName.test(name) || isTestTimeline(name) || name === 'observations.txt';
export interface PublishedRun { source: string; run: string; check: string; scope: string; app: string; build: string; platform: string; start: number; finalized: number; outcome: string; artifacts: string[]; manifest?: {id:string;bytes:number;sha256:string}[] }
type RunIdentity = Pick<CheckRun, 'id' | 'check'>;
type PrivateCopy = { projects: string; recycle(id: string, directory: string): Promise<void> };
/**
 * One folder per run, `<root>/<check>/<run>`, holds its report, logs and exports. The root keeps `source.json` and
 * `index.json`, the only files besides each `report.json` that another computer may read, and `local-index.json`, the
 * finalized runs as Results shows them, which never leaves this computer.
 */
export class TestArchive {
  readonly root: string;
  private readonly privateCopy?: PrivateCopy;
  /** Earlier versions split each run between `test-runs` and `test-captures` here; recovery moves them into `root`. */
  private readonly legacy?: string;
  private cached: { stamp: string; runs: CheckRun[] } | null = null;
  constructor(root: string, privateCopy?: PrivateCopy, legacy?: string) { this.root = root; this.privateCopy = privateCopy; this.legacy = legacy; }
  // A run finishing and a result being deleted both rewrite the index from what they read: one at a time, neither loses
  // the other's change.
  private indexWrites: Promise<unknown> = Promise.resolve();
  private serial<T>(write: () => Promise<T>): Promise<T> {
    const next = this.indexWrites.then(write, write);
    this.indexWrites = next.catch(() => undefined);
    return next;
  }
  private get activeFile() { return path.join(this.root, 'active.json'); }
  async reserveCopy(run: RunIdentity, directory: string) {
    if (!this.privateCopy) throw new Error('No workspace for disposable copies.');
    const projects = await fs.realpath(this.privateCopy.projects), id=path.basename(directory);
    if (!uuid.test(run.id) || !['pc-test-','pc-headset-','pc-headset-package-'].some(prefix=>id===prefix+run.id)) throw new Error('Invalid diagnostic copy identity.');
    const relative=path.relative(projects,directory), parts=relative.split(path.sep);
    if (parts.length!==3 || parts[0]!=='projects' || parts[2]!==id) throw new Error('Invalid diagnostic copy location.');
    await plainDirectoryParents(directory);
    const stat=await fs.stat(directory,{bigint:true});
    await atomic(path.join(this.folder(run),'copy.json'), {projects,relative,id,identity:`${stat.dev}:${stat.ino}:${stat.birthtimeNs}`});
  }
  private async recoverCopy(run: RunIdentity) {
    const file=path.join(this.folder(run),'copy.json');
    const copy=await readJson<{projects:string;relative:string;id:string;identity:string}|null>(file,null);
    if (!copy || !this.privateCopy) return;
    const parts=copy.relative.split(path.sep);
    if (!path.isAbsolute(copy.projects) || parts.length!==3 || parts[0]!=='projects' || !parts[1] || ['.','..'].includes(parts[1]) || parts[2]!==copy.id || !['pc-test-','pc-headset-','pc-headset-package-'].some(prefix=>copy.id===prefix+run.id)) throw new Error('Invalid interrupted copy receipt.');
    const owner = await fs.realpath(copy.projects).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    // A moved workspace no longer owns a copy at the recorded path. Never search another workspace for it.
    if (owner === null) { await fs.rm(file, {force:true}); return; }
    if (owner !== copy.projects || owner !== await fs.realpath(this.privateCopy.projects)) throw new Error(`Open the workspace that owns the interrupted test to recover its disposable copy: ${copy.projects}`);
    const dir=path.join(copy.projects,copy.relative);
    await plainDirectoryParents(dir);
    const stat=await fs.lstat(dir,{bigint:true}).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT') return null; throw e;});
    // A replacement may have the same folder and project id. Never recycle it with the old lease.
    if (stat?.isDirectory() && `${stat.dev}:${stat.ino}:${stat.birthtimeNs}`===copy.identity) await this.privateCopy.recycle(copy.id,dir);
    await fs.rm(file,{force:true});
  }
  async lock() {
    await plainDirectoryParents(this.root); await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    return takeExclusiveLock(path.join(this.root, 'session.lock'), { waitMs: 0, describe: 'Another diagnostic run' });
  }
  async source(signal?: AbortSignal) {
    const file = path.join(this.root, 'source.json'); let source = await readJson<string | null>(file, null);
    if (source === null) {
      // Saved references name the source, so a computer keeps the one its earlier runs were saved under.
      const earlier = this.legacy ? await readJson<unknown>(path.join(this.legacy, 'test-runs', 'source.json'), null).catch(() => null) : null;
      source = typeof earlier === 'string' && uuid.test(earlier) ? earlier : randomUUID();
      await atomic(file, source, signal);
    }
    if (!uuid.test(source)) throw new Error('Invalid diagnostic source identity.');
    return source;
  }
  folder(run: RunIdentity) {
    if (!uuid.test(run.id)) throw new Error('Invalid run identity.');
    if (!checkId.test(run.check)) throw new Error('Invalid test identity.');
    return path.join(this.root, run.check, run.id);
  }
  /** A new, private folder inside the run's own result for media a test keeps (clips and pictures); deleting the result deletes it. */
  async mediaFolder(run: RunIdentity, label: string) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(label)) throw new HttpError(400, 'Invalid media folder name.');
    const parent = path.join(this.folder(run), 'media');
    await plainDirectoryParents(parent); await fs.mkdir(parent, { recursive: true, mode: 0o700 });
    const folder = path.join(parent, label);
    await fs.mkdir(folder, { mode: 0o700 });
    await plainDirectoryParents(folder);
    return folder;
  }
  async begin(run: CheckRun, signal?: AbortSignal) {
    const folder = this.folder(run); await plainDirectoryParents(folder); await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    await this.save(run, signal); await atomic(this.activeFile, run, signal);
  }
  save(run: CheckRun, signal?: AbortSignal) { return atomic(path.join(this.folder(run), 'journal.json'), run, signal); }
  async recoverIfIdle() {
    const legacy = this.legacy ? await present(path.join(this.legacy, 'test-runs')) || await present(path.join(this.legacy, 'test-captures')) : false;
    if (!legacy && !await readJson(this.activeFile, null) && !(await this.index()).some(row=>row.finalized < Date.now()-keepMs)) return;
    let lease;
    try { lease = await this.lock(); } catch { return; }
    try { await this.recover(); } finally { await lease.release(); }
  }
  async recover() {
    await this.recoverActive();
    if (await this.migrate()) await this.recoverActive();
    await this.serial(async () => {
      const rows=await this.index();
      if (rows.length>100 || rows.some(row=>row.finalized < Date.now()-keepMs)) await this.retain(rows, await this.locals());
    });
  }
  private async recoverActive() {
    const admission = await readJson<CheckRun | null>(this.activeFile, null);
    if (!admission) return;
    if (typeof admission !== 'object' || !uuid.test(admission.id) || !checkId.test(admission.check)) throw new Error('Invalid interrupted run record.');
    let run: CheckRun | null = null;
    try { run = await readJson<CheckRun | null>(path.join(this.folder(admission),'journal.json'),null); }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    if (!run || run.id!==admission.id || run.check!==admission.check || !Array.isArray(run.completed)) run = {...admission, status:'Running'};
    await this.recoverCopy(admission);
    if (run.status !== 'Done') { run.status = 'Done'; run.outcome = 'interrupted'; run.prompt = null; run.instruction = 'Interrupted before completion. Check the last preparation or run stage before retrying.'; }
    if ((await this.index()).some(row => row.run === admission.id)) { await this.dropProgramFiles(admission); await atomic(this.activeFile, null); return; }
    const partial = await readJson(path.join(this.folder(admission),'evidence.json'), {observations:[],events:[]}).catch(e=>{if(e instanceof SyntaxError)return {observations:[],events:[]};throw e;});
    await this.finish(run, partial.observations, partial.events);
  }
  checkpoint(run: CheckRun, observations: unknown[], events: {at:number;stage:string}[], signal?: AbortSignal) {
    return atomic(path.join(this.folder(run),'evidence.json'), { observations, events }, signal);
  }
  async index() { return readJson<PublishedRun[]>(path.join(this.root, 'index.json'), []); }
  private async locals() { return readJson<CheckRun[]>(path.join(this.root, 'local-index.json'), []); }
  /** Changes whenever either index is replaced, by this panel or another one sharing the folder. */
  private async stamp() {
    return (await Promise.all(['index.json', 'local-index.json'].map(name => fs.stat(path.join(this.root, name), { bigint: true }).then(
      stat => `${stat.ino}:${stat.size}:${stat.mtimeNs}`,
      (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return '-'; throw error; })))).join('|');
  }
  /** The saved results, read again only after an index changed: a state read during a run opens no saved file. */
  history() {
    // A read waits for index writes: on Windows a read holding an index open makes its replacement fail with EPERM, which
    // saved a finishing run as interrupted, and a read during the replacement failed the panel's state read.
    return this.serial(() => this.savedRuns());
  }
  private async savedRuns(): Promise<CheckRun[]> {
    const stamp = await this.stamp();
    if (this.cached?.stamp !== stamp) {
      const [rows, locals] = await Promise.all([this.index(), this.locals()]);
      const byId = new Map(locals.map(run => [run.id, run]));
      const runs = rows.slice(0, 100).flatMap(row => {
        const run = byId.get(row.run);
        if (!run || run.status !== 'Done' || run.check !== row.check) return [];
        return [{ ...run, finalized: row.finalized }];
      });
      this.cached = { stamp, runs };
    }
    return this.cached.runs.filter(run => run.finalized! >= Date.now() - keepMs);
  }
  /**
   * The recording folder of the newest Camera recording result that still holds one, which the Turn wait and Tracker
   * tuning tests replay; null when no result keeps one.
   */
  async recording(): Promise<string | null> {
    for (const run of await this.history()) {
      if (run.check !== 'record' || run.outcome !== 'recorded') continue;
      const folder = this.folder(run);
      for (const entry of await entriesOf(folder)) {
        const recording = path.join(folder, entry.name);
        if (entry.isDirectory() && entry.name.endsWith('-recording') && (await entriesOf(recording)).length) return recording;
      }
    }
    return null;
  }
  private async listFiles(folder: string) {
    const files: RunFile[] = [];
    for (const entry of await entriesOf(folder)) if (entry.isFile() && knownFile(entry.name)) files.push({ id: `local-${files.length + 1}`, name: entry.name });
    return files;
  }
  async finish(run: CheckRun, observations: unknown[], events: { at: number; stage: string }[], notes: { reason?: string; output?: { at: number; line: string }[] } = {}, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const source = await this.source(signal), folder = this.folder(run), now = Date.now();
    const report: PublishedRun = { source, run: run.id, check: run.check, scope: run.part, app: appReference(run.app), build: run.build, platform: run.platform, start: run.start, finalized: now, outcome: run.outcome, artifacts: ['report'] };
    const reference = `xrbuild-log://v1/${source}/${run.id}/report`;
    const files: RunFile[] = [{ id: 'report', name: 'report.json', reference }, ...await this.listFiles(folder)];
    const payload = { ...report, reference, ...(run.diagnostic ? { diagnostic: diagnosticText(run.diagnostic) } : {}), completed: run.completed, ...(run.steps ? { steps: run.steps } : {}), attempts: run.attempt, ...notes, observations, events };
    const bytes = Buffer.from(JSON.stringify(payload, null, 2));
    if (bytes.length > 2*1024*1024) throw new Error('Report exceeds publication limit.');
    await atomicText(path.join(folder, 'report.json'), bytes.toString(), signal);
    report.manifest = [{id:'report',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}];
    run.files = files;
    // The local entry goes first: until the shared index names the run, recovery finalizes it again from its journal.
    await this.serial(async () => {
      const locals = (await this.locals()).filter(local => local.id !== run.id);
      const prior = (await this.index()).filter(row => row.run !== run.id);
      await this.retain([report,...prior], [{...run, finalized: now}, ...locals], signal);
    });
    await this.dropProgramFiles(run, signal);
    await atomic(this.activeFile, null, signal);
  }
  private async dropProgramFiles(run: RunIdentity, signal?: AbortSignal) {
    for (const name of programFiles) { signal?.throwIfAborted(); await fs.rm(path.join(this.folder(run), name), { force: true }); }
  }
  /** Deletes a finished run's folder, then its entry, as retention does. */
  remove(runId: string) {
    if (!uuid.test(runId)) throw new HttpError(400, 'Invalid run identity.');
    return this.serial(async () => {
      const rows = await this.index(), row = rows.find(row => row.run === runId);
      if (!row) throw new HttpError(404, 'This result was already deleted.');
      await this.discard(row);
      await this.writeIndexes(rows.filter(row => row.run !== runId), (await this.locals()).filter(run => run.id !== runId));
      await this.tidyLegacy();
    });
  }
  /**
   * Deletes every saved result of one test, each as `remove` does (its folder inside the results folder, never through a
   * link). A result whose files cannot be deleted stays listed; its id is returned in `failed` with the reason.
   */
  async removeAll(check: string) {
    if (!checkId.test(check)) throw new HttpError(400, 'Invalid test.');
    return this.serial(async () => {
      const rows = await this.index(), locals = await this.locals(), gone = new Set<string>(), failed: { run: string; reason: string }[] = [];
      for (const row of rows.filter(row => row.check === check)) {
        try { await this.discard(row); gone.add(row.run); } catch (error) { failed.push({ run: row.run, reason: (error as Error).message }); }
      }
      await this.writeIndexes(rows.filter(row => !gone.has(row.run)), locals.filter(run => !gone.has(run.id)));
      await this.tidyLegacy();
      return { deleted: gone.size, failed };
    });
  }
  private async discard(row: PublishedRun) {
    if (!uuid.test(row.run)) return;
    const folders = checkId.test(row.check) ? [this.folder({ id: row.run, check: row.check })] : [];
    if (this.legacy) folders.push(path.join(this.legacy, 'test-runs', row.run), path.join(this.legacy, 'test-captures', row.run));
    for (const folder of folders) { await plainDirectoryParents(folder); await fs.rm(folder, { recursive: true, force: true }); }
    // A test's folder goes with its last run; one still holding a run is not empty and stays.
    if (checkId.test(row.check)) await fs.rmdir(path.join(this.root, row.check)).catch(() => undefined);
  }
  private async writeIndexes(rows: PublishedRun[], locals: CheckRun[], signal?: AbortSignal) {
    this.cached = null;
    await atomic(path.join(this.root, 'local-index.json'), locals, signal);
    await atomic(path.join(this.root, 'index.json'), rows, signal);
  }
  private async retain(rows: PublishedRun[], locals: CheckRun[], signal?: AbortSignal) {
    const retained = rows.filter(row=>row.finalized >= Date.now()-keepMs).slice(0,100);
    // Retire each folder before dropping its index entry, so an interrupted cleanup is retried.
    for (const old of rows.filter(row=>!retained.some(current=>current.run===row.run))) { signal?.throwIfAborted(); await this.discard(old); }
    if (rows.length || retained.length) await this.writeIndexes(retained, locals.filter(run => retained.some(row => row.run === run.id)), signal);
  }
  /**
   * Moves what earlier versions saved in `test-runs` and `test-captures` into each run's folder, once. A file that cannot
   * be moved stays where it is and stays listed there; a later start tries it again. True when an interrupted run was
   * moved and still needs recovery.
   */
  private async migrate(): Promise<boolean> {
    if (!this.legacy) return false;
    const oldRuns = path.join(this.legacy, 'test-runs'), oldCaptures = path.join(this.legacy, 'test-captures');
    if (!await present(oldRuns) && !await present(oldCaptures)) return false;
    let lease: ExclusiveLock | null = null, active = false;
    try {
      // An earlier version still running a test holds this lock; its runs move on a later start.
      if (await present(oldCaptures)) {
        await plainDirectoryParents(oldCaptures);
        lease = await takeExclusiveLock(path.join(oldCaptures, 'session.lock'), { waitMs: 0, describe: 'An earlier diagnostic run' });
      }
    } catch { return false; }
    try {
      await this.serial(async () => {
        const oldIndex = path.join(oldRuns, 'index.json');
        const legacyRows = await readJson<PublishedRun[]>(oldIndex, []).catch(() => null);
        const rows = await this.index(), locals = await this.locals(), earlier = [...locals];
        const source = await this.source();
        const admission = await readJson<CheckRun | string | null>(path.join(oldCaptures, 'active.json'), null).catch(() => null);
        const activeId = typeof admission === 'string' ? admission : admission?.id;
        const left: PublishedRun[] = [], retire: string[] = [];
        for (const row of legacyRows ?? []) {
          if (!row || !uuid.test(row.run) || !checkId.test(row.check) || typeof row.finalized !== 'number') { left.push(row); continue; }
          if (rows.some(current => current.run === row.run)) continue;
          const journal = await readJson<CheckRun | null>(path.join(oldCaptures, row.run, 'journal.json'), null).catch(() => null);
          const files = await this.moveLegacy({ id: row.run, check: row.check }, retire);
          const base = journal && journal.id === row.run && journal.status === 'Done' && Array.isArray(journal.files) ? journal : await this.fromReport(row, files);
          const reference = base.files.find(file => file.id === 'report')?.reference ?? `xrbuild-log://v1/${row.source}/${row.run}/report`;
          rows.push(row);
          const report = files.find(file => file.name === 'report.json' && file.location);
          locals.push({ ...base, check: row.check, finalized: row.finalized, files: [{ id: 'report', name: 'report.json', reference, ...(report ? { location: report.location } : {}) }, ...files.filter(file => file.name !== 'report.json').map((file, index) => ({ ...file, id: `local-${index + 1}` }))] });
        }
        // Files a previous move left behind, or copies a cross-volume move could not remove, belong to runs already here.
        for (const local of earlier) {
          if (!local.files.some(file => file.location) && !await present(path.join(oldRuns, local.id)) && !await present(path.join(oldCaptures, local.id))) continue;
          if (!checkId.test(local.check) || !uuid.test(local.id)) continue;
          const files = await this.moveLegacy(local, retire);
          local.files = local.files.map(file => {
            if (!file.location) return file;
            const now = files.find(current => current.name === file.name);
            return now?.location ? { ...file, location: now.location } : { id: file.id, name: file.name, ...(file.reference ? { reference: file.reference } : {}) };
          });
        }
        rows.sort((a, b) => b.finalized - a.finalized);
        await this.retain(rows, locals);
        if (legacyRows && !left.length) await fs.rm(oldIndex, { force: true });
        else if (legacyRows && left.length !== legacyRows.length) await atomic(oldIndex, left);
        if (activeId && uuid.test(activeId) && !rows.some(row => row.run === activeId) && !await readJson(this.activeFile, null)) {
          const journal = await readJson<CheckRun | null>(path.join(oldCaptures, activeId, 'journal.json'), null).catch(() => null);
          const run: CheckRun = journal?.id === activeId ? journal : typeof admission === 'object' && admission ? admission : { id:activeId, check:'unknown', part:'unknown', app:'', platform:'unknown', build:'unavailable', start:0, status:'Running', outcome:'running', current:null, completed:[], attempt:1, instruction:'', prompt:null, files:[] };
          if (!checkId.test(run.check)) run.check = 'unknown';
          const folder = this.folder(run); await plainDirectoryParents(folder); await fs.mkdir(folder, { recursive: true, mode: 0o700 });
          await this.moveLegacy(run, [], true);
          await atomic(this.activeFile, run);
          active = true;
        }
        // An interrupted run that could not move yet keeps its marker for the next start.
        if (!activeId || active || rows.some(row => row.run === activeId)) await fs.rm(path.join(oldCaptures, 'active.json'), { force: true });
        for (const file of retire) await fs.rm(file, { force: true });
        if (source === await readJson(path.join(oldRuns, 'source.json'), null).catch(() => null)) await fs.rm(path.join(oldRuns, 'source.json'), { force: true });
        for (const id of [...locals.map(local => local.id), ...(active && activeId ? [activeId] : [])]) for (const folder of [oldRuns, oldCaptures]) await fs.rmdir(path.join(folder, id)).catch(() => undefined);
      });
    } finally { await lease?.release(); }
    await this.tidyLegacy();
    return active;
  }
  /** Moves one run's earlier files into its folder and lists its result files, with those that had to stay behind. */
  private async moveLegacy(run: RunIdentity, retire: string[], withProgramFiles = false): Promise<RunFile[]> {
    const folder = this.folder(run), kept: RunFile[] = [];
    await plainDirectoryParents(folder); await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    for (const location of ['test-runs', 'test-captures'] as const) {
      const from = path.join(this.legacy!, location, run.id);
      await plainDirectoryParents(from);
      for (const entry of await entriesOf(from)) {
        const file = path.join(from, entry.name);
        // Shared copies and zips are made again from the originals when they are next asked for.
        if (entry.isDirectory() && (entry.name === 'shared' || entry.name.startsWith('.zip-'))) { await fs.rm(file, { recursive: true, force: true }); continue; }
        if (!entry.isFile()) continue;
        if (!withProgramFiles && (programFiles.includes(entry.name) || /^pc-check-.*\.zip$/.test(entry.name))) { retire.push(file); continue; }
        if (!await moveFile(file, path.join(folder, entry.name)) && (knownFile(entry.name) || entry.name === 'report.json')) kept.push({ id: '', name: entry.name, location });
      }
    }
    const moved = (await this.listFiles(folder)).filter(file => !kept.some(other => other.name === file.name));
    return [...(await present(path.join(folder, 'report.json')) ? [{ id: 'report', name: 'report.json' }] : []), ...moved, ...kept];
  }
  /** A run saved without a journal by an earlier version keeps what its report says. */
  private async fromReport(row: PublishedRun, files: RunFile[]): Promise<CheckRun> {
    const location = files.find(file => file.name === 'report.json')?.location;
    const full = location ? path.join(this.legacy!, location, row.run, 'report.json') : path.join(this.folder({ id: row.run, check: row.check }), 'report.json');
    type Report = { completed?: unknown; steps?: unknown; attempts?: unknown; reason?: unknown };
    const report = await readJson<Report>(full, {}).catch(() => ({} as Report)), outcomes = ['recorded','failed','incomplete','stopped','interrupted'] as const;
    const outcome = outcomes.find(value => value === row.outcome) ?? 'interrupted';
    const steps = report.steps && typeof report.steps === 'object' ? Object.entries(report.steps).filter((entry): entry is [string, typeof outcomes[number]] => outcomes.includes(entry[1])) : undefined;
    return { id: row.run, check: row.check, part: row.scope, app: '', platform: row.platform, build: row.build, start: row.start, status: 'Done', outcome, current: null,
      completed: Array.isArray(report.completed) ? report.completed.filter((id): id is string => typeof id === 'string') : [], attempt: Number.isSafeInteger(report.attempts) ? report.attempts as number : 1,
      ...(steps ? { steps: Object.fromEntries(steps) } : {}), instruction: typeof report.reason === 'string' ? report.reason : '', prompt: null, files: [] };
  }
  /** Removes the earlier layout's folders once nothing is left in them. */
  private async tidyLegacy() {
    if (!this.legacy) return;
    for (const folder of [path.join(this.legacy, 'test-runs'), path.join(this.legacy, 'test-captures'), this.legacy]) await fs.rmdir(folder).catch(() => undefined);
  }
  async file(runId: string, artifact: string, content: boolean, share = false): Promise<{ full: string; name: string; text?: string }> {
    return this.serial(async () => {
      const run = (await this.savedRuns()).find(run => run.id === runId);
      const file = run?.files.find(file => file.id === artifact);
      if (!file || !run || (!isSharedResult(file) && !captureName.test(file.name))) throw new HttpError(404, 'The saved diagnostic file was not found.');
      return this.savedFile(run, file, content, share);
    });
  }
  private fileFolder(run: CheckRun, file: RunFile) {
    if (!file.location) return this.folder(run);
    if (!this.legacy) throw new HttpError(404, 'The saved diagnostic file was not found.');
    return path.join(this.legacy, file.location, run.id);
  }
  /** A saved run's folder, for opening it in Explorer. */
  async runFolder(runId: string) {
    return this.serial(async () => {
      const run = (await this.savedRuns()).find(run => run.id === runId);
      if (!run) throw new HttpError(404, 'The saved result was not found.');
      const folder = this.folder(run);
      await plainDirectoryParents(folder);
      return folder;
    });
  }
  /**
   * Every text file of a saved run as one text for pasting: the readable log first, the report last, each under a heading
   * with its name and redacted as a shared copy is. A file that is not text, a raw timeline and a file over the limit are
   * listed with their size at the end instead.
   */
  async output(runId: string): Promise<{ text: string; folder: string }> {
    return this.serial(async () => {
      const run = (await this.savedRuns()).find(run => run.id === runId);
      if (!run) throw new HttpError(404, 'The saved result was not found.');
      const folder = this.folder(run), listed = new Set<string>(), parts: string[] = [], left: string[] = [];
      const rank = (file: RunFile) => file.id === 'report' ? 3 : isTestLog(file.name) ? 0 : file.name === 'observations.txt' ? 1 : 2;
      const files = run.files.filter(isSharedResult).map((file, index) => ({ file, index })).sort((a, b) => rank(a.file) - rank(b.file) || a.index - b.index);
      for (const { file } of files) {
        listed.add(file.name);
        const size = (await fs.lstat(path.join(this.fileFolder(run, file), file.name))).size;
        if (isTestTimeline(file.name) || size > outputLimit) { left.push(`${file.name} (${byteSize(size)})`); continue; }
        const saved = await this.savedFile(run, file, false, true);
        parts.push(`===== ${file.name} =====\n${(await textFile(saved.full, outputLimit * 2)).trimEnd()}\n`);
      }
      for (const entry of await entriesOf(folder)) {
        if (!entry.isFile() || listed.has(entry.name) || programFiles.includes(entry.name) || /^pc-check-.*\.zip$/.test(entry.name)) continue;
        left.push(`${entry.name} (${byteSize((await fs.lstat(path.join(folder, entry.name))).size)})`);
      }
      if (left.length) parts.push(`===== Not included; attach these files from the run's folder (folder icon below) =====\n${left.join('\n')}\n`);
      return { text: parts.join('\n'), folder: path.basename(folder) };
    });
  }
  private async savedFile(run: CheckRun, file: RunFile, content: boolean, share: boolean): Promise<{ full: string; name: string; text?: string }> {
    const artifact = file.id;
    if (share && !isSharedResult(file)) throw new HttpError(403, 'Only shareable test artifacts can be copied or downloaded.');
    const full = path.join(this.fileFolder(run, file), file.name);
    await plainDirectoryParents(path.dirname(full));
    const stat = await fs.lstat(full);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('The exact file is no longer available.');
    if (content && artifact !== 'report') throw new HttpError(403,'Raw captures are local only.');
    // Copies made for sharing sit beside the originals, under the run's own folder.
    const shared = path.join(this.folder(run), 'shared', ...(file.location ? [file.location] : []), file.name);
    if (artifact === 'report') {
      const manifest = (await this.index()).find(row=>row.run===run.id)?.manifest?.find(item=>item.id==='report');
      const text = await textFile(full);
      if (!manifest || manifest.bytes !== Buffer.byteLength(text) || createHash('sha256').update(text).digest('hex') !== manifest.sha256) throw new HttpError(409,'The report no longer matches the saved manifest.');
      const report = JSON.parse(text) as { reference?: string };
      if (share && !report.reference) {
        const enriched = { ...report, reference: file.reference };
        await atomic(shared, enriched);
        return { full: shared, name: 'report.json', ...(content ? { text: JSON.stringify(enriched, null, 2) } : {}) };
      }
      return { full, name: 'report.json', ...(content ? {text} : {}) };
    }
    if (share && (file.name === 'observations.txt' || isTestTimeline(file.name) || !run.shareableLog)) {
      // A timeline export carries its numeric readings, not the app name or machine details in its wrapper.
      if (isTestTimeline(file.name)) {
        await atomic(shared, parseHandTimeline(Buffer.from(await textFile(full, 13 * 1024 * 1024))));
      } else {
        const observations = await this.shareableObservations(run);
        const text = file.name === 'observations.txt' ? observations.map(({question,answer})=>`${question}\n${answer}\n`).join('')
          : legacyDiagnosticLog(await textFile(full, 64 * 1024 * 1024), observations);
        await atomicText(shared, text);
      }
      return { full: shared, name: file.name };
    }
    return { full, name: file.name };
  }
  private async shareableObservations(run: CheckRun) {
    const report = await this.savedFile(run, run.files.find(file => file.id === 'report')!, true, true);
    const { observations } = JSON.parse(report.text!) as { observations?: { question?: string; answer?: string }[] };
    return (observations ?? []).flatMap(({ question, answer }) =>
      typeof question === 'string' && typeof answer === 'string' && question !== 'Capture taken' ? [{question,answer}] : []);
  }
}
