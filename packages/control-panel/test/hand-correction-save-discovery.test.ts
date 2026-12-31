import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent: XR2-1070 (a Hands correction save took 2 to 5 s on CI): saving a correction layer does not wait for the plugin
// scan that other changes force, which took 2 to 20 s in the CI logs.
test('a Hands correction save answers while a plugin scan is still running', async t => {
  const root = await temporaryDirectory(t, { prefix: 'correction-save-scan' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace, { recursive: true });
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  const scan = Promise.withResolvers<void>();
  panel.synchronizePluginServices = () => scan.promise;
  onTeardown(t, async () => { scan.resolve(); panel.runner.s.phase = 'idle'; await app.close(); });
  const origin = `http://127.0.0.1:${port}`, headers = { origin, 'content-type': 'application/json' };
  const read = await (await fetch(`${origin}/api/hands/correction`, { headers })).json() as any;
  const smoothing = { owner: 'core', id: 'experimental-refiner' };
  const saved = await Promise.race([
    fetch(`${origin}/api/hands/correction`, { method: 'PUT', headers, body: JSON.stringify({ presetId: read.presetId, selected: smoothing, enabled: true, values: {}, revision: read.revision, registryRevision: read.registryRevision }) }),
    new Promise<'waited'>(resolve => setTimeout(resolve, 5000, 'waited')),
  ]);
  assert.notEqual(saved, 'waited', 'the save is answered with the scan still pending');
  assert.equal((saved as Response).status, 200);
  const body = await (saved as Response).json() as any;
  assert.deepEqual(body.choice.layers.map((l: any) => l.key), [smoothing]);
});

// Intent: XR2-1072: the other Hands writes answer without a forced plugin scan too, because they read the plugin catalog
// from disk themselves; the postprocessing setup routes install into plugin files and keep waiting for the scan.
test('Hands writes answer while a plugin scan is still running, and the setup routes still wait for it', async t => {
  const root = await temporaryDirectory(t, { prefix: 'hands-writes-scan' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace, { recursive: true });
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  const scan = Promise.withResolvers<void>();
  panel.synchronizePluginServices = () => scan.promise;
  onTeardown(t, async () => { scan.resolve(); panel.runner.s.phase = 'idle'; await app.close(); });
  const origin = `http://127.0.0.1:${port}`, headers = { origin, 'content-type': 'application/json' };
  const send = (method: string, route: string) => {
    const abort = new AbortController();
    const request = fetch(`${origin}/api/${route}`, { method, headers, body: JSON.stringify({}), signal: abort.signal }).then(res => res.status);
    return { request, abort };
  };
  const writes: [string, string][] = [['PUT', 'hands'], ['POST', 'hands/apply'], ['POST', 'hands/drawing'], ['POST', 'hands/presets'], ['POST', 'hands/presets/import'],
    ['PUT', 'hands/presets/selected'], ['PUT', 'hands/presets/order'], ['PUT', 'hands/presets/none/values'], ['PATCH', 'hands/presets/none'], ['DELETE', 'hands/presets/none'],
    ['PUT', 'hands/postprocessing'], ['POST', 'hands/postprocessing/retry']];
  for (const [method, route] of writes) {
    const { request, abort } = send(method, route);
    const answered = await Promise.race([request, new Promise<'waited'>(resolve => setTimeout(resolve, 5000, 'waited'))]);
    abort.abort(); request.catch(() => {});
    assert.notEqual(answered, 'waited', `${method} ${route} answers with the scan still pending`);
  }
  const setup = send('POST', 'hands/postprocessing/setup-plan');
  assert.equal(await Promise.race([setup.request, new Promise<'waited'>(resolve => setTimeout(resolve, 1000, 'waited'))]), 'waited', 'setup waits for the scan');
  setup.abort.abort(); setup.request.catch(() => {});
});
