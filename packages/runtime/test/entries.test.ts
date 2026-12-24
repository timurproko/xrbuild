import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import * as runtime from '../src/index.ts';
import * as react from '../src/react/index.ts';
import * as ui from '../src/ui/index.ts';
import * as controls from '../src/ui/react/index.ts';
import { MouseCursor } from '../src/interaction/core/cursor.ts';
import { createRequire } from 'node:module';
import { REVISION, Controls, Object3D } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

test('the runtime, addons and Fiber share the pinned three.js graph', () => {
  assert.equal(REVISION, '188');
  const cursor = new MouseCursor();
  assert.ok(cursor instanceof Object3D);
  cursor.dispose();
  assert.ok(OrbitControls.prototype instanceof Controls);
  const require = createRequire(import.meta.url);
  const fiber = createRequire(require.resolve('@react-three/fiber'));
  assert.equal(fiber.resolve('three'), require.resolve('three'));
});

test('standalone public entries expose neutral APIs', () => {
  for (const value of [runtime.createRuntime, runtime.createApp, runtime.AppDebug, react.mountApp, react.useRuntime, react.useFrame, ui.Button, controls.Button]) assert.equal(typeof value, 'function');
  for (const entry of [runtime, react, ui, controls]) assert.ok(Object.keys(entry).every(name => !/xrb/i.test(name)));
});
test('templates and embedded apps never use the core-only entry', async () => {
  const repo = fileURLToPath(new URL('../../../', import.meta.url));
  for (const relative of ['templates/app', 'embedded/projects']) {
    const root = path.join(repo, relative);
    for (const name of await fs.readdir(root, { recursive: true })) {
      if (!/\.(?:[cm]?js|tsx?|json)$/.test(name) || /(?:^|[\\/])(?:node_modules|dist|build)(?:[\\/])/.test(name)) continue;
      const text = await fs.readFile(path.join(root, name), 'utf8');
      assert.doesNotMatch(text, /@app\/runtime\/core(?:['"/]|$)/, `${relative}/${name}`);
    }
  }
});
test('all shipped source stays neutral and within the package', async () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url));
  for (const name of await fs.readdir(root, { recursive: true })) {
    if (!/\.(ts|tsx)$/.test(name)) continue;
    const text = await fs.readFile(path.join(root, name), 'utf8');
    assert.doesNotMatch(text, /xr[ -]?build|xrb[-_]|XRB_CORE|\bxrb\b/i, name);
    for (const match of text.matchAll(/(?:from\s*|import\s*\()['"]([^'"]+)['"]/g)) {
      if (!match[1].startsWith('.')) continue;
      const target = path.resolve(root, path.dirname(name), match[1]);
      assert.ok(target.startsWith(root), `${name}: import leaves package`);
      assert.ok((await fs.stat(target)).isFile(), `${name}: missing ${match[1]}`);
    }
  }
});
