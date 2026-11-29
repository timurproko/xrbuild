import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { writeSourceStart } from '../src/source-start.ts';
import { parse } from 'yaml';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { exportSource, archiveSourceDelivery } from '../src/source-export.ts';
import { readZipEntry } from '../src/packages.ts';
import { peFixture } from './pe.fixture.ts';
import { buildInventory } from '../src/embedded-inputs.ts';

export async function sourceFixture(t: { after(fn: () => Promise<void>): void }) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'source-export-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const owner = path.join(root, 'owner'), source = path.join(owner, 'app');
  await fs.mkdir(path.join(root, 'core'));
  const put = async (name: string, content: string) => { const file = path.join(owner, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); };
  await put('package.json', JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  await put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  await put('app/index.html', '<html><script type="module" src="/src/main.js"></script></html>');
  await put('app/src/main.js', 'export const value = 42;');
  await put('app/runtime/package.json', JSON.stringify({ name: '@app/runtime', version: '1.0.0', type: 'module', exports: './src/index.js' }));
  await put('app/runtime/src/index.js', 'export const createApp = () => {};');
  await put('pnpm-lock.yaml', `lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  app:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  app/runtime: {}\n  unrelated:\n    dependencies:\n      build-tool:\n        specifier: 1.0.0\n        version: 1.0.0\npackages:\n  build-tool@1.0.0: {}\nsnapshots:\n  build-tool@1.0.0: {}\n`);
  return { root, owner, source, put, options: { sourceDir: source, dependencyRoot: owner, core: path.join(root, 'core'), log: (_line: string) => {} }, folder: path.join(root, 'stage') };
}

test('source producer vendors only the frozen app closure and does not change sources', async t => {
  const f = await sourceFixture(t);
  await f.put('app/.env', 'TOKEN=not-for-export');
  await f.put('app/dist/generated.js', 'old generated output');
  await f.put('app/node_modules/extra.js', 'not source');
  const original = await fs.readFile(path.join(f.source, 'package.json'), 'utf8');
  const tree = await prepareSourceDelivery(f.options, f.folder);
  assert.ok(Object.isFrozen(tree)); assert.ok(Object.isFrozen(tree.files));
  assert.ok(tree.files['src/main.js']); assert.ok(tree.files['vendor/runtime/src/index.js']);
  for (const name of ['start.cmd', 'start.sh', 'start.mjs', 'README.md']) assert.ok(tree.files[name]);
  assert.ok(!Object.keys(tree.files).some(name => /node_modules|dist|\.env/.test(name)));
  const lock = parse(await fs.readFile(path.join(tree.root, 'pnpm-lock.yaml'), 'utf8'));
  assert.deepEqual(Object.keys(lock.importers).sort(), ['.', 'vendor/runtime']);
  assert.deepEqual(lock.packages, {});
  assert.equal(lock.importers['.'].dependencies['@app/runtime'].version, 'link:vendor/runtime');
  assert.equal(await fs.readFile(path.join(f.source, 'package.json'), 'utf8'), original);
  await assert.rejects(prepareSourceDelivery(f.options, f.folder), /EEXIST/);
});

test('source target archives verified input and refuses changed trees', { skip: process.platform !== 'win32' }, async t => {
  const f = await sourceFixture(t);
  const tree = await prepareSourceDelivery(f.options, f.folder);
  const out = path.join(f.root, 'out'), work = path.join(f.root, 'work');
  const zip = await archiveSourceDelivery(tree, out, work, () => {});
  assert.ok(zip.sizeBytes > 0);
  assert.match(await readZipEntry(zip.file, 'vendor/runtime/package.json'), /@app\/runtime/);
  await fs.writeFile(path.join(tree.root, 'src/main.js'), 'changed');
  await assert.rejects(archiveSourceDelivery(tree, out, work, () => {}), /changed/);
});

test('generated Windows launcher installs frozen dependencies and selects browser/native paths', async t => {
  const f = await sourceFixture(t), tree = await prepareSourceDelivery(f.options, f.folder);
  const calls: Array<{ command: string; args: string[] }> = [];
  const run = (command: string, args: string[]) => { calls.push({ command, args }); return { status: 0 }; };
  const browser = await import(pathToFileURL(path.join(tree.root, 'start.mjs')).href);
  browser.runStart([], run, 'win32');
  assert.deepEqual(calls.map(call => call.args.at(-1)), ['corepack pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile', 'corepack pnpm run dev --open']);
  assert.throws(() => browser.runStart(['--native'], run, 'win32'), /no native runtime/);
  assert.throws(() => browser.runStart(['--bad'], run, 'win32'), /Use/);
  assert.throws(() => browser.runStart([], () => ({ status: 1 }), 'win32'), /failed/);
  const cmd = await fs.readFile(path.join(tree.root, 'start.cmd'), 'utf8');
  assert.match(cmd, /where node/); assert.match(cmd, /node "%~dp0start.mjs" %\*/); assert.match(cmd, /exit \/b %errorlevel%/);
  assert.match(await fs.readFile(path.join(tree.root, 'start.sh'), 'utf8'), /node \.\/start.mjs --browser/);
  const nativeRoot = path.join(f.root, 'native-script'); await fs.mkdir(nativeRoot);
  await fs.copyFile(path.join(tree.root, 'package.json'), path.join(nativeRoot, 'package.json'));
  await writeSourceStart(nativeRoot, true, true);
  const native = await import(pathToFileURL(path.join(nativeRoot, 'start.mjs')).href);
  calls.length = 0; native.runStart([], run, 'win32');
  assert.match(calls[1].args.at(-1)!, /run build$/);
  assert.equal(calls[2].command, path.join(nativeRoot, 'native', 'app-host.exe'));
  assert.deepEqual(calls[2].args, [`--app-dir=${path.join(nativeRoot, 'dist')}`, `--config=${path.join(nativeRoot, 'config.json')}`]);
  assert.throws(() => native.runStart([], run, 'linux'), /requires Windows/);
  calls.length = 0; native.runStart(['--browser'], run, 'linux');
  assert.deepEqual(calls.at(-1), { command: 'corepack', args: ['pnpm', 'run', 'dev', '--open'] });
});

test('installed file packages export as independent workspace links and install frozen', { skip: process.platform !== 'win32' }, async t => {
  const f = await sourceFixture(t);
  await f.put('app/package.json', JSON.stringify({ name: 'sample', private: true, packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  const pnpm = (args: string[], cwd: string) => {
    const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${args.join(' ')}`], { cwd, encoding: 'utf8', windowsHide: true });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  };
  pnpm(['install', '--ignore-scripts'], f.source);
  pnpm(['run', 'build'], f.source);
  assert.ok((await fs.stat(path.join(f.source, 'runtime/package.json'))).nlink > 1);
  await assert.rejects(buildInventory(path.join(f.source, 'runtime'), true), /link/, 'ordinary inventory still refuses every hardlink');
  const tree = await prepareSourceDelivery(f.options, f.folder);
  pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--offline'], tree.root);
  pnpm(['run', 'build'], tree.root);
});

test('canonical new app source installs frozen and builds outside its author workspace', { skip: !process.env.XRB_TEST_SOURCE_INSTALL || process.platform !== 'win32', timeout: 120000 }, async t => {
  const f = await sourceFixture(t), repo = path.resolve(import.meta.dirname, '../../..');
  await fs.cp(path.join(repo, 'templates/app'), f.source, { recursive: true });
  await fs.rm(path.join(f.source, 'runtime'), { recursive: true });
  await fs.mkdir(path.join(f.source, 'runtime'));
  await fs.cp(path.join(repo, 'packages/runtime/src'), path.join(f.source, 'runtime/src'), { recursive: true });
  for (const name of ['package.json', 'README.md']) await fs.copyFile(path.join(repo, 'packages/runtime', name), path.join(f.source, 'runtime', name));
  await fs.writeFile(path.join(f.source, 'package.json'), (await fs.readFile(path.join(f.source, 'package.json'), 'utf8')).replace('__PACKAGE__', 'sample'));
  const pnpm = (args: string[], cwd: string) => {
    const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${args.join(' ')}`], { cwd, encoding: 'utf8', timeout: 60000, windowsHide: true });
    assert.equal(result.status, 0, result.stdout + result.stderr);
  };
  pnpm(['install', '--ignore-scripts'], f.source);
  pnpm(['run', 'build'], f.source);
  assert.ok((await fs.stat(path.join(f.source, 'runtime/package.json'))).nlink > 1, 'normal pnpm file installation exercises managed hardlinks');
  const tree = await prepareSourceDelivery(f.options, f.folder);
  assert.equal((await fs.stat(path.join(tree.root, 'vendor/runtime/package.json'))).nlink, 1, 'export copies are independent');
  const unpacked = path.join(f.root, 'unpacked app'); await fs.cp(tree.root, unpacked, { recursive: true });
  pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'], unpacked);
  pnpm(['run', 'build'], unpacked);
  assert.ok((await fs.stat(path.join(unpacked, 'dist/index.html'))).size > 0);
  // An extra alias outside the install is not a pnpm-managed link and must still fail closed.
  await fs.link(path.join(f.source, 'runtime/package.json'), path.join(f.root, 'unaccounted-package.json'));
  await assert.rejects(prepareSourceDelivery(f.options, path.join(f.root, 'unsafe')), /hard link is not fully accounted for/);
});

test('direct and mixed wildcard compiled entries are rejected before staging or ZIP output', { skip: process.platform !== 'win32', timeout: 60000 }, async t => {
  for (const wildcard of [false, true]) {
    const f = await sourceFixture(t);
    await f.put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime', helper: 'file:../helper' } }));
    await f.put('app/src/main.js', `import { value } from '${wildcard ? 'helper/dist' : 'helper'}'; if (value !== 42) throw Error('bad helper');`);
    await f.put('helper/package.json', JSON.stringify({ name: 'helper', version: '1.0.0', type: 'module', exports: wildcard ? { './*': './*/index.js' } : './dist/index.js' }));
    await f.put('helper/src/index.js', 'export const value = 1;');
    await f.put('helper/dist/index.js', 'export const value = 42;');
    for (const args of [['install', '--ignore-scripts'], ['run', 'build']]) {
      const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${args.join(' ')}`], { cwd: f.source, encoding: 'utf8', timeout: 30000, windowsHide: true });
      assert.equal(result.status, 0, result.stdout + result.stderr);
    }
    const out = path.join(f.root, 'out');
    await assert.rejects(exportSource(f.options, f.folder, out, path.join(f.root, 'work')), /helper: exports.*dist\/index.js, excluded from source payload/);
    await assert.rejects(fs.access(out)); await assert.rejects(fs.access(f.folder));
  }
});

test('entry completeness is rechecked when an omitted wildcard target appears during staging', { skip: process.platform !== 'win32', timeout: 60000 }, async t => {
  const f = await sourceFixture(t);
  await f.put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime', helper: 'file:../helper' } }));
  await f.put('helper/package.json', JSON.stringify({ name: 'helper', version: '1.0.0', type: 'module', exports: { './*': './*/index.js' } }));
  await f.put('helper/src/index.js', 'export const value = 42;');
  await f.put('helper/dist/.keep', '');
  const install = spawnSync('cmd.exe', ['/d', '/s', '/c', 'corepack pnpm install --ignore-scripts'], { cwd: f.source, encoding: 'utf8', timeout: 30000, windowsHide: true });
  assert.equal(install.status, 0, install.stdout + install.stderr);
  const out = path.join(f.root, 'out');
  await assert.rejects(exportSource({ ...f.options, log: line => {
    if (line === 'pipeline: stage source') writeFileSync(path.join(f.owner, 'helper/dist/index.js'), 'export const value = 1;');
  } }, f.folder, out, path.join(f.root, 'work')), /helper: exports.*dist\/index.js, excluded from source payload/);
  await assert.rejects(fs.access(out));
});

test('source producer includes only selected native payloads and refuses binary branding', async t => {
  const f = await sourceFixture(t), runtimeDir = path.join(f.root, 'runtime'), plugin = path.join(f.root, 'provider');
  await fs.mkdir(runtimeDir); await fs.mkdir(plugin);
  await fs.writeFile(path.join(runtimeDir, 'xrb-host.exe'), peFixture());
  await fs.writeFile(path.join(runtimeDir, 'host.pdb'), 'not a payload');
  await fs.writeFile(path.join(plugin, 'app_tracker.dll'), peFixture(['KERNEL32.dll']));
  await fs.writeFile(path.join(plugin, 'xrb-runtime.json'), JSON.stringify({ version: 1, files: ['app_tracker.dll'] }));
  const selection = { input: 'tracker', display: 'desktop', platform: '' };
  const native = { app: f.source, runtimeDir, pluginDirs: { tracker: plugin }, plugins: ['tracker'], selection, config: { ...selection, plugins: {} }, projectName: 'Sample', identity: {}, out: path.join(f.root, 'out'), workDir: path.join(f.root, 'work'), log: () => {} };
  // The normal pipeline takes built web output, not app source.
  native.app = path.join(f.root, 'built'); await fs.mkdir(native.app); await fs.writeFile(path.join(native.app, 'index.html'), '<html></html>');
  const tree = await prepareSourceDelivery({ ...f.options, native }, f.folder);
  assert.ok(tree.files['native/app-host.exe']); assert.ok(tree.files['native/plugins/tracker/app_tracker.dll']);
  assert.ok(!Object.keys(tree.files).some(name => /pdb|runtime.json|^app\//.test(name)));
  await fs.writeFile(path.join(runtimeDir, 'xrb-host.exe'), Buffer.from('binary containing xrb-marker', 'utf16le'));
  await assert.rejects(prepareSourceDelivery({ ...f.options, native }, path.join(f.root, 'rejected')), /native\/app-host.exe: build-tool marker/);
  await fs.writeFile(path.join(runtimeDir, 'xrb-host.exe'), peFixture());
  await fs.writeFile(path.join(plugin, 'xrb_tracker.dll'), peFixture([], [], 'xrb_tracker.dll'));
  await fs.writeFile(path.join(plugin, 'xrb-runtime.json'), JSON.stringify({ version: 1, files: ['xrb_tracker.dll'] }));
  await assert.rejects(prepareSourceDelivery({ ...f.options, native }, path.join(f.root, 'rejected-plugin')), /native\/plugins\/tracker\/app_tracker.dll: build-tool marker/);
});

test('source declaration rejects injected files, linked inputs and overlapping output', async t => {
  const f = await sourceFixture(t);
  await assert.rejects(prepareSourceDelivery({ ...f.options, log: line => {
    if (line === 'pipeline: verify source') writeFileSync(path.join(f.folder, 'surprise.json'), '{}');
  } }, f.folder), /surprise.json: undeclared file/);
  await assert.rejects(exportSource(f.options, path.join(f.root, 'overlap'), f.source, path.join(f.root, 'work')), /overlap|source/i);
  const linked = await sourceFixture(t);
  await fs.link(path.join(linked.source, 'src/main.js'), path.join(linked.source, 'src/linked.js'));
  await assert.rejects(prepareSourceDelivery(linked.options, linked.folder), /link/i);
  const configured = await sourceFixture(t); await configured.put('.npmrc', 'registry=https://example.invalid/');
  await assert.rejects(prepareSourceDelivery(configured.options, configured.folder), /custom package-manager configuration/);
});

test('source gates reject branding, author paths, links and stale locks before writing a zip', async t => {
  for (const [name, content] of [['src/bad.js', 'const brand = "xrb-marker";'], ['src/bad.ts', 'const location = "C:\\Users\\author\\app";']]) {
    const f = await sourceFixture(t); await f.put(`app/${name}`, content);
    await assert.rejects(exportSource(f.options, f.folder, path.join(f.root, 'out'), path.join(f.root, 'work')), /build-tool marker|author path/);
    await assert.rejects(fs.access(path.join(f.root, 'out')));
  }
  const f = await sourceFixture(t);
  await f.put('app/package.json', JSON.stringify({ dependencies: { '@app/runtime': 'file:./changed' } }));
  await assert.rejects(prepareSourceDelivery(f.options, f.folder), /stale/);
});
