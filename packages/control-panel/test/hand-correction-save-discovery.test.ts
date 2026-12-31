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
