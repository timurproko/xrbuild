import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('approved warm handoff keeps the snapshot launcher process and public port through restart and quit', { timeout: 30000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'handoff-cli' });
  const workspace = path.join(root, 'workspace'), port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/server.ts', import.meta.url)), `--workspace=${workspace}`], {
    env: { ...process.env, XRB_HOME: workspace, XRB_PANEL_PORT: String(port), XRB_DEV_SNAPSHOT: root, LOCALAPPDATA: root },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  child.stdout.resume(); child.stderr.resume();
  const exited = once(child, 'exit');
  onTeardown(t, async () => { if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; } });
  const readPing = async () => fetch(`${origin}/api/ping`).then(response => response.ok ? response.json() : null, () => null);
  async function waitForPing(previous?: string) {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) throw new Error(`Launcher exited ${child.exitCode} during restart`);
      const ping = await readPing();
      if (ping && (!previous || ping.instanceId !== previous)) return ping;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('The panel did not answer in time');
  }
  const before = await waitForPing();
  assert.equal(before.pid, child.pid);
  const restart = await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(restart.status, 200);
  const after = await waitForPing(before.instanceId);
  assert.notEqual(after.instanceId, before.instanceId);
  assert.equal(after.pid, child.pid);
  const log = await fs.readFile(path.join(root, 'XRBuild', 'logs', 'control-panel.log'), 'utf8');
  assert.match(log, /\[panel\] restart requested/);
  const quit = await fetch(`${origin}/api/quit`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  assert.equal(quit.status, 200);
  assert.equal((await exited)[0], 0);
});

test('review choice returns exit 75 when loaded front files change in a snapshot', { timeout: 45000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'cold-front-cli' });
  const panel = path.join(root, 'core', 'packages', 'control-panel');
  const source = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
  await fs.mkdir(panel, { recursive: true });
  await fs.cp(path.join(source, 'src'), path.join(panel, 'src'), { recursive: true });
  await fs.cp(path.join(source, 'ui'), path.join(panel, 'ui'), { recursive: true });
  await fs.copyFile(path.join(source, 'package.json'), path.join(panel, 'package.json'));
  await fs.symlink(path.join(source, 'node_modules'), path.join(panel, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const workspace = path.join(root, 'workspace'), port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const entry = path.join(panel, 'src', 'server.ts');
  const launch = () => {
    const child = spawn(process.execPath, [entry, `--workspace=${workspace}`], { env: { ...process.env, XRB_HOME: workspace, XRB_PANEL_PORT: String(port), XRB_DEV_SNAPSHOT: root, LOCALAPPDATA: root }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.resume(); child.stderr.resume();
    return child;
  };
  const children: ReturnType<typeof launch>[] = [];
  onTeardown(t, async () => { for (const child of children) if (child.exitCode === null && child.signalCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; } });
  const waitPing = async () => {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      const current = children.at(-1);
      if (current?.exitCode !== null && current?.exitCode !== undefined) throw new Error(`The isolated launcher exited ${current.exitCode} before answering`);
      const ping = await fetch(`${origin}/api/ping`).then(response => response.ok ? response.json() : null, () => null);
      if (ping?.app === 'xrb-control-panel') return ping;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('The isolated panel did not answer');
  };
  const first = launch(); children.push(first);
  const firstExit = once(first, 'exit');
  const before = await waitPing();
  await fs.appendFile(entry, '\n');
  assert.equal((await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' })).status, 200);
  let afterServerEdit = before;
  const deadline = Date.now() + 15000;
  while (afterServerEdit.instanceId === before.instanceId && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    afterServerEdit = await waitPing();
  }
  assert.notEqual(afterServerEdit.instanceId, before.instanceId);
  assert.equal(afterServerEdit.pid, before.pid);
  await fs.appendFile(path.join(panel, 'src', 'panel-front.ts'), '\n');
  assert.equal((await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' })).status, 200);
  assert.equal((await firstExit)[0], 75);
  const second = launch(); children.push(second);
  const secondExit = once(second, 'exit');
  const after = await waitPing();
  assert.notEqual(after.pid, before.pid);
  assert.notEqual(after.instanceId, before.instanceId);
  assert.equal((await fetch(`${origin}/api/quit`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' })).status, 200);
  assert.equal((await secondExit)[0], 0);
});

test('review choice silently relaunches a shortcut when loaded front files change', { skip: process.platform !== 'win32', timeout: 45000 }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'cold-front-shortcut' });
  const panel = path.join(root, 'core', 'packages', 'control-panel');
  const source = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
  await fs.mkdir(panel, { recursive: true });
  await fs.cp(path.join(source, 'src'), path.join(panel, 'src'), { recursive: true });
  await fs.cp(path.join(source, 'ui'), path.join(panel, 'ui'), { recursive: true });
  await fs.copyFile(path.join(source, 'package.json'), path.join(panel, 'package.json'));
  await fs.symlink(path.join(source, 'node_modules'), path.join(panel, 'node_modules'), 'junction');
  const workspace = path.join(root, 'workspace'), port = await freePort(), origin = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(panel, 'src', 'server.ts'), `--workspace=${workspace}`, '--shortcut-launch=repository'], { env: { ...process.env, XRB_HOME: workspace, XRB_PANEL_PORT: String(port), LOCALAPPDATA: root, XRB_DEV_SNAPSHOT: '' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  child.stdout.resume(); child.stderr.resume();
  const exited = once(child, 'exit');
  const readPing = async () => fetch(`${origin}/api/ping`).then(response => response.ok ? response.json() : null, () => null);
  onTeardown(t, async () => {
    const ping = await readPing();
    if (ping?.app === 'xrb-control-panel') await fetch(`${origin}/api/quit`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' }).catch(() => {});
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exited;
  });
  const waitPing = async (previous?: string) => {
    const until = Date.now() + 15000;
    while (Date.now() < until) {
      const ping = await readPing();
      if (ping?.app === 'xrb-control-panel' && (!previous || ping.instanceId !== previous)) return ping;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('The shortcut panel did not answer');
  };
  const before = await waitPing();
  await fs.appendFile(path.join(panel, 'src', 'panel-front.ts'), '\n');
  assert.equal((await fetch(`${origin}/api/restart`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}' })).status, 200);
  assert.equal((await exited)[0], 0);
  const after = await waitPing(before.instanceId);
  assert.notEqual(after.pid, before.pid);
  assert.equal((await fetch(`${origin}/api/quit`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' })).status, 200);
  const until = Date.now() + 10000;
  while (await readPing()) { if (Date.now() > until) throw new Error('The relaunched panel did not quit'); await new Promise(resolve => setTimeout(resolve, 50)); }
});
