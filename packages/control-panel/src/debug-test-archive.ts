import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { plainDirectoryParents, takeExclusiveLock } from './private-storage.ts';
import type { CheckRun, RunFile } from '../ui/shared/models/debug-tests.ts';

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
async function atomic(file: string, value: unknown) {
  await plainDirectoryParents(path.dirname(file));
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try { await fs.writeFile(temp, JSON.stringify(value, null, 2), { flag: 'wx', mode: 0o600 }); await fs.rename(temp, file); }
  finally { await fs.rm(temp, { force: true }); }
}
export interface PublishedRun { source: string; run: string; check: string; scope: string; app: string; build: string; platform: string; start: number; finalized: number; outcome: string; artifacts: string[]; manifest?: {id:string;bytes:number;sha256:string}[] }
export class TestArchive {
  readonly publicRoot: string;
  readonly local: string;
  constructor(root: string) { this.publicRoot = path.join(root, 'test-runs'); this.local = path.join(root, 'test-captures'); }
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
    await this.save(run); await atomic(path.join(this.local, 'active.json'), run.id);
  }
  save(run: CheckRun) { return atomic(path.join(this.folder(run.id), 'journal.json'), run); }
  async recoverIfIdle() {
    if (!await readJson(path.join(this.local, 'active.json'), null)) return;
    let lease;
    try { lease = await this.lock(); } catch { return; }
    try { await this.recover(); } finally { await lease.release(); }
  }
  async recover() {
    const active = await readJson<string | null>(path.join(this.local, 'active.json'), null);
    if (!active) return;
    const run = await readJson<CheckRun | null>(path.join(this.folder(active), 'journal.json'), null);
    if (!run || run.id !== active) throw new Error('An interrupted diagnostic journal needs recovery.');
    if (run.status !== 'Done') { run.status = 'Done'; run.outcome = 'interrupted'; run.prompt = null; run.instruction = 'Interrupted before completion. Check the last preparation or run stage before retrying.'; }
    if ((await this.index()).some(row => row.run === active)) { await atomic(path.join(this.local, 'active.json'), null); return; }
    const partial = await readJson(path.join(this.folder(active),'evidence.json'), {observations:[],events:[]});
    await this.finish(run, partial.observations, partial.events);
  }
  checkpoint(run: CheckRun, observations: unknown[], events: {at:number;stage:string}[]) { return atomic(path.join(this.folder(run.id),'evidence.json'), {observations,events}); }
  async index() { return readJson<PublishedRun[]>(path.join(this.publicRoot, 'index.json'), []); }
  async history() {
    const index = await this.index();
    return (await Promise.all(index.filter(row => row.finalized >= Date.now() - keepMs).slice(0, 100).map(row => readJson<CheckRun | null>(path.join(this.folder(row.run), 'journal.json'), null)))).filter((run): run is CheckRun => !!run && run.status === 'Done');
  }
  async finish(run: CheckRun, observations: unknown[], events: { at: number; stage: string }[]) {
    const source = await this.source(), root = this.folder(run.id), now = Date.now();
    const report: PublishedRun = { source, run: run.id, check: run.check, scope: run.part, app: appReference(run.app), build: run.build, platform: run.platform, start: run.start, finalized: now, outcome: run.outcome, artifacts: ['report'] };
    const files: RunFile[] = [{ id: 'report', name: 'report.json', reference: `xrbuild-log://v1/${source}/${run.id}/report` }];
    for (const entry of await fs.readdir(root, { withFileTypes: true })) {
      if (entry.isFile() && (captureName.test(entry.name) || entry.name === 'observations.txt')) files.push({ id: `local-${files.length}`, name: entry.name });
    }
    const payload = { ...report, completed: run.completed, attempts: run.attempt, observations, events };
    const bytes = Buffer.from(JSON.stringify(payload, null, 2));
    if (bytes.length > 2*1024*1024) throw new Error('Report exceeds publication limit.');
    await atomic(path.join(this.publicRoot, run.id, 'report.json'), payload);
    report.manifest = [{id:'report',bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}];
    run.files = files; await this.save(run);
    const prior = (await this.index()).filter(row => row.run !== run.id);
    const retained = [report, ...prior.filter(row => row.finalized >= now - keepMs)].slice(0, 100);
    await atomic(path.join(this.publicRoot, 'index.json'), retained);
    await atomic(path.join(this.local, 'active.json'), null);
    for (const old of prior.filter(row => !retained.some(current => current.run === row.run))) {
      if (!uuid.test(old.run)) continue;
      const folder = path.join(this.publicRoot, old.run); await plainDirectoryParents(folder);
      await fs.rm(path.join(folder, 'report.json'), { force: true });
    }
  }
  async file(runId: string, artifact: string, content: boolean) {
    const run = (await this.history()).find(row => row.id === runId);
    const file = run?.files.find(file => file.id === artifact);
    if (!file || !run || (artifact !== 'report' && file.name !== 'observations.txt' && !captureName.test(file.name))) throw new Error('The saved diagnostic file was not found.');
    const full = artifact === 'report' ? path.join(this.publicRoot, run.id, 'report.json') : path.join(this.folder(run.id), file.name);
    await plainDirectoryParents(path.dirname(full));
    const stat = await fs.lstat(full);
    if (!stat.isFile() || stat.nlink !== 1) throw new Error('The exact file is no longer available.');
    if (content && artifact !== 'report') throw new HttpError(403,'Raw captures are local only.');
    if (artifact === 'report') {
      const manifest = (await this.index()).find(row=>row.run===run.id)?.manifest?.find(item=>item.id==='report');
      const text = await textFile(full);
      if (!manifest || manifest.bytes !== Buffer.byteLength(text) || createHash('sha256').update(text).digest('hex') !== manifest.sha256) throw new HttpError(409,'The report no longer matches the saved manifest.');
      return {full, ...(content ? {text} : {})};
    }
    return { full };
  }
}
