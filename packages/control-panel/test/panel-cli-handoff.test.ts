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
