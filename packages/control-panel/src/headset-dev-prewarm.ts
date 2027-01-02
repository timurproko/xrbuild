import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { devCoreLinks } from './core-copies.ts';
import { dataDir } from './env.ts';
import { devProcessEnvironment, freePort, type PreviewRequest } from './host-runner.ts';

type DevRequest = Pick<PreviewRequest, 'projectDir' | 'devScript' | 'devEnv' | 'devEnvIsolated' | 'controllerAssets' | 'environmentAssets'>;
const PREPARED_VITE_MAJORS = ['6', '8'];
const configNames = ['package.json', 'app.json', 'xrb-project.json', 'pnpm-lock.yaml', '.env', '.env.local', '.env.development', '.env.development.local',
  ...['js', 'mjs', 'cjs', 'ts', 'mts', 'cts'].map(ext => `vite.config.${ext}`)];

async function signature(req: DevRequest): Promise<string | null> {
  if (!req.devScript) return null;
  const manifest = path.join(req.projectDir, 'package.json');
  const pkg = JSON.parse(await fs.readFile(manifest, 'utf8'));
  // No shell, wrapper or package-manager hook in the optional lane.
  if (pkg.scripts?.[req.devScript] !== 'vite' || pkg.scripts?.[`pre${req.devScript}`] || pkg.scripts?.[`post${req.devScript}`]) return null;
  const resolve = createRequire(manifest).resolve, vite = resolve('vite/package.json');
  // Vite 6 apps keep the fast path; Vite 8 apps are admitted the same way. Other majors take the ordinary Play path.
  if (!PREPARED_VITE_MAJORS.includes(JSON.parse(await fs.readFile(vite, 'utf8')).version?.split('.')[0])) return null;
  const files = [...configNames.map(name => path.join(req.projectDir, name)), vite];
  if (req.devEnvIsolated && req.devEnv?.XRB_PROJECTS_HOME) files.push(path.join(req.devEnv.XRB_PROJECTS_HOME, 'pnpm-lock.yaml'));
  const stats = await Promise.all(files.map(file => fs.stat(file).catch(() => null)));
  return JSON.stringify([req.projectDir, req.devScript, !!req.devEnvIsolated, req.devEnv?.XRB_CORE, files, stats.map(s => s && [s.mtimeMs, s.ino, s.size])]);
}

/** The prepared worker ran app code and then failed: starting the app again would repeat its startup hooks. */
export class HeadsetDevActivationError extends Error { override name = 'HeadsetDevActivationError'; }

export interface PreparedHeadsetDev {
  child: ChildProcess;
  url: string;
  linkedFolders: string[];
  use(req: DevRequest, head: string, current: () => boolean): Promise<boolean>;
  close(): void;
}

/** No installs, hand/runtime mirror, project lock or run identity until an explicit Play. */
export async function prepareHeadsetDev(req: DevRequest, signal: AbortSignal): Promise<PreparedHeadsetDev | null> {
  const env = devProcessEnvironment(req.devEnv, req.devEnvIsolated);
  // NODE_OPTIONS can load arbitrary code at process startup. Use the ordinary Play path in that environment.
  if (env.NODE_OPTIONS?.trim()) return null;
  const signed = await signature(req);
  if (!signed || signal.aborted) return null;
  const core = !req.devEnvIsolated && req.devEnv?.XRB_CORE;
  const links = core ? await devCoreLinks(core, req.projectDir, req.devScript!) : [];
  const port = await freePort();
  signal.throwIfAborted();
  const root = dataDir();
  await fs.mkdir(root, { recursive: true });
  const dir = await fs.mkdtemp(path.join(root, 'headset-vite-'));
  const stamp = path.join(dir, 'head.html');
  const clean = () => { void fs.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}); };
  if (signal.aborted) { clean(); return null; }
  let child: ChildProcess;
  const worker = fileURLToPath(new URL('./headset-dev-worker.mjs', import.meta.url));
  try {
    child = spawn(process.execPath, ['--max-old-space-size=768', worker], {
      cwd: path.dirname(worker), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      env: { ...env, XRB_HEADSET_VITE_ROOT: req.projectDir, XRB_DEV_HEAD: stamp, XRB_DEV_LINKS: JSON.stringify(links),
        XRB_HEADSET_VITE_CACHE: path.join(dir, 'cache'), XRB_HEADSET_VITE_PORT: String(port), XRB_HEADSET_DEV_BUNDLE: '1' },
    });
  } catch (error) { clean(); throw error; }
  const close = () => { if (child.exitCode === null && child.signalCode === null) child.kill(); };
  signal.addEventListener('abort', close, { once: true });
  child.once('close', () => { signal.removeEventListener('abort', close); clean(); });
  // Drain unpublished logs until Play; no app-specific output is retained from prewarm.
  child.stdout!.resume(); child.stderr!.resume();
  const ready = await new Promise<boolean>(resolve => {
    child.once('error', () => resolve(false)); child.once('exit', () => resolve(false));
    child.once('message', value => resolve(value === 'ready'));
  });
  if (!ready || signal.aborted) { close(); return null; }
  const prepared: PreparedHeadsetDev = { child, url: `http://127.0.0.1:${port}/`, linkedFolders: links.map(link => link.folder), close, async use(run, head, current) {
    if (!current() || signal.aborted || await signature(run).catch(() => null) !== signed || !current() || child.exitCode !== null || child.signalCode !== null) return false;
    await fs.writeFile(stamp, head);
    if (!current() || signal.aborted || child.exitCode !== null || child.signalCode !== null || !child.connected) return false;
    let ranApp = false, reason = 'the prepared Dev server stopped';
    const active = await new Promise<boolean>(resolve => {
      const finish = (ok: boolean) => {
        clearTimeout(timeout); clearInterval(watch);
        child.off('message', received); child.off('exit', exited); resolve(ok);
      };
      const received = (m: unknown) => {
        const message = m as { appCode?: boolean; port?: number; failed?: string } | string;
        if (typeof message === 'object' && message?.appCode && Number.isInteger(message.port)) {
          ranApp = true; prepared.url = `http://127.0.0.1:${message.port}/`;
          return;
        }
        if (typeof message === 'object' && typeof message?.failed === 'string') reason = message.failed;
        finish(message === 'active');
      };
      const exited = () => finish(false);
      const timeout = setTimeout(() => { reason = 'the prepared Dev server did not start within 30 s'; exited(); }, 30_000);
      const watch = setInterval(() => { if (!current() || signal.aborted) { close(); exited(); } }, 50);
      child.on('message', received); child.once('exit', exited);
      child.send({ activate: true, controllerAssets: run.controllerAssets, environmentAssets: run.environmentAssets }, error => { if (error) exited(); });
    });
    if (!active && ranApp && current() && !signal.aborted) {
      close();
      throw new HeadsetDevActivationError(`The Dev server failed after the app's startup code ran, so it was not started a second time: ${reason}`);
    }
    if (!active || !current() || signal.aborted || child.exitCode !== null || child.signalCode !== null) return false;
    signal.removeEventListener('abort', close);
    return true;
  } };
  return prepared;
}
