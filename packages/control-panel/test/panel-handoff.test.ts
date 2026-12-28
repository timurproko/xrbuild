import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { createHandoffSupervisor } from '../src/panel-handoff.ts';
import { waitForRestart } from '../ui/features/shell/restart-wait.js';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// DIAGNOSTIC (temporary, remove before merge): log supervisor close timing and open handles.
function traceClose(name: string, close: () => Promise<unknown>): Promise<void> {
  const started = Date.now();
  const stamp = (msg: string) => process.stderr.write(`[handoff-trace] ${new Date().toISOString()} ${name} ${msg}\n`);
  stamp(`close start handles=${JSON.stringify(process.getActiveResourcesInfo())}`);
  return Promise.resolve().then(close).then(
    () => stamp(`close done in ${Date.now() - started} ms handles=${JSON.stringify(process.getActiveResourcesInfo())}`),
    (error: unknown) => { stamp(`close threw after ${Date.now() - started} ms: ${String(error)}`); throw error; },
  );
}

test('approved warm handoff preserves requests and transfers a single plugin service', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'panel-handoff' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  const lock = path.join(root, 'service-lock'), lifecycle = path.join(root, 'service-lifecycle');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { open, appendFile, unlink } from 'node:fs/promises'; export async function createPackager() { const file=await open(${JSON.stringify(lock)},'wx'); await file.close(); await appendFile(${JSON.stringify(lifecycle)},'start\\n'); return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}), async close() { await appendFile(${JSON.stringify(lifecycle)},'stop\\n'); await unlink(${JSON.stringify(lock)}); } }; }`);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace, projects: workspace });
  onTeardown(t, () => traceClose(t.name, () => supervisor.close()));
  await supervisor.start();
  const before = await fetch(`${origin}/api/ping`).then(response => response.json());
  const switched = once(supervisor.events, 'switched');
  const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(restart.status, 200);
  const observations: Array<number | string> = [];
  const pending = new Set<Promise<void>>();
  const timer = setInterval(() => {
    const request = fetch(`${origin}/api/ping`).then(response => { observations.push(response.status); }, error => { observations.push(String(error)); }).finally(() => pending.delete(request));
    pending.add(request);
  }, 20);
  try { await switched; } finally { clearInterval(timer); await Promise.all(pending); }
  const after = await fetch(`${origin}/api/ping`).then(response => response.json());
  assert.notEqual(after.instanceId, before.instanceId);
  assert.ok(observations.length > 0);
  assert.ok(observations.every(status => status === 200), JSON.stringify(observations));
  assert.equal(await fs.readFile(lifecycle, 'utf8'), 'start\nstop\nstart\n');
});

test('review choice closes the front for a full restart when its loaded file changes', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'front-code-change' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const frontFile = path.join(root, 'panel-front.ts');
  await fs.copyFile(new URL('../src/panel-front.ts', import.meta.url), frontFile);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace: path.join(root, 'workspace') }, [frontFile]);
  onTeardown(t, () => traceClose(t.name, () => supervisor.close()));
  await supervisor.start();
  const before = await fetch(`${origin}/api/ping`).then(response => response.json());
  const unrelated = path.join(root, 'panel-ui.js');
  await fs.writeFile(unrelated, 'export const page = true;');
  const switched = once(supervisor.events, 'switched');
  assert.equal((await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' })).status, 200);
  await switched;
  const warm = await fetch(`${origin}/api/ping`).then(response => response.json());
  assert.notEqual(warm.instanceId, before.instanceId);
  assert.equal(warm.pid, before.pid);
  await fs.appendFile(frontFile, '\n');
  const outcome = Promise.race([once(supervisor.events, 'cold-restart').then(() => 'cold'), once(supervisor.events, 'switched').then(() => 'warm')]);
  const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(restart.status, 200);
  assert.equal(await outcome, 'cold');
  await assert.rejects(fetch(`${origin}/api/ping`));
});

// Update ends with this restart: a plugin service that fails to close must not leave the page refusing to connect.
test('a warm handoff whose old service refuses to close keeps the port and opens the service again only after the old worker exits', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-close' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  const lifecycle = path.join(root, 'service-lifecycle');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  // Each start records whether the worker that opened the service before is still running.
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { appendFile, readFile } from 'node:fs/promises';
export async function createPackager() {
  const previous = (await readFile(${JSON.stringify(lifecycle)}, 'utf8').catch(() => '')).match(/start (\\d+)/g)?.at(-1)?.split(' ')[1];
  let running = false; if (previous) try { process.kill(Number(previous), 0); running = true; } catch {}
  await appendFile(${JSON.stringify(lifecycle)}, previous ? \`start \${process.pid} previous running \${running}\\n\` : \`start \${process.pid}\\n\`);
  return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}), async close() { await appendFile(${JSON.stringify(lifecycle)}, \`close failed \${process.pid}\\n\`); throw new Error('Cannot release service'); } };
}`);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace, projects: workspace });
  onTeardown(t, () => traceClose(t.name, () => supervisor.close()));
  await supervisor.start();
  const before = await fetch(`${origin}/api/ping`).then(response => response.json());
  const outcome = Promise.race([once(supervisor.events, 'fatal').then(() => 'fatal'), once(supervisor.events, 'switched').then(() => 'switched'), once(supervisor.events, 'recovered').then(([reason]) => reason)]);
  const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(restart.status, 200);
  const observations: Array<number | string> = [];
  const pending = new Set<Promise<void>>();
  const timer = setInterval(() => {
    const request = fetch(`${origin}/api/ping`).then(response => { observations.push(response.status); }, error => { observations.push(String(error)); }).finally(() => pending.delete(request));
    pending.add(request);
  }, 20);
  let reason: unknown;
  try { reason = await outcome; } finally { clearInterval(timer); await Promise.all(pending); }
  assert.equal(reason, 'Panel worker did not release its services: packager station (Station fixture) did not close: Cannot release service');
  assert.ok(observations.length > 0);
  assert.ok(observations.every(status => status === 200), JSON.stringify(observations));
  const after = await fetch(`${origin}/api/ping`).then(response => response.json());
  assert.notEqual(after.instanceId, before.instanceId);
  const [first, failed, second, ...rest] = (await fs.readFile(lifecycle, 'utf8')).trim().split('\n');
  const old = first.match(/^start (\d+)$/)?.[1];
  assert.ok(old, first);
  assert.equal(failed, `close failed ${old}`);
  assert.match(second, /^start (\d+) previous running false$/);
  assert.notEqual(second.split(' ')[1], old);
  assert.deepEqual(rest, [], 'no other worker opened the service');
});

test('approved warm handoff preserves startup recovery when plugin discovery fails', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-start' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `export function createPackager() { return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
  await fs.link(path.join(plugin, 'packager.mjs'), path.join(plugin, 'duplicate.mjs'));
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace, projects: workspace });
  onTeardown(t, () => traceClose(t.name, () => supervisor.close()));
  await supervisor.start();
  const ping = await fetch(`${origin}/api/ping`);
  assert.equal(ping.status, 200);
  assert.equal((await ping.json()).app, 'ds-control-panel');
});

test('approved warm handoff reports preparation failure while the old panel stays available', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-failure' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `export function createPackager() { return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace, projects: workspace });
  onTeardown(t, () => traceClose(t.name, () => supervisor.close()));
  await supervisor.start();
  const before = await fetch(`${origin}/api/ping`).then(response => response.json());
  await fs.link(path.join(plugin, 'packager.mjs'), path.join(plugin, 'duplicate.mjs'));
  const failed = once(supervisor.events, 'preparation-failed');
  const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(restart.status, 200);
  await failed;
  let time = 0;
  const outcome = await waitForRestart(origin, before, {
    now: () => time, pause: async () => { time += 1000; },
    read: async route => fetch(new URL(route, origin)).then(response => response.ok ? response.json() : null),
  });
  assert.equal(outcome.state, 'failed');
  assert.match(outcome.message!, /hard link/i);
  const after = await fetch(`${origin}/api/ping`).then(response => response.json());
  assert.equal(after.instanceId, before.instanceId);
});

test('approved warm handoff does not claim the public port before initial activation', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-startup-port' });
  const local = process.env.LOCALAPPDATA; process.env.LOCALAPPDATA = root; onTeardown(t, () => { if (local === undefined) delete process.env.LOCALAPPDATA; else process.env.LOCALAPPDATA = local; });
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'station');
  const entered = path.join(root, 'activation-entered'), release = path.join(root, 'release-activation');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Station fixture', type: 'platform', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'package.json'), JSON.stringify({ name: 'station-fixture', type: 'module', xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(plugin, 'packager.mjs'), `import { writeFile, access } from 'node:fs/promises'; export async function createPackager() { await writeFile(${JSON.stringify(entered)}, 'entered'); while (!(await access(${JSON.stringify(release)}).then(() => true, () => false))) await new Promise(resolve => setTimeout(resolve, 20)); return { name:'station', identityFields:[], validate:()=>[], build:async()=>({}) }; }`);
  const port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const supervisor = createHandoffSupervisor({ port, repo: path.join(root, 'core'), workspace, projects: workspace });
  onTeardown(t, async () => { await fs.writeFile(release, 'release'); await supervisor.close(); });
  const start = supervisor.start();
  const deadline = Date.now() + 10000;
  while (!(await fs.access(entered).then(() => true, () => false))) {
    if (Date.now() > deadline) throw new Error('The initial service did not begin activating');
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  await assert.rejects(fetch(`${origin}/api/ping`, { signal: AbortSignal.timeout(1000) }), error => (error as Error & { cause?: NodeJS.ErrnoException }).cause?.code === 'ECONNREFUSED');
  await fs.writeFile(release, 'release');
  await start;
  assert.equal((await fetch(`${origin}/api/ping`)).status, 200);
});
