import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import { maintenanceBlockers } from '../ui/status-bar.js';

test('restart and confirmed quit both refuse an active rebuild, and Rebuild cannot start after restart admission', async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'rebuild-restart-'));
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve));
  t.after(async () => { await panel.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  const origin = new URL(panel.url).origin;
  const post = (route: string) => fetch(new URL(route, origin), { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{"confirm":true}' });
  const job = panel.panel.jobs.start('host-rebuild', null, 'Rebuild fixture', ctx => new Promise(resolve => ctx.signal!.addEventListener('abort', () => resolve(null), { once: true })));
  for (const route of ['/api/restart', '/api/quit']) {
    const response = await post(route);
    assert.equal(response.status, 409);
    assert.match(await response.text(), /Wait for Rebuild/);
  }
  panel.panel.jobs.cancel(job.id); await panel.panel.jobs.wait(job);
  panel.panel.restartPending = true;
  const blocked = await post('/api/host/rebuild');
  assert.equal(blocked.status, 503);
  assert.match(await blocked.text(), /panel is restarting/);
  assert.equal(panel.panel.jobs.active().length, 0);
  panel.panel.restartPending = false;
});

test('maintenance actions are blocked while the browser follows Restart', () => {
  assert.deepEqual(maintenanceBlockers([], { restarting: true }), { restart: 'Panel is restarting', rebuild: 'Panel is restarting', update: 'Panel is restarting' });
});

test('server shutdown cancels and drains its owned maintenance cleanup before returning', async t => {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'rebuild-drain-'));
  const panel = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port: await freePort() });
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  let cleaned = false;
  const job = panel.panel.jobs.start('host-rebuild', null, 'Rebuild cleanup fixture', async ctx => {
    try { await new Promise<void>(resolve => ctx.signal!.addEventListener('abort', () => resolve(), { once: true })); }
    finally { await new Promise(resolve => setTimeout(resolve, 20)); cleaned = true; }
  });
  await panel.close();
  assert.equal(cleaned, true);
  assert.equal(job.state, 'cancelled');
});
