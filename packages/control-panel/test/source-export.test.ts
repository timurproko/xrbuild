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
import { temporaryDirectory } from '@xr-build/test-runner/temp';

function fixturePnpm(args: string[], cwd: string, overrides: NodeJS.ProcessEnv = {}) {
  // Fixture authors initialize their own lock; exported clients must retain frozen installation.
  const command = args[0] === 'install' && !args.includes('--frozen-lockfile') ? [...args, '--no-frozen-lockfile'] : args;
  const env = Object.fromEntries(Object.entries({ ...process.env, ...overrides }).filter(([key]) => !/^(?:npm_|pnpm_|node_(?:options|path)$|init_cwd$)/i.test(key)));
  const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${command.join(' ')}`], { cwd, env: { ...env, INIT_CWD: cwd }, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

export async function sourceFixture(t: { after(fn: () => Promise<void>): void }) {
  const root = await temporaryDirectory(t, { prefix: 'source-export' });
  const owner = path.join(root, 'owner'), source = path.join(owner, 'app');
  await fs.mkdir(path.join(root, 'core'));
  const put = async (name: string, content: string) => { const file = path.join(owner, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, content); };
  await put('package.json', JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  await put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  // A fixture inside this repository must not inherit its enclosing pnpm workspace in CI.
  await put('app/pnpm-workspace.yaml', 'packages: []\n');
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
  // Without a title the launchers follow app.json's name; this fixture has none.
  assert.equal(tree.name, 'app');
  for (const name of ['app.cmd', 'app.sh', 'start.mjs', 'README.md']) assert.ok(tree.files[name], name);
  assert.ok(!tree.files['start.cmd'] && !tree.files['start.sh']);
  assert.ok(!Object.keys(tree.files).some(name => /node_modules|dist|\.env/.test(name)));
  const lock = parse(await fs.readFile(path.join(tree.root, 'pnpm-lock.yaml'), 'utf8'));
  assert.deepEqual(Object.keys(lock.importers).sort(), ['.', 'vendor/runtime']);
  assert.deepEqual(lock.packages, {});
  assert.equal(lock.importers['.'].dependencies['@app/runtime'].version, 'link:vendor/runtime');
  assert.equal(await fs.readFile(path.join(f.source, 'package.json'), 'utf8'), original);
  await assert.rejects(prepareSourceDelivery(f.options, f.folder), /EEXIST/);
});

test('source producer excludes whole signing storage without reading private generations and refuses declared entries into it', async t => {
  const f = await sourceFixture(t), signing = 'config/plugins/platform-neutral/signing';
  for (const name of ['com.example.app/android.keystore', 'com.example.app/secret.json', '.app.preparing-123/neutral.bin']) await f.put(`app/${signing}/${name}`, 'synthetic-private-sentinel');
  const originalOpen = fs.open.bind(fs), originalRead = fs.readFile.bind(fs);
  t.mock.method(fs, 'open', (...args: any[]) => {
    assert.ok(!String(args[0]).replaceAll('\\', '/').includes('/'+signing), 'private signing data must not be opened'); return (originalOpen as any)(...args);
  });
  t.mock.method(fs, 'readFile', (...args: any[]) => {
    assert.ok(!String(args[0]).replaceAll('\\', '/').includes('/'+signing), 'private signing data must not be read'); return (originalRead as any)(...args);
  });
  const tree = await prepareSourceDelivery(f.options, f.folder);
  assert.ok(!Object.keys(tree.files).some(name => name.includes('/signing/')));
  const declaration = JSON.parse(await originalRead(path.join(f.source, 'package.json'), 'utf8'));
  declaration.imports = { '#private': `./${signing}/.app.preparing-123/neutral.bin` };
  await f.put('app/package.json', JSON.stringify(declaration));
  await assert.rejects(prepareSourceDelivery(f.options, f.folder+'-blocked'), /excluded from source payload/i);
});

test('source target archives verified input and refuses changed trees', { skip: process.platform !== 'win32' }, async t => {
  const f = await sourceFixture(t);
  const tree = await prepareSourceDelivery(f.options, f.folder);
  const out = path.join(f.root, 'out'), work = path.join(f.root, 'work');
  const zip = await archiveSourceDelivery(tree, out, work, () => {});
  assert.ok(zip.sizeBytes > 0);
  // Named after the app, with the generation suffix that keeps every export.
  assert.match(path.basename(zip.file), /^app-[A-Za-z0-9]{6}\.zip$/);
  assert.match(await readZipEntry(zip.file, 'vendor/runtime/package.json'), /@app\/runtime/);
  await fs.writeFile(path.join(tree.root, 'src/main.js'), 'changed');
  await assert.rejects(archiveSourceDelivery(tree, out, work, () => {}), /changed/);
});

test('generated Windows launcher installs frozen dependencies and selects browser/native paths', async t => {
  const f = await sourceFixture(t), tree = await prepareSourceDelivery({ ...f.options, title: 'My App: Demo' }, f.folder);
  assert.equal(tree.name, 'My App- Demo');
  const calls: Array<{ command: string; args: string[] }> = [];
  const run = (command: string, args: string[]) => { calls.push({ command, args }); return { status: 0 }; };
  const browser = await import(pathToFileURL(path.join(tree.root, 'start.mjs')).href);
  browser.runStart([], run, 'win32');
  assert.deepEqual(calls.map(call => call.args.at(-1)), ['corepack pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile', 'corepack pnpm run dev --open']);
  assert.throws(() => browser.runStart(['--native'], run, 'win32'), /no native runtime/);
  assert.throws(() => browser.runStart(['--bad'], run, 'win32'), /Use/);
  assert.throws(() => browser.runStart([], () => ({ status: 1 }), 'win32'), /failed/);
  const cmd = await fs.readFile(path.join(tree.root, 'My App- Demo.cmd'), 'utf8');
  assert.match(cmd, /where node/); assert.match(cmd, /node "%~dp0start.mjs" %\*/); assert.match(cmd, /exit \/b %errorlevel%/);
  assert.match(await fs.readFile(path.join(tree.root, 'My App- Demo.sh'), 'utf8'), /cd -- "\$\(dirname -- "\$0"\)"\nexec node \.\/start.mjs --browser "\$@"/);
  const readme = await fs.readFile(path.join(tree.root, 'README.md'), 'utf8');
  assert.match(readme, /Run `My App- Demo\.cmd` on Windows, or `sh "My App- Demo\.sh"`/); assert.doesNotMatch(readme, /start\.(?:cmd|sh)/);
  assert.throws(() => browser.runStart(['--native'], run, 'linux'), /no native runtime/);
  if (process.platform === 'win32') {
    // A name with spaces runs: the launcher finds its helper through a quoted path.
    const launched = spawnSync('cmd.exe', ['/d', '/s', '/c', `""${path.join(tree.root, 'My App- Demo.cmd')}" --bad"`], { encoding: 'utf8', windowsHide: true, windowsVerbatimArguments: true });
    assert.equal(launched.status, 1, launched.stdout + launched.stderr); assert.match(launched.stderr, /Use --native or --browser/);
  }
  const nativeRoot = path.join(f.root, 'native-script'); await fs.mkdir(nativeRoot);
  await fs.copyFile(path.join(tree.root, 'package.json'), path.join(nativeRoot, 'package.json'));
  await writeSourceStart(nativeRoot, true, true, 'My App');
  const native = await import(pathToFileURL(path.join(nativeRoot, 'start.mjs')).href);
  calls.length = 0; native.runStart([], run, 'win32');
  assert.match(calls[1].args.at(-1)!, /run build$/);
  assert.equal(calls[2].command, path.join(nativeRoot, 'native', 'app-host.exe'));
  assert.deepEqual(calls[2].args, [`--app-dir=${path.join(nativeRoot, 'dist')}`, `--config=${path.join(nativeRoot, 'config.json')}`]);
  assert.throws(() => native.runStart([], run, 'linux'), /requires Windows\. Use sh "My App\.sh" for browser mode/);
  calls.length = 0; native.runStart(['--browser'], run, 'linux');
  assert.deepEqual(calls.at(-1), { command: 'corepack', args: ['pnpm', 'run', 'dev', '--open'] });
});

test('installed file packages export as independent workspace links and install frozen', { skip: process.platform !== 'win32' }, async t => {
  const f = await sourceFixture(t);
  await f.put('app/package.json', JSON.stringify({ name: 'sample', private: true, packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  await fs.writeFile(path.join(f.root, 'package.json'), JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  await fs.writeFile(path.join(f.root, 'pnpm-workspace.yaml'), 'packages: ["unrelated/*"]\n');
  const pnpm = (args: string[], cwd: string) => fixturePnpm(args, cwd, { CI: 'true', npm_config_workspace_dir: f.root });
  pnpm(['install', '--ignore-scripts'], f.source);
  pnpm(['run', 'build'], f.source);
  assert.ok((await fs.stat(path.join(f.source, 'runtime/package.json'))).nlink > 1);
  await assert.rejects(buildInventory(path.join(f.source, 'runtime'), true), /link/, 'ordinary inventory still refuses every hardlink');
  const tree = await prepareSourceDelivery(f.options, f.folder);
  pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--offline'], tree.root);
  pnpm(['run', 'build'], tree.root);
  await assert.rejects(fs.access(path.join(f.root, 'node_modules')), 'the ambient workspace was never installed');
});

test('canonical new app source installs frozen and builds outside its author workspace', { skip: !process.env.XRB_TEST_SOURCE_INSTALL || process.platform !== 'win32', timeout: 120000 }, async t => {
  const f = await sourceFixture(t), repo = path.resolve(import.meta.dirname, '../../..');
  await fs.cp(path.join(repo, 'templates/app'), f.source, { recursive: true });
  const { stageTemplateAssets } = await import('../src/template-assets.ts');
  await stageTemplateAssets(repo, f.root, f.source);
  await fs.rm(path.join(f.source, 'runtime'), { recursive: true });
  await fs.mkdir(path.join(f.source, 'runtime'));
  await fs.cp(path.join(repo, 'packages/runtime/src'), path.join(f.source, 'runtime/src'), { recursive: true });
  for (const name of ['package.json', 'README.md']) await fs.copyFile(path.join(repo, 'packages/runtime', name), path.join(f.source, 'runtime', name));
  const pkg = JSON.parse((await fs.readFile(path.join(f.source, 'package.json'), 'utf8')).replace('__PACKAGE__', 'sample'));
  // Use the repository's reviewed Vite/Rollup combination rather than an unlocked registry-latest
  // transitive (a newly published metadata version can precede availability of its tarball).
  const pinned = parse(await fs.readFile(path.join(repo, 'embedded/pnpm-lock.yaml'), 'utf8'));
  const vite = Object.entries(pinned.snapshots).find(([name]) => name === `vite@${pkg.devDependencies.vite}` || name.startsWith(`vite@${pkg.devDependencies.vite}(`));
  assert.ok(vite, 'canonical fixture uses the committed Vite dependency graph');
  const rollup = (vite[1] as { dependencies: { rollup: string } }).dependencies.rollup;
  assert.match(rollup, /^\d+\.\d+\.\d+$/);
  pkg.devDependencies.rollup = rollup;
  await fs.writeFile(path.join(f.source, 'package.json'), JSON.stringify(pkg, null, 2));
  const pnpm = fixturePnpm;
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

test('direct and mixed wildcard compiled dependency entries install and build after export', { skip: process.platform !== 'win32', timeout: 60000 }, async t => {
  for (const wildcard of [false, true]) {
    const f = await sourceFixture(t);
    await f.put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime', helper: 'file:../helper' } }));
    await f.put('app/src/main.js', `import { value } from '${wildcard ? 'helper/dist' : 'helper'}'; if (value !== 42) throw Error('bad helper');`);
    await f.put('helper/package.json', JSON.stringify({ name: 'helper', version: '1.0.0', type: 'module', exports: wildcard ? { './*': './*/index.js' } : './dist/index.js' }));
    await f.put('helper/src/index.js', 'export const value = 1;');
    await f.put('helper/dist/index.js', 'export const value = 42;');
    for (const args of [['install', '--ignore-scripts'], ['run', 'build']]) fixturePnpm(args, f.source);
    const tree = await prepareSourceDelivery(f.options, f.folder);
    assert.ok(Object.keys(tree.files).some(name => name.endsWith('/dist/index.js')));
    const unpacked = path.join(f.root, 'relocated'); await fs.cp(tree.root, unpacked, { recursive: true });
    for (const args of [['install', '--frozen-lockfile', '--ignore-scripts', '--offline'], ['run', 'build']]) fixturePnpm(args, unpacked);
  }
});

test('hidden concrete and wildcard entries survive ZIP extraction, frozen install and build', { skip: process.platform !== 'win32', timeout: 120000 }, async t => {
  for (const wildcard of [false, true]) {
    const f = await sourceFixture(t);
    await f.put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime', helper: 'file:../helper' } }));
    await f.put('app/.app/ready.js', 'export const ready = true;');
    await f.put('app/src/main.js', `import { value, asset } from 'helper'; import { ready } from '../.app/ready.js'; ${wildcard ? "import { value as other } from 'helper/value'; if (other !== 42) throw Error('bad wildcard');" : ''} if (value !== 42 || asset !== 'retained' || !ready) throw Error('bad hidden helper');`);
    await f.put('helper/package.json', JSON.stringify({ name: 'helper', version: '1.0.0', type: 'module',
      main: './.hidden/index.js', module: './.hidden/index.js', types: './.hidden/index.d.ts', bin: { helper: './.hidden/cli.cjs' },
      exports: wildcard ? { '.': { import: './.hidden/index.js' }, './*': './.hidden/*.js' } : './.hidden/index.js',
      imports: { '#value': './.hidden/value.js' }, typesVersions: { '*': { '*': ['./.hidden/*.d.ts'] } },
    }));
    await f.put('helper/.hidden/index.js', "import { readFileSync } from 'node:fs'; export { value } from '#value'; export const asset = JSON.parse(readFileSync(new URL('./asset.json', import.meta.url), 'utf8')).text;");
    await f.put('helper/.hidden/value.js', 'export const value = 42;');
    await f.put('helper/.hidden/asset.json', '{"text":"retained"}');
    await f.put('helper/.hidden/index.d.ts', 'export declare const value: number; export declare const asset: string;');
    await f.put('helper/.hidden/cli.cjs', '#!/usr/bin/env node\nconsole.log(42);');
    await f.put('helper/.hidden/.env', 'NOT_FOR_EXPORT=xrb-secret');
    const pnpm = fixturePnpm;
    pnpm(['install', '--ignore-scripts'], f.source); pnpm(['run', 'build'], f.source);
    // Windows Hidden attributes, not just dot names, must not create a second ZIP-only omission.
    const hidden = spawnSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/attrib.exe'), ['+H', path.join(f.owner, 'helper/.hidden/index.js')], { encoding: 'utf8', windowsHide: true });
    assert.equal(hidden.status, 0, hidden.stderr);
    const tree = await prepareSourceDelivery(f.options, f.folder);
    assert.ok(tree.files['.app/ready.js']);
    assert.ok(!Object.keys(tree.files).some(name => name.split('/').includes('.env')));
    const entries = Object.keys(tree.files).filter(name => name.includes('/.hidden/'));
    for (const name of ['index.js', 'value.js', 'asset.json', 'index.d.ts', 'cli.cjs']) assert.ok(entries.some(entry => entry.endsWith(`/.hidden/${name}`)), name);
    const zip = await archiveSourceDelivery(tree, path.join(f.root, 'out'), path.join(f.root, 'work'), () => {});
    assert.match(await readZipEntry(zip.file, entries.find(name => name.endsWith('/index.js'))!), /#value/);
    const unpacked = path.join(f.root, 'unpacked app'); await fs.mkdir(unpacked);
    const extract = spawnSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/tar.exe'), ['-xf', zip.file, '-C', unpacked], { encoding: 'utf8', windowsHide: true });
    assert.equal(extract.status, 0, extract.stderr);
    pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--offline'], unpacked); pnpm(['run', 'build'], unpacked); pnpm(['exec', 'helper'], unpacked);
  }
});

test('a dependency entry inside a selected nested dot-folder package is preserved', { skip: process.platform !== 'win32', timeout: 60000 }, async t => {
  const f = await sourceFixture(t);
  await f.put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime', helper: 'file:../helper' } }));
  await f.put('app/src/main.js', "import { value } from 'helper'; if (value !== 42) throw Error('bad nested entry');");
  await f.put('helper/package.json', JSON.stringify({ name: 'helper', version: '1.0.0', type: 'module', exports: './.hidden/child/index.js', dependencies: { child: 'file:./.hidden/child' } }));
  await f.put('helper/.hidden/child/package.json', JSON.stringify({ name: 'child', version: '1.0.0', type: 'module', exports: './index.js', dependencies: { value: 'file:../../../value' } }));
  await f.put('helper/.hidden/child/index.js', "export { value } from 'value';");
  await f.put('value/package.json', JSON.stringify({ name: 'value', version: '1.0.0', type: 'module', exports: './index.js' }));
  await f.put('value/index.js', 'export const value = 42;');
  const pnpm = fixturePnpm;
  pnpm(['install', '--ignore-scripts'], f.source); pnpm(['run', 'build'], f.source);
  const tree = await prepareSourceDelivery(f.options, f.folder);
  assert.ok(Object.keys(tree.files).some(name => name.endsWith('/.hidden/child/index.js')));
  const unpacked = path.join(f.root, 'relocated'); await fs.cp(tree.root, unpacked, { recursive: true });
  pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--offline'], unpacked); pnpm(['run', 'build'], unpacked);
});

test('entries into excluded Git, cache, installation and secret paths fail with package/field diagnostics', async t => {
  for (const [field, target] of [['exports', './.env/index.js'], ['main', './.git/index.js'], ['module', './.cache/index.js'], ['bin', './secrets/index.js'], ['types', './credentials/index.d.ts'], ['imports', './node_modules/helper/index.js']]) {
    const f = await sourceFixture(t);
    const value = field === 'bin' ? { helper: target } : field === 'imports' ? { '#helper': target } : target;
    await f.put('app/runtime/package.json', JSON.stringify({ name: '@app/runtime', version: '1.0.0', type: 'module', [field]: value }));
    await f.put(`app/runtime/${target.slice(2)}`, 'do not export');
    await assert.rejects(prepareSourceDelivery(f.options, f.folder), /@app\/runtime: (?:exports|main|module|bin|types|imports).*?(?:excluded from source payload|unsupported target)/);
    await assert.rejects(fs.access(f.folder));
  }
  const f = await sourceFixture(t);
  await f.put('app/runtime/package.json', JSON.stringify({ name: '@app/runtime', version: '1.0.0', exports: { './*': './.hidden/*.js' } }));
  await f.put('app/runtime/.hidden/ok.js', 'export {};'); await f.put('app/runtime/.hidden/.env.js', 'secret');
  await assert.rejects(prepareSourceDelivery(f.options, f.folder), /@app\/runtime: exports.*\.hidden\/\.env.js, excluded from source payload/);
});

test('entry completeness is rechecked when an omitted wildcard target appears during staging', { skip: process.platform !== 'win32', timeout: 60000 }, async t => {
  const f = await sourceFixture(t);
  await f.put('app/package.json', JSON.stringify({ name: 'sample', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime', helper: 'file:../helper' } }));
  await f.put('helper/package.json', JSON.stringify({ name: 'helper', version: '1.0.0', type: 'module', exports: { './*': './*/index.js' } }));
  await f.put('helper/src/index.js', 'export const value = 42;');
  await f.put('helper/.cache/.keep', '');
  fixturePnpm(['install', '--ignore-scripts'], f.source);
  const out = path.join(f.root, 'out');
  await assert.rejects(exportSource({ ...f.options, log: line => {
    if (line === 'pipeline: stage source') writeFileSync(path.join(f.owner, 'helper/.cache/index.js'), 'export const value = 1;');
  } }, f.folder, out, path.join(f.root, 'work')), /helper: exports.*\.cache\/index.js, excluded from source payload/);
  await assert.rejects(fs.access(out));
});

// A reported Export ZIP failure: an agent rewrote its proof under the app's .artifacts scratch while the export copied it.
test('agent scratch under .artifacts is not exported, so a write there during staging does not fail the export', async t => {
  const f = await sourceFixture(t), proof = path.join(f.source, '.artifacts/yorvi-ch1/proof.tsx');
  await f.put('app/.artifacts/yorvi-ch1/proof.tsx', 'export const Proof = () => null;');
  const tree = await prepareSourceDelivery({ ...f.options, log: line => {
    if (line === 'pipeline: stage source') writeFileSync(proof, 'export const Proof = () => "rewritten";');
  } }, f.folder);
  assert.ok(tree.files['src/main.js']);
  assert.deepEqual(Object.keys(tree.files).filter(name => name.includes('.artifacts')), []);
  await assert.rejects(fs.access(path.join(tree.root, '.artifacts')));
});

test('source producer includes only selected native payloads and refuses binary branding', async t => {
  const f = await sourceFixture(t), runtimeDir = path.join(f.root, 'runtime'), plugin = path.join(f.root, 'provider');
  await fs.mkdir(runtimeDir); await fs.mkdir(plugin);
  await fs.writeFile(path.join(runtimeDir, 'app-host.exe'), peFixture());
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
  await fs.writeFile(path.join(runtimeDir, 'app-host.exe'), Buffer.from('binary containing xrb-marker', 'utf16le'));
  await assert.rejects(prepareSourceDelivery({ ...f.options, native }, path.join(f.root, 'rejected')), /app-host\.exe: build-tool marker/);
  await fs.writeFile(path.join(runtimeDir, 'app-host.exe'), peFixture());
  await fs.writeFile(path.join(plugin, 'xrb_tracker.dll'), peFixture([], [], 'xrb_tracker.dll'));
  await fs.writeFile(path.join(plugin, 'xrb-runtime.json'), JSON.stringify({ version: 1, files: ['xrb_tracker.dll'] }));
  await assert.rejects(prepareSourceDelivery({ ...f.options, native }, path.join(f.root, 'rejected-plugin')), /plugins\/tracker\/xrb_tracker\.dll: build-tool marker/);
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
