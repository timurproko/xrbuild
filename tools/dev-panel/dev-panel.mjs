#!/usr/bin/env node
// Safe, opt-in development launch. Core/workspace source is never updated by this command.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  acquireDevelopmentStoreUse, acquireDevSnapshotLease, backupCleanupOutcomes, captureDevelopmentIdentityHome, cleanupDevSandboxes, cleanupLedgerFile, containingGitCheckout, defaultDevSnapshotRoot,
  devSnapshotEnv, devSnapshotPaths, DEV_IDENTITY_ENV, expireDevSnapshotBackups, openDevelopmentStore, prepareDevSnapshot, probe, recordCleanupOutcomes, runProcess, sandboxCleanupOutcomes,
} from '@xr-build/control-panel/dev';
import { failureReason, startPreparingPage } from './preparing.mjs';
import { devWorkspaceSource } from './selection.mjs';

const checkout = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const APP = 'xrb-control-panel';

/**
 * Resolves true once this exact child answers on its own port for this workspace, false when cancelled (child exit).
 * Another responder, a preparing page or a log line is never readiness.
 */
export async function waitForDevelopmentReady({ port, pid, workspace, signal, intervalMs = 250, fetchImpl = fetch }) {
  while (!signal?.aborted) {
    try {
      const ping = await fetchImpl(`http://127.0.0.1:${port}/api/ping`, { signal: AbortSignal.any([AbortSignal.timeout(1500), ...(signal ? [signal] : [])]) }).then(r => r.ok ? r.json() : null);
      if (ping?.app === APP && ping.pid === pid && typeof ping.workspace === 'string' && path.resolve(ping.workspace) === path.resolve(workspace)) return true;
    } catch { /* not answering yet */ }
    await new Promise(resolve => { const timer = setTimeout(resolve, intervalMs); signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); });
  }
  return false;
}

/**
 * One asynchronous maintenance pass after this invocation's child became ready: expire the group's older backup, then
 * collect orphaned managed groups one at a time, and record every outcome in the pending-cleanup ledger. Never
 * rejects: a failure is logged and recorded, and never changes the running panel. Abort and await it on shutdown.
 */
export function scheduleDevelopmentCleanup({ root, managedRoot, invocation, identityHome, protect, ledger = identityHome && cleanupLedgerFile(identityHome), signal, log = console.log }) {
  return (async () => {
    await new Promise(resolve => setImmediate(resolve)); // never inside the readiness path itself
    const outcomes = [];
    const step = async (name, work) => {
      if (signal?.aborted) return;
      try { outcomes.push(...await work()); }
      catch (error) { if (!signal?.aborted) log(`[dev-panel] WARNING: development ${name} failed: ${error.message}. The panel keeps running; it is retried at the next start.`); }
    };
    await step('backup expiry', async () => backupCleanupOutcomes(root, await expireDevSnapshotBackups({ root, invocation, identityHome, signal, log })));
    await step('sandbox cleanup', async () => sandboxCleanupOutcomes(managedRoot, await cleanupDevSandboxes({ root: managedRoot, current: root, protect, identityHome, signal, log })));
    if (outcomes.length && ledger) {
      try { await recordCleanupOutcomes(ledger, outcomes); }
      catch (error) { log(`[dev-panel] WARNING: could not record cleanup results (${error.message}); they are rediscovered at the next start.`); }
    }
  })();
}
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
      `Defaults: snapshot group ${defaultDevSnapshotRoot(core)} (outside Git, one current copy per checkout); port 5192 (override XRB_PANEL_PORT).\n` +
      'The group’s .current.json selects a .g-<id> sibling (or a legacy plain copy); the panel uses that folder’s workspace.\n' +
      'Source: --from, else XRB_DEV_SOURCE, else the linked main checkout\'s private workspace (or this checkout\'s own private workspace).\n' +
      'Reuse keeps local settings; --refresh prepares a new generation from source before switching the receipt. The previous copy stays in place as one recovery backup until the next successful start.\n' +
      'After readiness, sandbox cleanup reports and retries locked leftovers without blocking launch. Development signing stays in the home\'s keys/dev store. Wipe: pnpm panel:dev:clean.\n' +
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
  const invocation = randomUUID();
  const options = { core, source, root: path.resolve(values.get('--workspace') ?? defaultDevSnapshotRoot(core)), identityHome, worktree: core, invocation,
    sourceUserRoot: values.has('--source-user-root') ? path.resolve(values.get('--source-user-root')) : undefined,
    refresh: flags.has('--refresh'), log: console.log };
  const paths = await devSnapshotPaths(options), { root } = paths;
  const containingCheckout = await containingGitCheckout(root);
  if (containingCheckout) console.warn(`[dev-panel] Warning: ${root} is inside the Git checkout ${containingCheckout}. Plugins that keep runtime files out of Git (MANO) will not run there; omit --workspace to use ${defaultDevSnapshotRoot(core)}.`);
  // Until the panel itself can answer, its address shows what the preparation is doing.
  const preparing = await startPreparingPage({ port, ui: path.join(core, 'packages/control-panel/ui') });
  console.log(`[dev-panel] Preparing; progress shows on http://127.0.0.1:${port}/`);
  options.log = line => { console.log(line); preparing.step(line); };
  options.progress = files => preparing.files(files);
  options.phase = (at, step) => preparing.phase(at, step);
  let unlock = async () => {}, cleanup = null;
  const maintenance = new AbortController();
  try {
    let snapshot, store, lease;
    try {
      lease = await acquireDevSnapshotLease(root);
      unlock = () => lease.release();
      store = await openDevelopmentStore(identityHome);
      // The store stays in use for the wrapper's whole life, so an identity reset cannot remove a key it may sign with.
      const use = await acquireDevelopmentStoreUse(identityHome), sandboxUnlock = unlock;
      unlock = async () => { try { await use.release(); } finally { await sandboxUnlock(); } };
      snapshot = await prepareDevSnapshot({ ...options, prepareRuntime: async candidate => {
        preparing.phase(3);
        const recent = [];
        const code = await runProcess(process.execPath, [path.join(checkout, 'packages/control-panel/src/dev-preparation.ts'), core, candidate.workspace],
          line => { recent.push(line); if (recent.length > 60) recent.shift(); options.log(line); }, { env: devSnapshotEnv(candidate), cancellation: 'ipc' });
        if (code !== 0) throw Error(failureReason(recent, `Workspace runtime preparation failed (${code})`));
      } });
    } catch (error) { await preparing.fail(error.message); throw error; }
    preparing.phase(4);
    // The panel binds the same port next, so the page and its open connections go first.
    await preparing.close();
    const env = { ...devSnapshotEnv(snapshot), XRB_PANEL_PORT: String(port), [DEV_IDENTITY_ENV]: store.root };
    const server = path.join(core, 'packages/control-panel/src/server.ts');
    const childArgs = [server, `--workspace=${snapshot.workspace}`, `--projects=${snapshot.workspace}`, ...(flags.has('--open') ? ['--open'] : [])];
    // The front keeps the lease during warm restarts; exit 75 remains compatible with older serving children.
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
      const childGone = new AbortController();
      void exited.finally(() => childGone.abort());
      try {
        if (child.pid) await lease.setPhase('running', child.pid);
        // Cleanup is scheduled once per invocation, only after this exact child answers; restarts do not repeat it.
        if (child.pid && !cleanup) void waitForDevelopmentReady({ port, pid: child.pid, workspace: snapshot.workspace, signal: childGone.signal }).then(ready => {
          if (ready && !cleanup && !maintenance.signal.aborted) cleanup = scheduleDevelopmentCleanup({ root, managedRoot: path.dirname(defaultDevSnapshotRoot(core)), invocation, identityHome, protect: [paths.source, paths.sourceUserRoot, paths.core], signal: maintenance.signal });
        });
        code = await exited;
      } finally {
        childGone.abort();
        process.off('SIGINT', quit); process.off('SIGTERM', quit);
        // If registration failed while the owned child started, do not release its storage beneath it.
        if (child.pid && child.exitCode === null && child.signalCode === null) await quit();
        await exited.catch(() => {});
        await lease.setPhase('between-children');
      }
    } while (code === 75);
    process.exitCode = code;
  } finally {
    // Owned maintenance stops and drains before the lease it runs under is released; no detached worker remains.
    maintenance.abort();
    await cleanup;
    await unlock();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  launchDevelopment().catch(error => { console.error(`[dev-panel] ${error.stack ?? error}`); process.exitCode = 1; });
