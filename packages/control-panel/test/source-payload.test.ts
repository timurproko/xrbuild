import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { planSourcePayload, packagePayloadPaths, sourcePayloadPath, sourceAppName } from '../src/source-payload.ts';
import { portableFile } from '../src/package-content.ts';

test('the export file name follows the app title with the Desktop rule, narrowed to portable names', () => {
  const cases: Array<[string, string]> = [['Orbit Demo', 'Orbit Demo'], ['My App: Demo', 'My App- Demo'], ['Café "Pro"?', 'Caf- -Pro--'],
    ['  .Hidden. ', 'Hidden'], ['con', 'app-con'], ['***', 'app'], ['', 'app'], ['A & B', 'A - B']];
  for (const [title, name] of cases) {
    assert.equal(sourceAppName(title), name, title);
    for (const file of [`${name}.sh`, `${name}-abc123.zip`]) assert.doesNotThrow(() => portableFile(file), file);
  }
  assert.ok(sourceAppName('x'.repeat(200)).length <= 80);
});

test("the app's launchers are reserved export destinations; start.cmd is no longer generated", () => {
  const inventory = (files: string[]) => ({ files, hashes: Object.fromEntries(files.map(file => [file, 'hash'])) });
  const plan = planSourcePayload([{ from: path.resolve('app'), to: '.', inventory: inventory(['package.json', 'start.cmd']) }], 'My App');
  for (const file of ['My App.cmd', 'My App.sh', 'start.mjs']) assert.ok(plan.paths.includes(file), file);
  assert.ok(plan.copies.some(file => file.relative === 'start.cmd'), "an app file named start.cmd is the app's own");
  for (const file of ['my app.CMD', 'My App.sh', 'start.mjs']) assert.throws(() => planSourcePayload([{ from: path.resolve('app'), to: '.', inventory: inventory([file]) }], 'My App'), /reserved export destination/, file);
});

test('source payload retains dot folders and dependency outputs, but not Git, installations, caches, agent scratch or secrets', () => {
  for (const file of ['.hidden/index.js', 'src/.components/main.ts', '.compiled/main.js', 'dist/index.js', 'build/index.js', '.gitignore', '.app-runtime/src/index.ts']) assert.equal(sourcePayloadPath(file), true, file);
  for (const file of ['.git/index', 'src/node_modules/helper/index.js', '.cache/index.js', 'src/.vite/out.js', '.artifacts/yorvi-ch1/proof.tsx', 'src/.artifacts/profile/Default/Cookies', '.env', '.hidden/.env.local', 'secrets/config.json', '.ssh/id_ecdsa', '.aws/credentials', '.azure/accessTokens.json', '.hidden/credentials.json', '.hidden/key.pem', '.xrbuild/private.js', '.npmrc']) assert.equal(sourcePayloadPath(file), false, file);
});

test('private plugin signing subtrees are excluded wholesale, but authored signing assets stay', () => {
  for (const file of ['config/plugins/platform-neutral/signing', 'config/plugins/platform-neutral/signing/com.example.app/android.keystore', 'config/plugins/platform-neutral/signing/com.example.app/secret.json', 'config/plugins/platform-neutral/signing/.control/app.lock', 'config/plugins/platform-neutral/signing/.app.preparing-123/neutral.bin', 'CONFIG/PLUGINS/platform-neutral/SIGNING/app/neutral.bin']) assert.equal(sourcePayloadPath(file), false, file);
  assert.equal(sourcePayloadPath('src/signing/widget.js'), true);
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

test('source payload leaves out tests and vendored package READMEs, keeping app files', () => {
  for (const file of ['test/build.test.mjs', 'src/__tests__/a.ts', 'tests/x.js', 'src/widget.spec.ts', 'src/main.test.js', 'vendor/package-1-2/test/layout.test.mjs'])
    assert.equal(sourcePayloadPath(file), false, file);
  for (const file of ['src/main.js', 'README.md', 'src/testing-utils.js', 'vendor/package-1-2/index.js', 'docs/README.md'])
    assert.equal(sourcePayloadPath(file), true, file);
});

test('a bundled dependency README is left out; the app README stays as README.app.md', () => {
  const inventory = (files: string[]) => ({ files, hashes: Object.fromEntries(files.map(f => [f, 'h'])) });
  const plan = planSourcePayload([{ from: '/app', to: '.', inventory: inventory(['README.md', 'src/main.js']) }, { from: '/dep', to: 'vendor/package-1-2', inventory: inventory(['README.md', 'index.js']) }]);
  const copied = plan.copies.map(copy => copy.relative).sort();
  assert.deepEqual(copied, ['README.app.md', 'src/main.js', 'vendor/package-1-2/index.js']);
});
