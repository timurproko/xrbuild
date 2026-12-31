import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { plainDirectoryParents, takeExclusiveLock } from './private-storage.ts';
import { fileStamp } from '@xr-build/pc-checks/engine';
import { diagnosticText, legacyDiagnosticLog } from './debug-test-diagnostics.ts';
import { parseHandTimeline } from './hand-timeline.ts';
import { writeFolderZip } from './zip-writer.ts';
import { isSharedResult, isTestLog, isTestTimeline, type CheckRun, type RunFile } from '../ui/shared/models/debug-tests.ts';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const keepMs = 30 * 24 * 3600000;
const captureName = /^pc-check-[a-z-]+-\d{4}-\d{2}-\d{2}-\d{6}(?:-[a-z0-9-]+)?\.(?:txt|json)$/;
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
async function atomicText(file: string, text: string) {
  await plainDirectoryParents(path.dirname(file));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try { await fs.writeFile(temp, text, { flag: 'wx', mode: 0o600 }); await fs.rename(temp, file); }
  finally { await fs.rm(temp, { force: true }); }
}
const atomic = (file: string, value: unknown) => atomicText(file, JSON.stringify(value, null, 2));
export interface PublishedRun { source: string; run: string; check: string; scope: string; app: string; build: string; platform: string; start: number; finalized: number; outcome: string; artifacts: string[]; manifest?: {id:string;bytes:number;sha256:string}[] }
export class TestArchive {
  readonly publicRoot: string;
  readonly local: string;
  constructor(root: string, privateCopy?: {projects: string; recycle(id: string, directory: string): Promise<void>}) { this.privateCopy = privateCopy; this.publicRoot = path.join(root, 'test-runs'); this.local = path.join(root, 'test-captures'); }
  private readonly privateCopy?: {projects: string; recycle(id: string, directory: string): Promise<void>};
  // A run finishing and a result being deleted both rewrite the index from what they read: one at a time, neither loses
  // the other's change.
  private indexWrites: Promise<unknown> = Promise.resolve();
  private serial<T>(write: () => Promise<T>): Promise<T> {
    const next = this.indexWrites.then(write, write);
    this.indexWrites = next.catch(() => undefined);
    return next;
  }
  async reserveCopy(run: string, directory: string) {
    if (!this.privateCopy) throw new Error('No workspace for disposable copies.');
    const projects = await fs.realpath(this.privateCopy.projects), id=path.basename(directory);
    if (!uuid.test(run) || !['pc-test-','pc-headset-','pc-headset-package-'].some(prefix=>id===prefix+run)) throw new Error('Invalid diagnostic copy identity.');
    const relative=path.relative(projects,directory), parts=relative.split(path.sep);
    if (parts.length!==3 || parts[0]!=='projects' || parts[2]!==id) throw new Error('Invalid diagnostic copy location.');
    await plainDirectoryParents(directory);
    const stat=await fs.stat(directory,{bigint:true});
    await atomic(path.join(this.folder(run),'copy.json'), {projects,relative,id,identity:`${stat.dev}:${stat.ino}:${stat.birthtimeNs}`});
  }
  private async recoverCopy(run: string) {
    const file=path.join(this.folder(run),'copy.json');
    const copy=await readJson<{projects:string;relative:string;id:string;identity:string}|null>(file,null);
    if (!copy || !this.privateCopy) return;
    const parts=copy.relative.split(path.sep);
    if (!path.isAbsolute(copy.projects) || parts.length!==3 || parts[0]!=='projects' || !parts[1] || ['.','..'].includes(parts[1]) || parts[2]!==copy.id || !['pc-test-','pc-headset-','pc-headset-package-'].some(prefix=>copy.id===prefix+run)) throw new Error('Invalid interrupted copy receipt.');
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
    await plainDirectoryParents(this.local); await fs.mkdir(this.local, { recursive: true, mode: 0o700 });
    return takeExclusiveLock(path.join(this.local, 'session.lock'), { waitMs: 0, describe: 'Another diagnostic run' });
  }
  async source() {
    const file = path.join(this.publicRoot, 'source.json'); let source = await readJson<string | null>(file, null);
    if (source === null) { source = randomUUID(); await atomic(file, source); }
    if (!uuid.test(source)) throw new Error('Invalid diagnostic source identity.');
    return source;
  }
  folder(id: string) { if (!uuid.test(id)) throw new Error('Invalid run identity.'); return path.join(this.local, id); }
  async begin(run: CheckRun) {
    const folder = this.folder(run.id); await plainDirectoryParents(folder); await fs.mkdir(folder, { mode: 0o700 });
    await this.save(run); await atomic(path.join(this.local, 'active.json'), run);
  }
  save(run: CheckRun) { return atomic(path.join(this.folder(run.id), 'journal.json'), run); }
  async recoverIfIdle() {
    if (!await readJson(path.join(this.local, 'active.json'), null) && !(await this.index()).some(row=>row.finalized < Date.now()-keepMs)) return;
    let lease;
    try { lease = await this.lock(); } catch { return; }
    try { await this.recover(); } finally { await lease.release(); }
  }
  async recover() {
    const admission = await readJson<CheckRun | string | null>(path.join(this.local, 'active.json'), null);
    if (!admission) {
      await this.serial(async () => {
        const rows=await this.index();
        if (rows.length>100 || rows.some(row=>row.finalized < Date.now()-keepMs)) await this.retain(rows);
      });
      return;
    }
    const active = typeof admission === 'string' ? admission : admission.id;
    let run: CheckRun | null = null;
    try { run = await readJson<CheckRun | null>(path.join(this.folder(active),'journal.json'),null); }
    catch (error) { if (!(error instanceof SyntaxError)) throw error; }
    if (!run || run.id!==active || !Array.isArray(run.completed)) {
      run = typeof admission !== 'string' ? {...admission} : {id:active,check:'unknown',part:'unknown',app:'',platform:'unknown',build:'unavailable',start:0,status:'Running',outcome:'running',current:null,completed:[],attempt:1,instruction:'',prompt:null,files:[]};
      run.status='Running';
    }
    await this.recoverCopy(active);
    if (run.status !== 'Done') { run.status = 'Done'; run.outcome = 'interrupted'; run.prompt = null; run.instruction = 'Interrupted before completion. Check the last preparation or run stage before retrying.'; }
    if ((await this.index()).some(row => row.run === active)) { await atomic(path.join(this.local, 'active.json'), null); return; }
    const partial = await readJson(path.join(this.folder(active),'evidence.json'), {observations:[],events:[]}).catch(e=>{if(e instanceof SyntaxError)return {observations:[],events:[]};throw e;});
    await this.finish(run, partial.observations, partial.events);
  }
  checkpoint(run: CheckRun, observations: unknown[], events: {at:number;stage:string}[]) {
    return atomic(path.join(this.folder(run.id),'evidence.json'), { observations, events });
  }
  async index() { return readJson<PublishedRun[]>(path.join(this.publicRoot, 'index.json'), []); }
  async history() {
    const index = await this.index();
    return (await Promise.all(index.filter(row => row.finalized >= Date.now() - keepMs).slice(0, 100).map(row => this.finalizedRun(row))))
      .filter(run => run !== null);
  }
  private artifactFolder(run: string, location?: RunFile['location']) {
    return location === 'test-runs' ? path.join(this.publicRoot, run) : this.folder(run);
  }
  private async finalizedRun(row: PublishedRun) {
    const run = await readJson<CheckRun | null>(path.join(this.folder(row.run), 'journal.json'), null);
    if (!run || run.status !== 'Done' || run.id !== row.run) return null;
    const files: RunFile[] = [{ id:'archive', name:`pc-check-${row.check}-${fileStamp(new Date(row.start))}.zip` }, ...run.files];
    // Older journals did not list every saved export. Read only known diagnostic outputs within the two finalized roots.
    for (const location of ['test-runs','test-captures'] as const) {
      const folder = this.artifactFolder(row.run, location);
      await plainDirectoryParents(folder);
      const entries = await fs.readdir(folder, {withFileTypes:true}).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      });
      for (const entry of entries) {
        const name = entry.name;
        if (!entry.isFile() || !isSharedResult({id:'',name}) || files.some(file => file.name === name && (file.location ?? 'test-captures') === location)) continue;
        files.push({id:`${location}:${name}`,name,location});
      }
    }
    return {...run,finalized:row.finalized,files};
  }
  async finish(run: CheckRun, observations: unknown[], events: { at: number; stage: string }[], notes: { reason?: string; output?: { at: number; line: string }[] } = {}) {
    const source = await this.source(), root = this.folder(run.id), now = Date.now();
    const report: PublishedRun = { source, run: run.id, check: run.check, scope: run.part, app: appReference(run.app), build: run.build, platform: run.platform, start: run.start, finalized: now, outcome: run.outcome, artifacts: ['report'] };
    const reference = `xrbuild-log://v1/${source}/${run.id}/report`;
    const files: RunFile[] = [{ id: 'report', name: 'report.json', reference }];
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (entry.isFile() && (isTestLog(entry.name) || captureName.test(entry.name) || entry.name === 'observations.txt')) files.push({ id: `local-${files.length}`, name: entry.name });
    }
    const payload = { ...report, reference, ...(run.diagnostic ? { diagnostic: diagnosticText(run.diagnostic) } : {}), completed: run.completed, attempts: run.attempt, ...notes, observations, events };
    const bytes = Buffer.from(JSON.stringify(payload, null, 2));
    if (bytes.length > 2*1024*1024) throw new Error('Report exceeds publication limit.');
    await atomic(path.join(this.publicRoot, run.id, 'report.json'), payload);
    report.manifest = [{id:'report',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}];
    run.files = files; await this.save(run);
    await this.serial(async () => {
      const prior = (await this.index()).filter(row => row.run !== run.id);
      await this.retain([report,...prior]);
    });
    await atomic(path.join(this.local, 'active.json'), null);
  }
  /** Deletes a finished run's report and its local captures, then its entry, as retention does. */
  remove(runId: string) {
    if (!uuid.test(runId)) throw new HttpError(400, 'Invalid run identity.');
    return this.serial(async () => {
      const rows = await this.index();
      if (!rows.some(row => row.run === runId)) throw new HttpError(404, 'This result was already deleted.');
      for (const parent of [this.publicRoot, this.local]) {
        const folder = path.join(parent, runId); await plainDirectoryParents(folder);
        await fs.rm(folder, { recursive: true, force: true });
      }
      await atomic(path.join(this.publicRoot, 'index.json'), rows.filter(row => row.run !== runId));
    });
  }
  private async retain(rows: PublishedRun[]) {
    const retained = rows.filter(row=>row.finalized >= Date.now()-keepMs).slice(0,100);
    // Retire both directories before dropping their index entry, so an interrupted cleanup is retried.
    for (const old of rows.filter(row=>!retained.some(current=>current.run===row.run))) {
      if (!uuid.test(old.run)) continue;
      for (const parent of [this.publicRoot,this.local]) {
        const folder=path.join(parent,old.run); await plainDirectoryParents(folder);
        await fs.rm(folder,{recursive:true,force:true});
      }
    }
    if (rows.length || retained.length) await atomic(path.join(this.publicRoot,'index.json'),retained);
  }
  async file(runId: string, artifact: string, content: boolean, share = false): Promise<{ full: string; name: string; text?: string }> {
    return this.serial(async () => {
      const row = (await this.index()).find(row => row.run === runId && row.finalized >= Date.now() - keepMs);
      const run = row ? await this.finalizedRun(row) : null;
      const file = run?.files.find(file => file.id === artifact);
      if (!file || !run || (artifact !== 'archive' && !isSharedResult(file) && !captureName.test(file.name))) throw new HttpError(404, 'The saved diagnostic file was not found.');
      if (artifact === 'archive' && !content) return this.zip(run, file.name);
      return this.savedFile(run, file, content, share);
    });
  }
  private async zip(run: CheckRun, name: string) {
    const folder = this.folder(run.id);
    await plainDirectoryParents(folder);
    const full = path.join(folder, name);
    const stage = path.join(folder, `.zip-${randomUUID()}`);
    await fs.mkdir(stage);
    try {
      const entries = path.join(stage, 'entries'), zip = path.join(stage, 'archive.zip');
      await fs.mkdir(entries);
      const files = run.files.filter(isSharedResult);
      const counts = new Map<string, number>();
      for (const {name} of files) counts.set(name.toLowerCase(), (counts.get(name.toLowerCase()) ?? 0) + 1);
      for (const file of files) {
        const member = await this.savedFile(run, file, false, true);
        const location = file.id === 'report' ? 'test-runs' : file.location ?? 'test-captures';
        const directory = (counts.get(member.name.toLowerCase()) ?? 0) > 1 ? path.join(entries, location) : entries;
        await fs.mkdir(directory, {recursive:true});
        const target = path.join(directory, member.name), stamp = new Date(run.start);
        await fs.copyFile(member.full, target, fs.constants.COPYFILE_EXCL);
        await fs.utimes(target, stamp, stamp);
      }
      await writeFolderZip(entries, zip);
      await fs.rename(zip, full);
      return { full, name };
    } finally { await fs.rm(stage, { recursive:true, force:true }); }
  }
  private async savedFile(run: CheckRun, file: RunFile, content: boolean, share: boolean): Promise<{ full: string; name: string; text?: string }> {
    const artifact = file.id;
    if (share && !isSharedResult(file)) throw new HttpError(403, 'Only shareable test artifacts can be copied or downloaded.');
    const full = artifact === 'report' ? path.join(this.publicRoot, run.id, 'report.json') : path.join(this.artifactFolder(run.id, file.location), file.name);
    await plainDirectoryParents(path.dirname(full));
    const stat = await fs.lstat(full);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('The exact file is no longer available.');
    if (content && artifact !== 'report') throw new HttpError(403,'Raw captures are local only.');
    if (artifact === 'report') {
      const manifest = (await this.index()).find(row=>row.run===run.id)?.manifest?.find(item=>item.id==='report');
      const text = await textFile(full);
      if (!manifest || manifest.bytes !== Buffer.byteLength(text) || createHash('sha256').update(text).digest('hex') !== manifest.sha256) throw new HttpError(409,'The report no longer matches the saved manifest.');
      const report = JSON.parse(text) as { reference?: string };
      if (share && !report.reference) {
        const enriched = { ...report, reference: file.reference };
        const shared = path.join(this.folder(run.id), 'shared', 'report.json');
        await atomic(shared, enriched);
        return { full: shared, name: 'report.json', ...(content ? { text: JSON.stringify(enriched, null, 2) } : {}) };
      }
      return { full, name: 'report.json', ...(content ? {text} : {}) };
    }
    if (share && (file.name === 'observations.txt' || isTestTimeline(file.name) || !run.shareableLog)) {
      const shared = path.join(this.folder(run.id), 'shared', file.location ?? 'test-captures', file.name);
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
