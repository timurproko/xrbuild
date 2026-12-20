import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent: the layer once called Corrective skeleton is now named Smoothing, and presets saved before the rename still select it with their values;
// Finger hinge moved to Constraints, so a version 1 saved choice loses that one value and nothing else.
test('a preset saved before the rename still selects core/experimental-refiner, shown as Smoothing with its values intact', async t => {
  const root = await temporaryDirectory(t, { prefix: 'smoothing-rename' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(path.join(workspace, 'config/hands'), { recursive: true });
  const saved = { version: 1, selected: 'p-saved', presets: [{ id: 'p-saved', name: 'Saved before rename', provider: null, profile: {}, postprocessing: { version: 1, selected: null, settings: {} },
    correction: { version: 1, selected: { owner: 'core', id: 'experimental-refiner' }, settings: { 'core/experimental-refiner': { version: 1, values: { predictionMs: 20, outlierRejection: false, fingerHinge: 0.25 } } } } }] };
  await fs.writeFile(path.join(workspace, 'config/hands/presets.json'), JSON.stringify(saved));
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, async () => { panel.runner.s.phase = 'idle'; await app.close(); });
  const origin = `http://127.0.0.1:${port}`;
  const response = await fetch(`${origin}/api/hands/correction?presetId=p-saved`, { headers: { origin } });
  assert.equal(response.status, 200);
  const snapshot = await response.json() as any;
  assert.equal(snapshot.choice.version, 2); assert.deepEqual(snapshot.choice.layers.map((l: any) => l.key), [{ owner: 'core', id: 'experimental-refiner' }]);
  assert.deepEqual(snapshot.choice.layers[0].settings, { version: 2, values: { predictionMs: 20, outlierRejection: false } });
  const plugin = snapshot.plugins.find((p: any) => p.owner === 'core' && p.id === 'experimental-refiner');
  assert.equal(plugin.label, 'Smoothing'); assert.equal(plugin.declaration.label, 'Smoothing'); assert.equal(plugin.declaration.settingsVersion, 2);
  const layer = snapshot.plugins.find((p: any) => p.owner === 'core' && p.id === 'constraints');
  assert.equal(layer.label, 'Constraints'); assert.equal(layer.declaration.settingsVersion, 1);
  assert.deepEqual(layer.declaration.settings.map((d: any) => d.key), ['fingerHinge', 'jointLimits', 'spreadLimit', 'dipFollowsPip', 'thumbHinges', 'fingertipHold']);
});
