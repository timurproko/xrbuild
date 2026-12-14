import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { assetUrl, APP_ASSETS_FOLDER } from '../src/index.ts';
import { appAssets, assetFile, assetType, listAppAssets } from '../src/vite/app-assets.mjs';

test('assetUrl resolves a file in the app\'s assets/ folder against the page, the same in dev, build and packages', () => {
  assert.equal(APP_ASSETS_FOLDER, 'assets');
  assert.equal(assetUrl('models/hand.glb', 'http://localhost:5173/'), 'http://localhost:5173/assets/models/hand.glb', 'dev server');
  assert.equal(assetUrl('models/hand.glb', 'https://app.local/index.html'), 'https://app.local/assets/models/hand.glb', 'app-host and packages');
  assert.equal(assetUrl('./assets/hdri/lab 1.hdr', 'https://app.local/'), 'https://app.local/assets/hdri/lab%201.hdr', 'leading ./ and assets/ are ignored; names are encoded');
  assert.equal(assetUrl('/sounds/pop.mp3', 'https://app.local/apps/demo/'), 'https://app.local/apps/demo/assets/sounds/pop.mp3', 'relative to the page');
  assert.equal(assetUrl('https://cdn.example/x.glb'), 'https://cdn.example/x.glb', 'an absolute URL passes');
  assert.throws(() => assetUrl('../secret.txt', 'https://app.local/'), /leaves the app's assets\/ folder/);
  assert.throws(() => assetUrl('', 'https://app.local/'), /needs a file/);
});

async function appFolder(t: Parameters<typeof temporaryDirectory>[0]) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'app-assets' }));
  const dir = path.join(root, 'assets');
  for (const [file, text] of [['models/hand.glb', 'glb'], ['textures/wood.png', 'png'], ['README.md', 'notes'], ['.DS_Store', 'x'], ['hdri/.hidden/a.hdr', 'h']]) {
    await fs.mkdir(path.dirname(path.join(dir, file)), { recursive: true });
    await fs.writeFile(path.join(dir, file), text);
  }
  return { root, dir };
}

test('appAssets ships every file of assets/ as dist/assets/, leaves notes and hidden files out and refuses a clash', async (t) => {
  const { root, dir } = await appFolder(t);
  assert.deepEqual(listAppAssets(dir), ['models/hand.glb', 'textures/wood.png']);
  const plugin = appAssets() as unknown as { configResolved(c: object): void; generateBundle(this: object, o: object, b: Record<string, unknown>): void };
  const logs: string[] = [];
  plugin.configResolved({ root, base: './', logger: { info: (m: string) => logs.push(m) } });
  const emitted: { fileName: string; source: Buffer }[] = [];
  plugin.generateBundle.call({ emitFile: (f: { fileName: string; source: Buffer }) => emitted.push(f), error: (m: string) => { throw new Error(m); } }, {}, {});
  assert.deepEqual(emitted.map((f) => f.fileName), ['assets/models/hand.glb', 'assets/textures/wood.png']);
  assert.equal(emitted[0].source.toString(), 'glb');
  assert.match(logs[0], /2 files from assets\//);
  assert.throws(() => plugin.generateBundle.call({ emitFile() {}, error: (m: string) => { throw new Error(m); } }, {}, { 'assets/models/hand.glb': {} }), /same path as a generated file/);
});

test('the dev server answers base/assets/<file> from the folder and nothing outside it', async (t) => {
  const { dir } = await appFolder(t);
  assert.equal(assetFile(dir, '/', '/assets/models/hand.glb?import'), path.join(dir, 'models', 'hand.glb'));
  assert.equal(assetFile(dir, '/app/', '/app/assets/textures/wood.png'), path.join(dir, 'textures', 'wood.png'));
  for (const request of ['/assets/README.md', '/assets/.DS_Store', '/assets/../package.json', '/assets/%2e%2e/package.json', '/assets/missing.glb', '/src/main.tsx', '/assets/']) assert.equal(assetFile(dir, '/', request), null, request);
  assert.equal(assetType('a.glb'), 'model/gltf-binary');
  assert.equal(assetType('a.hdr'), 'image/vnd.radiance');
  assert.equal(assetType('a.unknown'), 'application/octet-stream');
});
