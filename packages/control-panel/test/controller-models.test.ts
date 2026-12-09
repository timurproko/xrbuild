import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { REPO } from '../src/env.ts';
import { CONTROLLER_MODELS_FOLDER, CONTROLLER_PROFILES_PACKAGE, safeRelative, stageControllerModels } from '../src/controller-models.ts';

// The real vendored package, staged as a headset build would: bytes, licence, notice, manifest and every animation node.
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const vendored = JSON.parse(await fs.readFile(path.join(REPO, 'third_party', CONTROLLER_PROFILES_PACKAGE, 'vendored.json'), 'utf8')) as
  { licence: { file: string }; files: Record<string, { size: number; sha256: string }> };

/** Node names of a binary glTF (its JSON chunk). */
function glbNodeNames(glb: Buffer): Set<string> {
  assert.equal(glb.readUInt32LE(0), 0x46546c67, 'glTF magic');
  const length = glb.readUInt32LE(12);
  assert.equal(glb.readUInt32LE(16), 0x4e4f534a, 'first chunk is JSON');
  const json = JSON.parse(glb.subarray(20, 20 + length).toString('utf8')) as { nodes?: { name?: string }[] };
  return new Set((json.nodes ?? []).map(n => n.name).filter((n): n is string => typeof n === 'string'));
}

async function staged(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'controller-models-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const app = path.join(root, 'package', 'app');
  await fs.mkdir(app, { recursive: true });
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><title>App</title>\n');
  return { root, app, files: await stageControllerModels(app) };
}

test('staged controller models equal the vendored bytes and carry the licence, notice and manifest', async t => {
  const { app, files } = await staged(t);
  const byPath = new Map(files.map(f => [f.path, f]));
  for (const [file, { size, sha256 }] of Object.entries(vendored.files)) {
    const entry = byPath.get(`${CONTROLLER_MODELS_FOLDER}/${file}`);
    assert.ok(entry, `${file} staged`);
    assert.equal(entry.size, size); assert.equal(entry.sha256, sha256);
    assert.equal(sha(await fs.readFile(path.join(app, CONTROLLER_MODELS_FOLDER, ...file.split('/')))), sha256);
  }
  assert.ok(byPath.has(`${CONTROLLER_MODELS_FOLDER}/${vendored.licence.file}`));
  assert.ok(byPath.has(`${CONTROLLER_MODELS_FOLDER}/VENDORED-NOTICE.txt`));
  assert.ok(byPath.has(`${CONTROLLER_MODELS_FOLDER}/manifest.json`));
  for (const f of files) assert.equal(sha(await fs.readFile(path.join(app, ...f.path.split('/')))), f.sha256, f.path);
});

test('the manifest lists every vendored profile with its id, fallbacks and hands', async t => {
  const { app } = await staged(t);
  const base = path.join(app, CONTROLLER_MODELS_FOLDER);
  const manifest = JSON.parse(await fs.readFile(path.join(base, 'manifest.json'), 'utf8')) as
    { version: number; profiles: { id: string; path: string; fallbacks: string[]; hands: string[] }[] };
  assert.equal(manifest.version, 1);
  const profileFiles = Object.keys(vendored.files).filter(f => f.endsWith('/profile.json')).sort();
  assert.equal(manifest.profiles.length, profileFiles.length);
  assert.ok(manifest.profiles.length >= 3);
  for (const file of profileFiles) {
    const json = JSON.parse(await fs.readFile(path.join(base, ...file.split('/')), 'utf8'));
    const entry = manifest.profiles.find(p => p.id === json.profileId);
    assert.ok(entry, `profile from ${file}`);
    assert.equal(entry.path, path.posix.dirname(file));
    assert.ok(safeRelative(entry.path));
    assert.deepEqual(entry.fallbacks, json.fallbackProfileIds);
    assert.deepEqual(entry.hands, ['left', 'right']);
  }
});

// Upstream models have no nodes for the left menu button (the runtime skips missing nodes); every other response resolves.
test('every visual response of every vendored profile finds its nodes in the model, except the left menu button', async () => {
  const files = path.join(REPO, 'third_party', CONTROLLER_PROFILES_PACKAGE, 'files');
  for (const file of Object.keys(vendored.files).filter(f => f.endsWith('/profile.json'))) {
    const json = JSON.parse(await fs.readFile(path.join(files, ...file.split('/')), 'utf8')) as
      { layouts: Record<string, { components: Record<string, { visualResponses?: Record<string, { valueNodeName: string; minNodeName?: string; maxNodeName?: string; valueNodeProperty: string }> }> }> };
    for (const hand of ['left', 'right']) {
      const names = glbNodeNames(await fs.readFile(path.join(files, ...path.posix.dirname(file).split('/'), `${hand}.glb`)));
      for (const [component, { visualResponses = {} }] of Object.entries(json.layouts[hand].components)) {
        for (const [name, r] of Object.entries(visualResponses)) {
          const needed = [r.valueNodeName, ...(r.valueNodeProperty === 'transform' ? [r.minNodeName!, r.maxNodeName!] : [])];
          const missing = needed.filter(node => !names.has(node));
          if (hand === 'left' && component === 'menu') continue;
          assert.deepEqual(missing, [], `${file} ${hand} ${component} ${name}`);
        }
      }
    }
  }
});

test('a staged headset tree with controller models passes the package leak gate', async t => {
  const { root, app, files } = await staged(t);
  const declared: Record<string, string> = { 'app/index.html': sha(await fs.readFile(path.join(app, 'index.html'))) };
  for (const f of files) declared[`app/${f.path}`] = f.sha256;
  await verifyDelivery(path.join(root, 'package'), declared);
});

test('an app that already has the folder stops staging', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'controller-models-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, CONTROLLER_MODELS_FOLDER));
  await assert.rejects(stageControllerModels(root), /already has a "xr-controllers" folder/);
});

test('manifest paths must stay relative', () => {
  for (const bad of ['', '/x', '../x', 'a/../b', 'https://cdn.example/x', 'C:/x', 'a\\b', 'a//b']) assert.equal(safeRelative(bad), false, bad);
  assert.equal(safeRelative('dist/profiles/a'), true);
});
