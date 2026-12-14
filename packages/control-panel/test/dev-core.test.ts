import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { copyDifference, devCoreLinks } from '../src/core-copies.ts';
import { liveCoreConfig } from '../src/dev-core.vite.mjs';
import { EventHub } from '../src/http.ts';
import { Panel } from '../src/panel.ts';

const slash = (file: string) => file.replaceAll('\\', '/');
async function write(dir: string, file: string, value: unknown) {
  const target = path.join(dir, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, JSON.stringify(value));
}

test('dev links follow declared libraries into the runtime, bypass older copies and leave pins and custom scripts alone', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-links' }));
  const dir = path.join(root, 'my app'), lib = path.join(root, 'embedded/projects/core/cards');
  const runtime = path.join(root, 'packages/runtime');
  await write(lib, 'app.json', { name: 'Cards', kind: 'app', entry: 'dist', componentLibrary: { parameters: {} } });
  await write(lib, 'package.json', { name: '@app/cards', exports: { '.': './src/index.ts' }, dependencies: { '@app/runtime': 'workspace:*' } });
  await write(runtime, 'package.json', { exports: { '.': './src/main.ts', './ui': './src/ui.ts', './testing': './test/helper.ts' } });
  const scripts = { dev: 'vite --open', custom: 'node server.js', chain: 'vite && node other.js', config: 'vite --config other.js' };
  const dependencies = { '@app/cards': 'file:./libraries/app-cards', 'private-kit': 'file:./libraries/private-kit' };
  await write(dir, 'package.json', { scripts, dependencies });
  await write(dir, 'runtime/src/main.ts', 'personal edits');
  await write(dir, '.app-core-copies.json', { copies: { runtime: { source: 'other', files: {} } } });
  const before = await fs.readFile(path.join(dir, '.app-core-copies.json'));
  const links = await devCoreLinks(root, dir, 'dev');
  assert.deepEqual(links, [
    { name: '@app/cards', folder: 'libraries/app-cards', source: lib },
    { name: '@app/runtime', folder: 'runtime', source: runtime },
  ]);
  const installed = path.join(dir, 'node_modules/@app/cards');
  await write(installed, 'package.json', { main: 'index.js' });
  await write(installed, 'index.js', 'old');
  const options = liveCoreConfig(dir, links, ['vite.config.js']);
  assert.deepEqual(options.optimizeDeps.exclude, ['@app/cards', '@app/runtime']);
  assert.ok(options.resolve.dedupe.includes('react') && options.resolve.dedupe.includes('three'));
  const plugin = options.plugins[0];
  assert.equal(plugin.apply, 'serve');
  const config = { server: { fs: { allow: [dir] } }, configFileDependencies: [] };
  plugin.configResolved(config);
  assert.deepEqual(config.server.fs.allow, [dir, slash(lib) + '/src', slash(runtime) + '/src']);
  assert.ok(config.configFileDependencies.includes(slash(runtime) + '/package.json'));
  assert.ok(config.configFileDependencies.includes(slash(dir) + '/vite.config.js'));
  const importer = path.join(dir, 'src', 'main.ts');
  const resolve = (id: string) => plugin.resolveId.call({ resolve: (file: string) => file }, id, importer);
  assert.equal(await resolve('@app/cards'), slash(lib) + '/src/index.ts');
  const appEntry = slash(dir) + '/index.html', nested = slash(installed) + '/index.js';
  const from = (listed: string[]) => plugin.resolveId.call({
    resolve: (id: string, from: string) => from === appEntry && !listed.includes(id) ? null : [id, from],
  }, 'icons', slash(lib) + '/src/index.ts');
  assert.deepEqual(await from(['icons']), ['icons', appEntry], 'library externals the app lists resolve from the app root, so Vite pre-bundles them');
  assert.deepEqual(await from([]), ['icons', nested], 'other library externals use the installed copy');
  assert.equal(await resolve('@app/runtime/ui?raw'), slash(runtime) + '/src/ui.ts?raw');
  assert.equal(await resolve('../runtime/src/main.ts'), await resolve('@app/runtime'));
  assert.equal(await resolve('/libraries/app-cards/src/index.ts'), await resolve('@app/cards'));
  assert.equal(await resolve('@app/runtime/testing'), undefined);
  assert.equal(await resolve('../runtime.backup-123/src/main.ts'), undefined);
  assert.equal(await resolve('private-kit'), undefined);
  assert.equal(await fs.readFile(path.join(dir, 'runtime/src/main.ts'), 'utf8'), '"personal edits"');
  assert.deepEqual(await fs.readFile(path.join(dir, '.app-core-copies.json')), before);
  for (const script of ['custom', 'chain', 'config']) assert.deepEqual(await devCoreLinks(root, dir, script), []);
  await write(dir, 'package.json', { scripts, dependencies: { ...dependencies, '@app/runtime': '1.0.0' } });
  assert.deepEqual(await devCoreLinks(root, dir, 'dev'), [links[0]], 'a registry pin is not a managed copy');
});

test('two dev servers resolve independently and Vite sees new source bytes without a snapshot or prebundle', async t => {
  const root = await temporaryDirectory(t, { prefix: 'dev-roots' });
  const servers = [];
  for (const id of ['one', 'two']) {
    const dir = path.join(root, id, 'app'), source = path.join(root, id, 'packages/runtime');
    await write(dir, 'package.json', { scripts: { dev: 'vite' }, dependencies: { '@app/runtime': 'file:./runtime' } });
    await write(source, 'package.json', { exports: { '.': './src/index.ts' } });
    await write(source, 'src/index.ts', id);
    const links = await devCoreLinks(path.join(root, id), dir, 'dev');
    servers.push(liveCoreConfig(dir, links).plugins[0]);
  }
  await write(root, 'one/packages/runtime/src/index.ts', 'changed');
  const contents = await Promise.all(servers.map(async plugin => fs.readFile(await plugin.resolveId('@app/runtime'), 'utf8')));
  assert.deepEqual(contents, ['"changed"', '"two"']);
});

test('status hides only active linked differences and restores them on stop without another scan', async t => {
  const root = await temporaryDirectory(t, { prefix: 'dev-status' });
  const panel = new Panel(root, path.join(root, 'workspace'), new EventHub());
  const status = panel as unknown as {
    appsNeedingRebuild(): Promise<string[]>;
    appStatus: { at: number; apps: { id: string; name: string; reasons: string[] }[] };
  };
  const reasons = [copyDifference('runtime')];
  status.appStatus.at = Date.now();
  status.appStatus.apps = [{ id: 'a', name: 'A', reasons }, { id: 'b', name: 'B', reasons: [...reasons] }];
  const proc = { exitCode: null as number | null };
  Object.assign(panel.runner, { dev: proc, linkedFolders: ['runtime'], s: { projectId: 'a', phase: 'running', devUrl: 'http://localhost/' } });
  assert.deepEqual(await status.appsNeedingRebuild(), ['B']);
  for (const reason of [copyDifference('libraries/other'), 'an earlier install did not finish', 'not built yet']) {
    reasons.push(reason);
    assert.deepEqual(await status.appsNeedingRebuild(), ['A', 'B']);
    reasons.pop();
  }
  proc.exitCode = 0;
  assert.deepEqual(await status.appsNeedingRebuild(), ['A', 'B']);
});
