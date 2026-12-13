#!/usr/bin/env node
// Safe, opt-in development launch. Core/workspace source is never updated by this command.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { acquireDevelopmentStoreUse, acquireDevSnapshotLease, captureDevelopmentIdentityHome, containingGitCheckout, defaultDevSnapshotRoot, devSnapshotEnv, devSnapshotPaths, DEV_IDENTITY_ENV, openDevelopmentStore, prepareDevSnapshot, probe, runProcess } from '@xr-build/control-panel/dev';
import { failureReason, startPreparingPage } from './preparing.mjs';
import { devWorkspaceSource } from './selection.mjs';

const checkout = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export async function launchDevelopment(args = process.argv.slice(2), { core = checkout } = {}) {
  const values = new Map(), flags = new Set();
  for (const arg of args) {
    if (['--help', '--refresh', '--open'].includes(arg)) { if (flags.has(arg)) throw Error(`Duplicate ${arg}`); flags.add(arg); continue; }
    const match = /^(--from|--workspace|--source-user-root)=(.+)$/.exec(arg);
    if (!match || values.has(match[1])) throw Error(`Invalid or duplicate option: ${arg}. Use --help.`);
    values.set(match[1], match[2]);
  }
  if (flags.has('--help')) {
    console.log('Usage: node tools/dev-panel/dev-panel.mjs [--from=<existing-workspace>] [--workspace=<snapshot-storage>] [--refresh] [--open] [--source-user-root=<installed-runtime-home>]\n' +
      `Defaults: snapshot ${defaultDevSnapshotRoot(core)} (outside Git, one per checkout); port 5192 (override XRB_PANEL_PORT).\n` +
      'Source: --from, else XRB_DEV_SOURCE, else the linked main checkout\'s private workspace (or this checkout\'s own private workspace).\n' +
      'Reuse keeps local settings; --refresh replaces them from source and retains the previous snapshot as a backup.\n' +
      'Copies installed runtimes from ~/.xrbuild, then prepares missing application/native runtime in the isolated copy. Never pulls or writes back to the source.');
    return;
  }
  const source = devWorkspaceSource(core, { source: values.get('--from') });
  const port = Number(process.env.XRB_PANEL_PORT ?? 5192);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('XRB_PANEL_PORT must be an integer from 1 to 65535');
  if (await probe(port) !== 'free') throw Error(`Port ${port} is occupied. No panel was stopped or switched; choose another XRB_PANEL_PORT.`);
  // Captured before any sandbox environment exists: development keys live in this home's keys/dev, never in the
  // disposable sandbox, and --workspace/--from/--source-user-root never select it.
  const identityHome = captureDevelopmentIdentityHome(process.env);
  const options = { core, source, root: path.resolve(values.get('--workspace') ?? defaultDevSnapshotRoot(core)), identityHome,
    sourceUserRoot: values.has('--source-user-root') ? path.resolve(values.get('--source-user-root')) : undefined,
    refresh: flags.has('--refresh'), log: console.log };
  const { root } = await devSnapshotPaths(options);
  const containingCheckout = await containingGitCheckout(root);
  if (containingCheckout) console.warn(`[dev-panel] Warning: ${root} is inside the Git checkout ${containingCheckout}. Plugins that keep runtime files out of Git (MANO) will not run there; omit --workspace to use ${defaultDevSnapshotRoot(core)}.`);
  // Until the panel itself can answer, its address shows what the preparation is doing.
  const preparing = await startPreparingPage({ port, ui: path.join(core, 'packages/control-panel/ui') });
  console.log(`[dev-panel] Preparing; progress shows on http://127.0.0.1:${port}/`);
  options.log = line => { console.log(line); preparing.step(line); };
  options.progress = files => preparing.files(files);
  options.phase = (at, step) => preparing.phase(at, step);
  let unlock = async () => {};
  try {
    let snapshot, store, lease;
    try {
      lease = await acquireDevSnapshotLease(root);
      unlock = () => lease.release();
      store = await openDevelopmentStore(identityHome);
      // The store stays in use for the wrapper's whole life, so an identity reset cannot remove a key it may sign with.
      const use = await acquireDevelopmentStoreUse(identityHome), sandboxUnlock = unlock;
      unlock = async () => { try { await use.release(); } finally { await sandboxUnlock(); } };
      snapshot = await prepareDevSnapshot(options);
      preparing.phase(3);
      const recent = [];
      const code = await runProcess(process.execPath, [path.join(checkout, 'packages/control-panel/src/dev-preparation.ts'), core, snapshot.workspace],
        line => { recent.push(line); if (recent.length > 60) recent.shift(); options.log(line); }, { env: devSnapshotEnv(snapshot), cancellation: 'ipc' });
      if (code !== 0) throw Error(failureReason(recent, `Workspace runtime preparation failed (${code})`));
    } catch (error) { await preparing.fail(error.message); throw error; }
    preparing.phase(4);
    // The panel binds the same port next, so the page and its open connections go first.
    await preparing.close();
    const env = { ...devSnapshotEnv(snapshot), XRB_PANEL_PORT: String(port), [DEV_IDENTITY_ENV]: store.root };
    const server = path.join(core, 'packages/control-panel/src/server.ts');
    const childArgs = [server, `--workspace=${snapshot.workspace}`, `--projects=${snapshot.workspace}`, ...(flags.has('--open') ? ['--open'] : [])];
    // The wrapper keeps the lease through in-panel restarts. Exit 75 is reserved for that handoff.
    let code;
    do {
      console.log(`[dev-panel] Running this core on http://127.0.0.1:${port}/; settings/home isolated under ${snapshot.root}`);
      await lease.setPhase('starting'); // A crash between spawn and PID registration must remain uncertain.
      const child = spawn(process.execPath, childArgs, { cwd: core, env, stdio: 'inherit', windowsHide: true, detached: false });
      // Listen immediately: even a child that fails/exits during registration must be observed and drained.
      const exited = new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', value => resolve(value ?? 1)); });
      void exited.catch(() => {});
      const quit = async () => {
        try {
          const ping = await fetch(`http://127.0.0.1:${port}/api/ping`).then(r => r.json());
          if (path.resolve(ping.workspace) !== snapshot.workspace || ping.pid !== child.pid) throw Error('The port is not owned by this child');
          const result = await fetch(`http://127.0.0.1:${port}/api/quit`, { method: 'POST', headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' }, body: JSON.stringify({ confirm: true }) });
          if (!result.ok) throw Error(await result.text());
        } catch (error) { console.error(`[dev-panel] Clean quit not available yet: ${error.message}. Use Quit in this panel; no other process was stopped.`); }
      };
      process.on('SIGINT', quit); process.on('SIGTERM', quit);
      try {
        if (child.pid) await lease.setPhase('running', child.pid);
        code = await exited;
      } finally {
        process.off('SIGINT', quit); process.off('SIGTERM', quit);
        // If registration failed while the owned child started, do not release its storage beneath it.
        if (child.pid && child.exitCode === null && child.signalCode === null) await quit();
        await exited.catch(() => {});
        await lease.setPhase('between-children');
      }
    } while (code === 75);
    process.exitCode = code;
  } finally { await unlock(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  launchDevelopment().catch(error => { console.error(`[dev-panel] ${error.stack ?? error}`); process.exitCode = 1; });
