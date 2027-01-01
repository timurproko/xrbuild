import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import syncFs from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createLogger, createServer } from 'vite';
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
  const config = { server: { fs: { allow: [dir] }, watch: null }, configFileDependencies: [] };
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

test('managed Vite watcher skips app scratch only and logs an emitted file-lock error', () => {
  const root = path.resolve('.artifacts', 'dev-watch-fixture');
  const app = path.join(root, 'app');
  const plugin = liveCoreConfig(app, []).plugins[0];
  const config = {
    server: { fs: { allow: [] }, watch: { ignored: ['**/local-ignore/**'] as (string | ((file: string) => boolean))[] } },
    configFileDependencies: [],
  };
  plugin.configResolved(config);
  const [userIgnore, ignoreScratch] = config.server.watch.ignored;
  assert.equal(userIgnore, '**/local-ignore/**');
  assert.ok(typeof ignoreScratch === 'function', 'scratch matcher is added to the watcher');
  const watcher = new EventEmitter(), warnings: string[] = [];
  plugin.configureServer({ watcher, config: Object.assign(config, { logger: { warn: (line: string) => warnings.push(line) } }) });
  for (const relative of ['.artifacts', '.artifacts/profile/Default/Network/Cookies', 'nested/.artifacts/file',
    '.cache/data', 'node_modules/.cache/data']) {
    assert.equal(ignoreScratch(path.join(app, relative)), true, relative);
  }
  for (const file of [app, path.join(app, 'src', 'main.ts'), path.join(app, 'src', '.artifacts-notes'),
    path.join(root, 'linked', 'src', 'main.ts'), path.join(root, 'other-app', '.artifacts', 'file')]) {
    assert.equal(ignoreScratch(file), false, file);
  }
  const disabled = { ...config, server: { ...config.server, watch: null } };
  plugin.configResolved(disabled);
  assert.equal(disabled.server.watch, null, 'the app can explicitly turn watching off');

  watcher.emit('error', Object.assign(new Error('EBUSY: src/locked.txt'), { code: 'EBUSY' }));
  assert.deepEqual(warnings, ['[panel] dev watcher: EBUSY: src/locked.txt']);
});

test('managed Vite watcher logs an initial watch error that Vite emits before configureServer', () => {
  const root = path.resolve('.artifacts', 'dev-watch-fixture');
  const app = path.join(root, 'app');
  const plugin = liveCoreConfig(app, []).plugins[0];
  const config = { server: { fs: { allow: [] }, watch: { ignored: [] as (string | ((file: string) => boolean))[] } }, configFileDependencies: [] };
  plugin.configResolved(config);
  // Vite 6 constructs its Chokidar watcher, with the ignore rules, before configureServer sees it.
  const watcher = Object.assign(new EventEmitter(), { options: { ignored: config.server.watch.ignored } });
  const warnings: string[] = [];
  Object.assign(config, { logger: { warn: (line: string) => warnings.push(line) } });
  watcher.emit('error', Object.assign(new Error('EBUSY: src/locked.txt'), { code: 'EBUSY' }));
  plugin.configureServer({ watcher, config });
  assert.deepEqual(warnings, ['[panel] dev watcher: EBUSY: src/locked.txt']);
});

test('Vite logs its initial watch EBUSY whichever order it emits it, without swallowing unrelated errors', { timeout: 20_000 }, async t => {
  const normalEmit = EventEmitter.prototype.emit;
  const dir = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-watch' }));
  const locked = path.join(dir, 'nested', 'locked.txt');
  await write(dir, 'nested/locked.txt', 'locked fixture');
  await write(dir, 'package.json', { name: 'watch-fixture' });
  await fs.writeFile(path.join(dir, 'index.html'), '<p>dev server ready</p>');
  const warning = Promise.withResolvers<string>();
  const logger = createLogger('silent');
  logger.warn = message => { if (message.includes('EBUSY')) warning.resolve(message); };
  const fsWatch = syncFs.watch;
  let injected = false;
  t.mock.method(syncFs, 'watch', (file, ...args) => {
    if (!injected && typeof file === 'string' && path.resolve(file) === locked) {
      injected = true;
      throw Object.assign(new Error(`EBUSY: ${file}`), { code: 'EBUSY', path: file });
    }
    return Reflect.apply(fsWatch, syncFs, [file, ...args]);
  });
  const config = liveCoreConfig(dir, []);
  const server = await createServer({
    ...config, root: dir, configFile: false, customLogger: logger,
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { host: '127.0.0.1', port: 0, watch: { usePolling: false } },
    plugins: [...config.plugins, { name: 'unrelated-errors', applyToEnvironment() {
      assert.throws(() => new EventEmitter().emit('error', new Error('unrelated')), /unrelated/);
      return true;
    } }],
  });
  onTeardown(t, () => server.close());
  assert.equal(EventEmitter.prototype.emit, normalEmit);
  await server.listen();
  // Vite 8 starts its initial scan after configureServer, so the warning can come after createServer resolves. The
  // Vite 6 order, with the error before configureServer, is covered by the unit test above this one.
  const message = await Promise.race([warning.promise, new Promise<never>((_, reject) => {
    AbortSignal.timeout(6000).addEventListener('abort', () => reject(new Error('expected EBUSY from the initial watch')), { once: true });
  })]);
  assert.match(message, /dev watcher: EBUSY: .*locked\.txt/);
  const address = server.httpServer?.address();
  assert.ok(address && typeof address === 'object');
  const response = await fetch(`http://127.0.0.1:${address.port}/`, { signal: AbortSignal.timeout(6000) });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /dev server ready/);
});

test('Vite watcher ready includes the real initial file inventory', { timeout: 20_000 }, async t => {
  const normalEmit = EventEmitter.prototype.emit;
  const dir = await fs.realpath(await temporaryDirectory(t, { prefix: 'dev-ready' }));
  const src = path.join(dir, 'src');
  await fs.mkdir(src);
  const files = Array.from({ length: 120 }, (_, i) => `source-${i}.js`).sort();
  await Promise.all(files.map(file => fs.writeFile(path.join(src, file), '')));
  await write(dir, '.artifacts/profile/Cookies', 'ignored');
  const config = liveCoreConfig(dir, []);
  let inventory: Promise<string[] | undefined> | undefined;
  await createServer({
    // Isolate the source scan from Vite's extra .env and public watch targets.
    ...config, root: dir, configFile: false, envDir: false, publicDir: false, logLevel: 'silent',
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [...config.plugins, { name: 'watch-ready', configureServer(server) {
      onTeardown(t, () => server.close());
      inventory = once(server.watcher, 'ready', { signal: AbortSignal.timeout(6000) }).then(() => {
        const watched = Object.entries(server.watcher.getWatched());
        const samePath = (a: string, b: string) => path.relative(a, b) === '';
        assert.ok(!watched.some(([file]) => samePath(file, path.join(dir, '.artifacts'))));
        const source = watched.find(([file]) => samePath(file, src));
        assert.ok(source, `expected ${src} in ${watched.map(([file]) => file).join(', ')}`);
        return source[1];
      });
    } }],
  });
  assert.deepEqual(await inventory, files);
  assert.equal(EventEmitter.prototype.emit, normalEmit);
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

test('Headset SDK bundling falls back to the original graph when the package needs a Vite-only transform', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'dev-sdk-fallback' });
  const root = path.join(dir,'source'), app = path.join(dir,'app');
  await write(app, 'package.json', { scripts: { dev: 'vite' } });
  await write(root, 'package.json', { exports: './src/index.ts' });
  await fs.mkdir(path.join(root,'src'));
  await fs.writeFile(path.join(root,'src/index.ts'), 'import "./theme.css"; export const result=1;');
  await fs.writeFile(path.join(root,'src/theme.css'), 'body { color: red }');
  await fs.mkdir(path.join(app,'node_modules'));
  const vite = await fs.realpath(new URL('../node_modules/vite',import.meta.url));
  await fs.symlink(vite,path.join(app,'node_modules/vite'),'junction');
  const config = liveCoreConfig(app,[{name:'@app/runtime',folder:'runtime',source:root}],[],true);
  const [live, bundle] = config.plugins;
  assert.equal(bundle.name,'xrb-headset-dev-sdk');
  bundle.configureServer({ config:{server:{watch:{}}}, moduleGraph:{invalidateAll(){}}, ws:{send(){}} });
  onTeardown(t, () => bundle.closeBundle());
  assert.equal(await live.resolveId('@app/runtime'), slash(path.join(root,'src/index.ts')));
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
