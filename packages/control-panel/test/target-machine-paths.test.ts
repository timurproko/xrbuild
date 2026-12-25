import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { peFixture } from './pe.fixture.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { prepareDelivery, prepareDeliveryWithReviews, buildDelivery } from '../src/build-pipeline.ts';
import { resolvePackagerInputs, stageResolvedInputs } from '../src/package-staging.ts';
import { bindTargetMachinePaths } from '../src/target-machine-paths.ts';
import { verifyDelivery } from '../src/delivery-gates.ts';
import { digest, portableHostConfig } from '../src/package-content.ts';
import { stageDesktopPackage, packager } from '@xr-build/desktop-package/testing';
import { readZipEntry } from '../src/packages.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { bindPrerequisiteResources, buildPrerequisiteResources, SETUP_RESOURCE_PREFIX } from '../src/prerequisite-resources.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

const destination = 'C:/Rig data/calib_param_v1.json';
async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'target-settings' });
  const put = async (name: string, value: string | Buffer | object) => {
    const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file;
  };
  const declaration = { title: 'Tracker', type: 'input', version: '1.0.0', settings: [{ key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '', targetMachinePath: true }] };
  const metadata = await put('author-workspace/plugins/input-tracker/xrb-plugin.json', declaration);
  const sourceRoot = path.dirname(metadata), bin = path.join(sourceRoot, 'bin');
  await put('author-workspace/plugins/input-tracker/bin/tracker.dll', peFixture());
  await put('author-workspace/plugins/input-tracker/bin/xrb-runtime.json', { version: 1, files: ['tracker.dll'] });
  await put('host-runtime/app-host.exe', 'host'); await put('host-runtime/libcef.dll', 'browser');
  await put('web-app/index.html', '<html>Portable app</html>');
  await fs.mkdir(path.join(root, 'author-workspace/third_party'));
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '' };
  const logs: string[] = [];
  const options: PackagerBuildOptions = { workspace: path.join(root, 'author-workspace'), app: path.join(root, 'web-app'), runtimeDir: path.join(root, 'host-runtime'), plugins: ['tracker'],
    pluginDirs: { tracker: bin }, pluginPayloads: { tracker: { owner: 'workspace:input-tracker', sourceRoot, dependencyRoot: path.join(root, 'author-workspace/third_party') } }, selection,
    config: { ...selection, plugins: { tracker: { calibrationPath: destination } } }, projectName: 'Sample', identity: { id: 'sample', version: '1.0.0' }, out: path.join(root, 'package-output'), workDir: path.join(root, 'package-work'), log: message => logs.push(message) };
  return { root, put, options, logs, metadata, declaration };
}
function value(options: PackagerBuildOptions, pathValue: unknown) { options.config!.plugins.tracker = { calibrationPath: pathValue }; }

test('declared target paths pass real resolve/stage/gate and Desktop unchanged in both Embed modes', async t => {
  const f = await fixture(t);
  for (const [index, pathValue] of [destination, 'C:\\Rig data\\calib_param_v1.json', '\\\\rig-share\\data\\calibration.json', '/opt/rig data/calibration.json', 'C:/Rig data/測定.json', '', 'rig-data/calibration.json'].entries()) {
    for (const embed of [true, false]) {
      value(f.options, pathValue); f.logs.length = 0;
      const staged = await prepareDelivery({ ...f.options, embed, launchUrl: 'https://example.test/apps/sample/' }, path.join(f.root, `stage-${index}-${embed}`));
      assert.deepEqual(staged.config!.plugins.tracker, { calibrationPath: pathValue });
      assert.ok(Object.isFrozen(staged.config!.plugins.tracker));
      assert.equal(staged.workspace, undefined); assert.equal((staged as any).targetMachinePaths, undefined);
      const folder = path.join(f.root, `desktop-${index}-${embed}`);
      await stageDesktopPackage(staged, folder);
      const bytes = await fs.readFile(path.join(folder, 'app.json'));
      assert.deepEqual(bytes, await fs.readFile(path.join(staged.stagedTree!.root, 'config.json')));
      assert.equal(JSON.parse(bytes.toString()).plugins.tracker.calibrationPath, pathValue);
      if (index < 5) {
        assert.ok(f.logs.some(line => line.includes('target-machine path setting: tracker.calibrationPath') && line.includes(JSON.stringify(pathValue)) && line.includes('target supplies the file')));
        assert.ok(!Object.keys(staged.stagedTree!.files).some(file => file.endsWith('calibration.json') || file.endsWith('calib_param_v1.json')));
        assert.ok(!(await fs.readFile(path.join(staged.runtimeDir, 'closure-summary.json'), 'utf8')).includes(pathValue));
      } else assert.ok(!f.logs.some(line => line.includes('target-machine path setting:')));
    }
  }
});

test('the same value in an undeclared setting, nested object, array or another plugin fails real staging', async t => {
  const f = await fixture(t);
  for (const [index, settings] of [
    { calibrationPath: destination, otherPath: destination },
    { calibrationPath: destination, nested: { calibrationPath: destination } },
    { calibrationPath: [destination] },
    { calibrationPath: { calibrationPath: destination } },
  ].entries()) {
    f.options.config!.plugins = { tracker: settings };
    await assert.rejects(prepareDelivery(f.options, path.join(f.root, `bad-${index}`)), /machine-local/);
  }
  await f.put('author-workspace/plugins/input-other/xrb-plugin.json', { title: 'Other', type: 'input', version: '1.0.0', settings: [] });
  const sourceRoot = path.join(f.options.workspace!, 'plugins/input-other');
  await f.put('author-workspace/plugins/input-other/bin/other.dll', peFixture());
  await f.put('author-workspace/plugins/input-other/bin/xrb-runtime.json', { version: 1, files: ['other.dll'] });
  f.options.selection.inputs!.push('other');
  f.options.plugins.push('other'); f.options.pluginDirs!.other = path.join(sourceRoot, 'bin');
  f.options.pluginPayloads!.other = { owner: 'workspace:input-other', sourceRoot, dependencyRoot: f.options.pluginPayloads!.tracker.dependencyRoot };
  f.options.config!.plugins = { tracker: { calibrationPath: destination }, other: { calibrationPath: destination } };
  await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'other-plugin')), /machine-local/);
});

test('no metadata, false annotation, wrong owner, disabled origin and unrelated binaries grant no permission', async t => {
  for (const mode of ['missing', 'false', 'wrong-owner', 'wrong-bin', 'disabled', 'unselected', 'forged']) {
    const f = await fixture(t);
    if (mode === 'missing') await fs.rm(f.metadata);
    if (mode === 'false') await fs.writeFile(f.metadata, JSON.stringify({ ...f.declaration, settings: [{ ...f.declaration.settings[0], targetMachinePath: false }] }));
    if (mode === 'wrong-owner') f.options.pluginPayloads!.tracker.owner = 'workspace:unrelated';
    if (mode === 'wrong-bin') f.options.pluginDirs!.tracker = f.options.runtimeDir;
    if (mode === 'disabled') await f.put('author-workspace/xrb-plugins.json', { disabled: ['input-tracker'], settings: {}, panelSettings: {} });
    if (mode === 'unselected') { f.options.pluginPayloads!.unselected = f.options.pluginPayloads!.tracker; delete f.options.pluginPayloads!.tracker; }
    if (mode === 'forged') { delete f.options.pluginPayloads; (f.options as any).targetMachinePaths = {}; }
    await assert.rejects(prepareDelivery(f.options, path.join(f.root, mode)), /machine-local|owner/, mode);
  }
  const f = await fixture(t);
  assert.throws(() => portableHostConfig({ ...f.options, targetMachinePaths: {} }), /Invalid target-machine/);
});

test('protected workspace, repository, profile, source, preparation and build roots never pass', async t => {
  const f = await fixture(t);
  const staging = path.join(f.root, 'staged-protected');
  for (const authorRoot of [f.options.workspace!, REPO, os.homedir(), f.options.app, f.options.runtimeDir, f.options.pluginPayloads!.tracker.sourceRoot,
    f.options.pluginPayloads!.tracker.dependencyRoot, f.options.workDir, f.options.out, staging]) {
    for (const spelling of [path.join(authorRoot, 'calibration.json'), path.join(authorRoot, 'calibration.json').replaceAll('\\', '/').toUpperCase(),
      `${authorRoot.replaceAll('\\', '/')}/nested/../calibration.json`, `${authorRoot.replaceAll('\\', '/')}/calibration.json`.replaceAll('/', '%2f')]) {
      value(f.options, spelling);
      await assert.rejects(prepareDelivery(f.options, staging), /protected author|machine-local/);
    }
  }
  // Traversal starts outside a protected root; normalization, not merely a literal prefix, must catch it.
  const parent = path.dirname(f.options.workspace!);
  value(f.options, `${parent.replaceAll('\\', '/')}/other/../${path.basename(f.options.workspace!)}/calibration.json`);
  await assert.rejects(prepareDelivery(f.options, staging), /protected author/);
  // Independent raw fingerprint protection also applies outside any literal author-root prefix.
  value(f.options, 'C:/Rig data/author-workspace/calibration.json');
  await assert.rejects(prepareDelivery(f.options, staging), /protected author/);
  for (const malformed of ['file:///C:/Rig/calibration.json', '\\\\?\\C:\\Rig\\calibration.json', '\\\\.\\PhysicalDrive0', '\\Rig\\calibration.json', 'C:/Rig/calibration.json:stream', 'C:/Rig/invalid?.json']) {
    value(f.options, malformed);
    await assert.rejects(prepareDelivery(f.options, staging), /Unsupported target-machine/);
  }
});

test('final config scan is structural, bound to exact bytes/inventory/root, and raw gates stay strict', async t => {
  const f = await fixture(t), folder = path.join(f.root, 'gate-stage');
  const closure = await resolvePackagerInputs(f.options, false, folder), staged = await stageResolvedInputs(closure, folder);
  const files = staged.stagedTree!.files, context = await bindTargetMachinePaths(folder, files, closure.targetMachinePaths);
  await verifyDelivery(folder, files, undefined, 'package', undefined, undefined, undefined, context);
  await assert.rejects(verifyDelivery(folder, files), /absolute author path/);
  await assert.rejects(verifyDelivery(folder, files, undefined, 'package', undefined, undefined, undefined, {}), /cross-build/);
  const copy = path.join(f.root, 'gate-copy'); await fs.cp(folder, copy, { recursive: true });
  await assert.rejects(verifyDelivery(copy, files, undefined, 'package', undefined, undefined, undefined, context), /cross-build/);
  await assert.rejects(verifyDelivery(folder, { ...files }, undefined, 'package', undefined, undefined, undefined, context), /cross-build/);
  const original = JSON.parse(await fs.readFile(path.join(folder, 'config.json'), 'utf8'));
  for (const alter of [
    (config: any) => { config.anotherLocation = destination; },
    (config: any) => { config.plugins.tracker.nested = { calibrationPath: destination }; },
    (config: any) => { config.plugins.tracker.array = [destination]; },
    (config: any) => { config.plugins.other = { calibrationPath: destination }; },
    (config: any) => { config.plugins.tracker.calibrationPath = 'C:/Another rig/calibration.json'; },
  ]) {
    const config = structuredClone(original); alter(config);
    await fs.writeFile(path.join(folder, 'config.json'), JSON.stringify(config));
    const changed = Object.freeze({ ...files, 'config.json': await digest(path.join(folder, 'config.json')) });
    const fresh = await bindTargetMachinePaths(folder, changed, closure.targetMachinePaths);
    await assert.rejects(verifyDelivery(folder, changed, undefined, 'package', undefined, undefined, undefined, fresh), /machine-local|location or value changed/);
    await assert.rejects(verifyDelivery(folder, files, undefined, 'package', undefined, undefined, undefined, context), /changed|cross-build/);
  }
});

test('target-path and prerequisite-resource contexts compose without sharing authority', async t => {
  const f = await fixture(t), folder = path.join(f.root, 'combined-contexts');
  const closure = await resolvePackagerInputs(f.options, false, folder), staged = await stageResolvedInputs(closure, folder);
  const bundle = await buildPrerequisiteResources();
  await fs.mkdir(path.join(folder, SETUP_RESOURCE_PREFIX), { recursive: true });
  const inventory = { ...staged.stagedTree!.files };
  for (const [name, text] of Object.entries(bundle.files)) {
    await fs.writeFile(path.join(folder, SETUP_RESOURCE_PREFIX, name), text);
    inventory[SETUP_RESOURCE_PREFIX + name] = bundle.hashes[name];
  }
  const files = Object.freeze(inventory);
  const resources = await bindPrerequisiteResources(bundle, folder, files);
  const target = await bindTargetMachinePaths(folder, files, closure.targetMachinePaths);
  await verifyDelivery(folder, files, undefined, 'package', undefined, undefined, resources, target);
  await assert.rejects(verifyDelivery(folder, files, undefined, 'package', undefined, undefined, resources), /absolute author path/);
  // The prerequisite resources carry no markers now, so the marker comes from a leftover file in the tree.
  await fs.writeFile(path.join(folder, 'app/xrb-leftover.js'), '/* xrb-leftover */');
  const leaked = Object.freeze({ ...files, 'app/xrb-leftover.js': await digest(path.join(folder, 'app/xrb-leftover.js')) });
  await assert.rejects(verifyDelivery(folder, leaked, undefined, 'package', undefined, undefined, undefined, target), /build-tool marker/);
  await fs.rm(path.join(folder, 'app/xrb-leftover.js'));
  await assert.rejects(verifyDelivery(folder, files, undefined, 'package', undefined, undefined, target, resources), /resource authority/);
  await assert.rejects(verifyDelivery(folder, files, undefined, 'source', undefined, undefined, resources, target), /not valid for source exports/);
  await fs.writeFile(path.join(folder, 'app/other.json'), JSON.stringify({ calibrationPath: destination }));
  const changed = Object.freeze({ ...files, 'app/other.json': await digest(path.join(folder, 'app/other.json')) });
  const rebound = await bindTargetMachinePaths(folder, changed, closure.targetMachinePaths);
  await assert.rejects(verifyDelivery(folder, changed, undefined, 'package', undefined, undefined, resources, rebound), /app\/other.json: absolute author path/);
});

test('a declared path key is scoped to its scalar but cannot waive credentials or raw args', async t => {
  const f = await fixture(t);
  for (const key of ['path', 'passwordPath', 'args']) {
    await fs.writeFile(f.metadata, JSON.stringify({ ...f.declaration, settings: [{ ...f.declaration.settings[0], key }] }));
    f.options.config!.plugins.tracker = { [key]: destination };
    const folder = path.join(f.root, `key-${key}`);
    if (key === 'path') {
      const staged = await prepareDelivery(f.options, folder);
      assert.deepEqual(staged.config!.plugins.tracker, { path: destination });
    } else await assert.rejects(prepareDelivery(f.options, folder), /private or machine-local/);
  }
});

test('metadata replacement after resolution is refused instead of widening permission', async t => {
  const f = await fixture(t), folder = path.join(f.root, 'stale');
  const closure = await resolvePackagerInputs(f.options, false, folder);
  await fs.writeFile(f.metadata, JSON.stringify({ ...f.declaration, settings: [] }));
  await assert.rejects(stageResolvedInputs(closure, folder), /declaration changed/);
});

test('target annotation never waives another file, credentials, branding, or target mutation', async t => {
  for (const mode of ['app', 'credentials', 'branding', 'mutation']) {
    const f = await fixture(t);
    if (mode === 'app') await f.put('web-app/other.json', { calibrationPath: destination });
    if (mode === 'credentials') value(f.options, 'C:/Rig/api_key=abcdef01234567');
    if (mode === 'branding') value(f.options, 'C:/Rig/xrb-private/calibration.json');
    const folder = path.join(f.root, 'negative');
    if (mode === 'mutation') {
      await assert.rejects(buildDelivery({ name: 'changed-config', needs: { built: true }, async build(o) {
        await fs.writeFile(path.join(o.built.root, 'config.json'), '{}'); return { file: '', sizeBytes: 0 };
      } }, f.options, folder), /changed the verified|write to verified tree refused/);
    } else await assert.rejects(prepareDelivery(f.options, folder), /absolute author path|credential|build-tool marker/);
  }
});

test('native-source uses a fresh exact-config permission and retains strict checks elsewhere', async t => {
  const f = await fixture(t);
  await f.put('source-owner/package.json', { private: true, packageManager: 'pnpm@9.15.9' });
  await f.put('source-owner/app/package.json', { name: 'sample', type: 'module', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { '@app/runtime': 'file:./runtime' } });
  await f.put('source-owner/app/index.html', '<html>Portable source app</html>');
  await f.put('source-owner/app/runtime/package.json', { name: '@app/runtime', version: '1.0.0', type: 'module', exports: './index.js' });
  await f.put('source-owner/app/runtime/index.js', 'export const value = 42;');
  await f.put('source-owner/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings: {}\nimporters:\n  .: {}\n  app:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  app/runtime: {}\npackages: {}\nsnapshots: {}\n");
  const options = { sourceDir: path.join(f.root, 'source-owner/app'), dependencyRoot: path.join(f.root, 'source-owner'), native: f.options, log() {} };
  const tree = await prepareSourceDelivery(options, path.join(f.root, 'native-export'));
  assert.equal(JSON.parse(await fs.readFile(path.join(tree.root, 'config.json'), 'utf8')).plugins.tracker.calibrationPath, destination);
  assert.ok(tree.files['native/app-host.exe']);
  await f.put('source-owner/app/extra.json', { calibrationPath: destination });
  await assert.rejects(prepareSourceDelivery(options, path.join(f.root, 'bad-native-export')), /extra.json: absolute author path/);
});

test('actual Desktop ZIP retains the admitted config through artifact reconciliation', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t);
  const result = await packager.build(f.options);
  assert.equal(JSON.parse(await readZipEntry(result.file, 'app.json')).plugins.tracker.calibrationPath, destination);
  assert.ok(f.logs.some(line => line.includes('archive reconciled with closure SHA-256')));
  await assert.rejects(packager.build(f.options), /exist|overwrite|EEXIST/);
});

test('target file is never probed or read during Build', async t => {
  const f = await fixture(t);
  for (const method of ['access', 'stat', 'lstat', 'readFile', 'realpath'] as const) {
    const original = fs[method].bind(fs);
    t.mock.method(fs, method, (...args: any[]) => {
      assert.notEqual(String(args[0]).replaceAll('\\', '/'), destination, `${method} must not inspect target file`);
      return (original as any)(...args);
    });
  }
  await prepareDeliveryWithReviews(f.options, path.join(f.root, 'no-target-io'));
});

test('packaged config carries the Run preset view, camera and the desktop display fallback', async t => {
  const f = await fixture(t); value(f.options, '');
  const plain = portableHostConfig(f.options) as Record<string, unknown>;
  assert.equal(plain.view, undefined); assert.equal(plain.displayFallback, undefined);
  const flat = portableHostConfig({ ...f.options, config: { ...f.options.config, view: '2d', cameraProjection: 'orthographic', displayFallback: 'desktop' } as never }) as Record<string, unknown>;
  assert.equal(flat.view, '2d'); assert.equal(flat.cameraProjection, 'orthographic'); assert.equal(flat.displayFallback, undefined, 'desktop display needs no fallback');
  const nonDesktop = { ...f.options.selection!, display: 'tracker' };
  const fallback = portableHostConfig({ ...f.options, selection: nonDesktop, config: { ...f.options.config, ...nonDesktop, displayFallback: 'desktop' } as never }) as Record<string, unknown>;
  assert.equal(fallback.displayFallback, 'desktop');
  const odd = portableHostConfig({ ...f.options, config: { ...f.options.config, view: 'vr', cameraProjection: 'fisheye' } as never }) as Record<string, unknown>;
  assert.equal(odd.view, undefined); assert.equal(odd.cameraProjection, undefined);
});
