import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileSha256, panelRequest, preparedFolder } from '@xr-build/pc-checks/preparation';
import { stageEnvironmentAssets } from './environment-assets.ts';
import { REPO } from './env.ts';
import type { Job, JobRunner } from './jobs.ts';
import type { Project } from './projects.ts';
import type { RunSettingsReceipt } from './run-operation-snapshot.ts';

export type EnvironmentPackage = { apk: string; sha256: string; bytes: number; source: string; pair: string };
type Ports = { port: number; workspace: string; findProject(id: string): Promise<Project>; digest(id: string): Promise<string | null>;
  build(project: Project, options: { receipt: RunSettingsReceipt; version: string; testEnvironment?: import('@app/runtime/core').EnvironmentPresetId }): Promise<Job>; jobs: Pick<JobRunner, 'wait' | 'cancel'>; request?: typeof panelRequest };
const encode = (id: string) => id.split('/').map(encodeURIComponent).join('/');

export async function buildEnvironmentPackage(ports: Ports, app: string, source: string, pair: string, variant: 'color' | 'hdr', log: (line: string) => void, signal: AbortSignal): Promise<EnvironmentPackage> {
  signal.throwIfAborted();
  const request = ports.request ?? panelRequest;
  const folder = `pc-test-${randomBytes(6).toString('hex')}`;
  const copy = await request(ports.port, 'POST', `/api/projects/${encode(app)}/duplicate`, { folder, name: 'Environment comparison' });
  const id = encode(copy.id);
  let job: Job | undefined, terminal = true, kept = false;
  let destination: string | undefined;
  try {
    signal.throwIfAborted();
    const check = await request(ports.port, 'GET', `/api/projects/${id}`);
    signal.throwIfAborted();
    const headset = { ...(check.manifest.plugins?.headset ?? {}), id: `dev.environmentcheck.p${pair}`, title: 'Environment comparison', version: '1.0.0' };
    delete headset.embed;
    await request(ports.port, 'PUT', `/api/projects/${id}/manifest`, { manifest: { ...check.manifest, target: 'webxr', platform: 'headset', plugins: { ...check.manifest.plugins, headset } }, mtimeMs: check.manifestMtimeMs });
    signal.throwIfAborted();
    let view = await request(ports.port, 'GET', `/api/projects/${id}/portable-run`);
    signal.throwIfAborted();
    if (view.platform !== 'headset') {
      await request(ports.port, 'PUT', `/api/projects/${id}/active-run-slot`, { platform: 'headset', revision: view.slotRevision });
      signal.throwIfAborted();
      view = await request(ports.port, 'GET', `/api/projects/${id}/portable-run`);
    }
    signal.throwIfAborted();
    await request(ports.port, 'PUT', `/api/projects/${id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision,
      values: { ...view.values, general: { ...view.values.general, mode: 'vr', environment: { color: '#336699' } } } });
    signal.throwIfAborted();
    const receipt = (await request(ports.port, 'GET', `/api/projects/${id}/portable-run/build`)).receipt;
    signal.throwIfAborted();
    if (await ports.digest(app) !== source) throw new Error('The app changed during preparation.');
    log(variant === 'hdr' ? 'Building HDR package.' : 'Building Color package.');
    job = await ports.build(await ports.findProject(copy.id), { receipt, version: '1.0.0', ...(variant === 'hdr' ? { testEnvironment: 'studio' } : {}) });
    terminal = false;
    const stop = () => { if (job) { try { ports.jobs.cancel(job.id); } catch { /* already ended */ } } };
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
    let ended: Job;
    try { ended = await ports.jobs.wait(job); terminal = true; } finally { signal.removeEventListener('abort', stop); }
    const result = ended.result as { zip?: string } | undefined;
    if (signal.aborted && ended.state === 'done' && result?.zip) {
      try {
        const apk = await fs.realpath(result.zip), builds = await fs.realpath(path.join(ports.workspace, 'builds')), rel = path.relative(builds, apk);
        if (!rel || rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel) || !apk.toLowerCase().endsWith('.apk')) throw new Error('Unowned package result.');
        await fs.unlink(apk);
      } catch { terminal = false; log('The cancelled package output could not be removed.'); }
    }
    signal.throwIfAborted();
    if (ended.state !== 'done' || !result?.zip) throw new Error(`The package did not finish: ${ended.error ?? ended.state}.`);
    const apk = await fs.realpath(result.zip), builds = await fs.realpath(path.join(ports.workspace, 'builds'));
    const relative = path.relative(builds, apk);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) || !apk.toLowerCase().endsWith('.apk')) throw new Error('The package result is outside the builds folder.');
    if (await ports.digest(app) !== source) throw new Error('The app changed during preparation.');
    signal.throwIfAborted();
    const bytes = (await fs.stat(apk)).size;
    if (!bytes) throw new Error('The package is empty.');
    const root = path.join(preparedFolder(ports.workspace), 'environment-packages', pair);
    await fs.mkdir(root, { recursive: true });
    destination = path.join(root, `${variant}-${randomBytes(6).toString('hex')}.apk`);
    await fs.copyFile(apk, destination, fs.constants.COPYFILE_EXCL);
    signal.throwIfAborted();
    const sha256 = await fileSha256(destination);
    await fs.unlink(apk);
    if (variant === 'hdr') {
      const assets = path.join(preparedFolder(ports.workspace), 'environment-assets');
      await fs.mkdir(assets, { recursive: true });
      const manifest = JSON.parse(await fs.readFile(path.join(REPO, 'third_party/environment-panoramas/vendored.json'), 'utf8')) as { files: Record<string, { sha256: string }> };
      const existing = await fs.stat(path.join(assets, 'xr-environments')).then(() => true, () => false);
      if (!existing) await stageEnvironmentAssets(assets, { presets: ['studio'] });
      for (const file of ['studio.hdr', 'LICENSE.txt']) if (await fileSha256(path.join(assets, 'xr-environments', file)) !== manifest.files[file]?.sha256) throw new Error('Prepared Environment assets changed.');
    }
    signal.throwIfAborted();
    kept = true;
    return { apk: destination, sha256, bytes, source, pair };
  } finally {
    if (!kept && destination) await fs.unlink(destination).catch(() => {});
    if (terminal) await request(ports.port, 'POST', `/api/projects/${id}/delete`, {}).catch(error => log(`The test copy was kept: ${error.message}`));
    else log('The test copy was kept because the package job did not confirm it stopped.');
  }
}

export const environmentPair = (source: string, nonce = randomBytes(8).toString('hex')) => createHash('sha256').update(source + nonce).digest('hex').slice(0, 16);
