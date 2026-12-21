import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
test('Hands and diagnostic SDK browser graphs use bounded installed imports and reject unrelated sources', async t => {
  const root = await temporaryDirectory(t, { prefix: 'hands-sdk' }), port = await freePort();
  const app = createServer({ repo: REPO, workspace: root, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${port}`, queue = ['hands', 'hand-source', 'hand-visual', 'hand-mesh-client', 'stereo', 'scene-hands', 'interaction/core/interactor'].map(name => `/sdk/${name}.js`), seen = new Set<string>();
    const diagnostic = await fs.readFile(path.join(REPO, 'packages/control-panel/ui/debug-background/scene.js'), 'utf8');
    const diagnosticRoots = [...diagnostic.matchAll(/from\s*['"](\/sdk\/[^'"]+)['"]/g)].map(match => match[1]);
    assert.deepEqual(diagnosticRoots.sort(), ['/sdk/channel.js','/sdk/debug-frame.js','/sdk/debug-renderer.js','/sdk/host.js']);
    queue.push(...diagnosticRoots);
    while (queue.length) {
      const name = queue.shift()!; if (seen.has(name)) continue; seen.add(name);
      const response = await fetch(base + name); assert.equal(response.status, 200, name);
      const source = await response.text(); assert.doesNotMatch(source, /from\s*['"][^'"]*\.ts['"]/);
      // Lazy modules (a correction layer's import()) are part of the closure too: a missing one only fails once it is added.
      for (const match of source.matchAll(/(?:from\s*|import\(\s*)['"](\.[^'"]+)['"]/g)) queue.push(new URL(match[1], base + name).pathname);
    }
    assert.ok(seen.has('/sdk/launch-parameters.js'), 'source policy includes its bounded launch-compatibility helper');
    assert.ok(seen.has('/sdk/native-channel.js'), 'the shared channel includes its document-bound native transport');
    assert.ok(seen.has('/sdk/hand-mesh-visual.js'), 'standard drawing dependency is included in the exact browser closure');
    assert.ok(seen.has('/sdk/hand-mesh-skin.js'), 'the per-bone mesh skinning module is in the checked browser closure');
    assert.ok(seen.has('/sdk/hand-mesh-retention.js'), 'the runtime-owned retention policy is in the checked browser closure');
    for (const name of ['hand-correction', 'hand-correction-stage', 'hand-correction-loader', 'hand-correction-modules', 'hand-correction-pose', 'hand-correction-kernel', 'hand-correction-settings', 'hand-correction-pose-settings', 'hand-joint-gate', 'hand-refiner-math', 'hand-rigid-filter'])
      assert.ok(seen.has(`/sdk/${name}.js`), 'the correction ingress and lazy registration closure coexist with mesh retention');
    const vendor = async (name: string) => {
      const response = await fetch(base + '/vendor/' + name);
      assert.equal(response.status, 200, name);
      return response.text();
    };
    assert.match(await vendor('three.module.js'), /from '\.\/three\.core\.js'/);
    assert.match(await vendor('three.core.js'), /const REVISION = '188'/);
    assert.match(await vendor('OrbitControls.js'), /from 'three'/);
    assert.equal((await fetch(base + '/vendor/three.webgpu.js')).status, 404);
    for (const name of ['/sdk/index.js', '/sdk/pointer.js', '/sdk/debug-overlay-live.js', '/sdk/component-settings-client.js', '/sdk/hands.ts', '/sdk/../../package.json']) assert.equal((await fetch(base + name)).status, 404, name);
    assert.equal(app.panel.jobs.list().length, 0); assert.equal(app.panel.runner.busy, false);
  } finally { await app.close(); }
});
