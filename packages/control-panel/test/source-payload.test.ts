import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { planSourcePayload, packagePayloadPaths, sourcePayloadPath } from '../src/source-payload.ts';

test('source payload retains dot folders and dependency outputs, but not Git, installations, caches or secrets', () => {
  for (const file of ['.hidden/index.js', 'src/.components/main.ts', '.compiled/main.js', '.artifacts/index.js', 'dist/index.js', 'build/index.js', '.gitignore', '.app-runtime/src/index.ts']) assert.equal(sourcePayloadPath(file), true, file);
  for (const file of ['.git/index', 'src/node_modules/helper/index.js', '.cache/index.js', 'src/.vite/out.js', '.env', '.hidden/.env.local', 'secrets/config.json', '.ssh/id_ecdsa', '.aws/credentials', '.azure/accessTokens.json', '.hidden/credentials.json', '.hidden/key.pem', '.xrbuild/private.js', '.npmrc']) assert.equal(sourcePayloadPath(file), false, file);
});

test('one plan defines both copy destinations and audited paths, including nested selected sources', () => {
  const app = path.resolve('fixture/app'), runtime = path.join(app, 'runtime');
  const inventory = (files: string[]) => ({ files, hashes: Object.fromEntries(files.map(file => [file, `hash:${file}`])) });
  const plan = planSourcePayload([
    { from: runtime, to: 'vendor/runtime', inventory: inventory(['package.json', '.hidden/index.js']) },
    { from: app, to: '.', inventory: inventory(['package.json', 'README.md', 'runtime/package.json', 'runtime/.hidden/index.js', '.app/index.js']) },
  ]);
  assert.ok(plan.copies.some(file => file.relative === 'vendor/runtime/.hidden/index.js'));
  assert.ok(plan.copies.some(file => file.relative === 'runtime/.hidden/index.js'));
  assert.ok(plan.copies.some(file => file.relative === '.app/index.js'));
  assert.ok(plan.copies.some(file => file.relative === 'README.app.md'));
  assert.ok(plan.copies.every(file => plan.paths.includes(file.relative)));
  assert.deepEqual(packagePayloadPaths(plan.paths, 'vendor/runtime').sort(), ['.hidden/index.js', 'package.json']);
});

test('already-vendored selected packages share their canonical copy and generated manifest without silently dropping files', () => {
  const app = path.resolve('fixture/app'), runtime = path.join(app, 'vendor/runtime');
  const inventory = (files: string[]) => ({ files, hashes: Object.fromEntries(files.map(file => [file, 'hash'])) });
  const plan = planSourcePayload([
    { from: runtime, to: 'vendor/runtime', inventory: inventory(['package.json', '.hidden/index.js']) },
    { from: app, to: '.', inventory: inventory(['package.json', 'vendor/runtime/package.json', 'vendor/runtime/.hidden/index.js']) },
  ]);
  assert.equal(plan.copies.filter(file => file.relative === 'vendor/runtime/.hidden/index.js').length, 1);
  assert.equal(plan.paths.filter(file => file === 'vendor/runtime/package.json').length, 1);
  assert.throws(() => planSourcePayload([
    { from: path.resolve('other/runtime'), to: 'vendor/runtime', inventory: inventory(['package.json']) },
    { from: app, to: '.', inventory: inventory(['vendor/runtime/package.json']) },
  ]), /collides with generated dependency metadata/);
});
