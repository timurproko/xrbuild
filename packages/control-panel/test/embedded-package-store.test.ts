import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { embeddedSnapshotRunner, embeddedStateRoot, embeddedTestEnvironment, inheritedTestRun, packageStoreKey, PACKAGE_STORE_COMPLETE } from '../src/embedded-inputs.ts';

const MANAGER = 'pnpm@9.15.9';
const corepack = (args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env) => process.platform === 'win32'
  ? execFileSync('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${args.join(' ')}`], { cwd, env, encoding: 'utf8', windowsHide: true })
  : execFileSync('corepack', ['pnpm', ...args], { cwd, env, encoding: 'utf8' });

/**
 * An embedded workspace with one real dependency, a local tarball, so pnpm stores it in the package store without any
 * network. Each `generation` copies it into a new working generation, as prepareEmbeddedSnapshot does.
 */
async function fixture(t: TestContext) {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'package-store-')), core = path.join(root, 'core'), workspace = path.join(root, 'user'), template = path.join(root, 'template');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write(path.join(core, 'embedded/package.json'), { private: true, packageManager: MANAGER });
  const dependency = path.join(root, 'dependency');
  await write(path.join(dependency, 'package.json'), { name: 'fixture-dep', version: '1.0.0', main: 'index.js' });
  await write(path.join(dependency, 'index.js'), 'module.exports = "original package content";\n');
  // The root depends on the package too, as a shared tool would: a narrowed install keeps the root's dependencies.
  await write(path.join(template, 'package.json'), { private: true, packageManager: MANAGER, devDependencies: { 'fixture-dep': 'file:vendor/fixture-dep-1.0.0.tgz' } });
  await write(path.join(template, 'pnpm-workspace.yaml'), "packages:\n  - 'projects/*/*'\n");
  await write(path.join(template, 'projects/core/demo/package.json'), { name: 'demo', private: true, dependencies: { 'fixture-dep': 'file:../../../vendor/fixture-dep-1.0.0.tgz' } });
  // A second package without the dependency, for narrowed installs (`install(ctx, ['plug'])`).
  await write(path.join(template, 'projects/core/plug/package.json'), { name: 'plug', private: true });
  await fs.mkdir(path.join(template, 'vendor'));
  corepack(['pack', '--pack-destination', path.join(template, 'vendor')], dependency);
  const isolated = { ...process.env, npm_config_store_dir: path.join(root, 'lock-store'), COREPACK_ENABLE_STRICT: '1' };
  corepack(['install', '--lockfile-only', '--ignore-scripts'], template, isolated);
  const state = embeddedStateRoot(core, workspace), key = packageStoreKey(await fs.readFile(path.join(template, 'pnpm-lock.yaml')), MANAGER);
  let count = 0;
  const generation = async () => {
    const work = path.join(state, `w-fixt0${count++}`), snapshot = path.join(work, 'workspace');
    await fs.mkdir(work, { recursive: true }); await fs.cp(template, snapshot, { recursive: true });
    await fs.writeFile(path.join(work, 'user.npmrc'), ''); await fs.writeFile(path.join(work, 'global.npmrc'), '');
    return { work, snapshot, runner: embeddedSnapshotRunner(core, workspace, work, snapshot) };
  };
  const job = (lines: string[], commands: string[][] = []): JobContext => ({ line: text => { lines.push(text); }, async run(cmd, args, options) {
    commands.push(args);
    const code = await runProcess(cmd, args, text => lines.push(text), options);
    if (code !== 0) throw new Error(`exit code ${code}`);
  } });
  const installed = (snapshot: string) => fs.readFile(path.join(snapshot, 'projects/core/demo/node_modules/fixture-dep/index.js'), 'utf8');
  return { core, workspace, state, key, store: path.join(state, `store-${key}`), generation, job, installed };
}

async function storedFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await storedFiles(file)); else if (entry.isFile()) found.push(file);
  }
  return found;
}

test('generations of one lock file share a package store and install offline once it is complete', { timeout: 240_000 }, async t => {
  const f = await fixture(t);
  const first = await f.generation(), lines: string[] = [], commands: string[][] = [];
  assert.equal(first.runner.env.npm_config_store_dir, f.store, 'the store is the lock file\'s, outside the generation');
  await first.runner.install(f.job(lines, commands));
  assert.ok(!commands.at(-1)!.join(' ').includes('--offline'), 'an empty store installs online');
  for (const flag of ['--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--config.package-import-method=copy']) assert.ok(commands.at(-1)!.join(' ').includes(flag), flag);
  assert.equal(await f.installed(first.snapshot), 'module.exports = "original package content";\n');
  assert.equal(JSON.parse(await fs.readFile(path.join(f.store, PACKAGE_STORE_COMPLETE), 'utf8')).key, f.key);
  await assert.rejects(fs.access(path.join(first.work, 'store')), 'no store inside the generation');

  const second = await f.generation(), again: string[] = [], offline: string[][] = [];
  await second.runner.install(f.job(again, offline));
  assert.ok(offline.at(-1)!.join(' ').includes('--offline'), 'a complete store installs offline');
  assert.ok(!again.some(line => /offline install failed/.test(line)));
  assert.equal(await f.installed(second.snapshot), 'module.exports = "original package content";\n');
  // The installed generation holds plain single-link files (the runner's own inspection also refuses any other).
  const stat = await fs.lstat(path.join(second.snapshot, 'projects/core/demo/node_modules/fixture-dep/index.js'));
  assert.ok(stat.isFile() && stat.nlink === 1);
});

test('a damaged stored file is repaired or refused, never installed', { timeout: 240_000 }, async t => {
  const f = await fixture(t);
  await (await f.generation()).runner.install(f.job([]));
  const damaged: string[] = [];
  for (const file of await storedFiles(f.store)) if ((await fs.readFile(file, 'utf8').catch(() => '')).includes('original package content')) {
    await fs.chmod(file, 0o666); await fs.writeFile(file, 'module.exports = "damaged";\n'); damaged.push(file);
  }
  assert.ok(damaged.length > 0, 'the stored copy of the package file was found');
  // A narrowed install asked of a damaged store installs everything, online.
  const next = await f.generation(), lines: string[] = [], commands: string[][] = [];
  await next.runner.install(f.job(lines, commands), ['plug']);
  assert.equal(await f.installed(next.snapshot), 'module.exports = "original package content";\n', lines.join('\n'));
  assert.ok(lines.some(line => /shared package store is damaged .*does not match its content address.*installing online once/.test(line)), lines.join('\n'));
  assert.equal(commands.length, 1); assert.ok(!commands[0].join(' ').includes('--filter') && !commands[0].join(' ').includes('--offline'), commands[0].join(' '));
});

test('a narrowed install from a complete store installs only the named packages and their dependencies', { timeout: 240_000 }, async t => {
  const f = await fixture(t);
  const first = await f.generation(), commands: string[][] = [];
  await first.runner.install(f.job([], commands), ['plug']);
  assert.ok(!commands.at(-1)!.join(' ').includes('--filter'), 'an incomplete store installs everything');
  assert.equal(await f.installed(first.snapshot), 'module.exports = "original package content";\n');

  const narrowed = await f.generation(), lines: string[] = [];
  await narrowed.runner.install(f.job(lines, commands), ['plug']);
  const command = commands.at(-1)!.join(' ');
  for (const flag of ['--offline', '--filter=plug...', '--include-workspace-root', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--config.package-import-method=copy']) assert.ok(command.includes(flag), `${flag} in ${command}`);
  assert.ok(lines.includes('Installing only plug and their dependencies.'), lines.join('\n'));
  await assert.rejects(f.installed(narrowed.snapshot), 'the package that was not named gets no dependencies');
  assert.equal(await fs.readFile(path.join(narrowed.snapshot, 'node_modules/fixture-dep/index.js'), 'utf8'), 'module.exports = "original package content";\n', 'the workspace root keeps its dependencies');

  const named = await f.generation();
  await named.runner.install(f.job([], commands), ['demo']);
  assert.ok(commands.at(-1)!.join(' ').includes('--filter=demo...'));
  assert.equal(await f.installed(named.snapshot), 'module.exports = "original package content";\n');
  await assert.rejects(named.runner.install(f.job([]), ['bad name;']), /Invalid embedded package name/);
});

test('a narrowed install refuses a lock file that does not match a package it does not install', { timeout: 240_000 }, async t => {
  const f = await fixture(t);
  await (await f.generation()).runner.install(f.job([]));
  const changed = await f.generation(), lines: string[] = [], commands: string[][] = [];
  const manifest = path.join(changed.snapshot, 'projects/core/demo/package.json'), pkg = JSON.parse(await fs.readFile(manifest, 'utf8'));
  await fs.writeFile(manifest, JSON.stringify({ ...pkg, dependencies: { ...pkg.dependencies, 'left-pad': '1.3.0' } }));
  await assert.rejects(changed.runner.install(f.job(lines, commands), ['plug']));
  assert.ok(lines.some(line => /ERR_PNPM_OUTDATED_LOCKFILE/.test(line)), lines.join('\n'));
  assert.ok(lines.some(line => /narrowed offline install failed/.test(line)), lines.join('\n'));
  assert.equal(commands.length, 2, 'the narrowed attempt and the one full online attempt');
  assert.ok(commands[0].join(' ').includes('--filter=plug...')); assert.ok(!commands[1].join(' ').includes('--filter') && !commands[1].join(' ').includes('--offline'));
});

test('a failed narrowed install renews the store and installs everything online once', { timeout: 240_000 }, async t => {
  const f = await fixture(t);
  await (await f.generation()).runner.install(f.job([]));
  const generation = await f.generation(), lines: string[] = [], commands: string[] = [];
  const real = f.job(lines);
  const ctx: JobContext = { line: real.line, async run(cmd, args, options) {
    commands.push(args.join(' '));
    if (args.join(' ').includes('--filter=')) throw new Error('narrowed install crashed');
    await real.run(cmd, args, options);
  } };
  await generation.runner.install(ctx, ['plug']);
  assert.equal(commands.length, 2); assert.ok(commands[0].includes('--filter=plug...') && commands[0].includes('--offline'));
  assert.ok(!commands[1].includes('--filter') && !commands[1].includes('--offline'), commands[1]);
  assert.ok(lines.some(line => /narrowed offline install failed \(narrowed install crashed\); removing package store store-[a-f0-9]{20} and installing online once/.test(line)), lines.join('\n'));
  assert.equal(await f.installed(generation.snapshot), 'module.exports = "original package content";\n');
  assert.equal(JSON.parse(await fs.readFile(path.join(f.store, PACKAGE_STORE_COMPLETE), 'utf8')).status, 'complete');
});

test('a failed offline install removes that store and installs online once; a second failure fails', async t => {
  const f = await fixture(t);
  const generation = await f.generation();
  await fs.mkdir(f.store, { recursive: true });
  await fs.writeFile(path.join(f.store, PACKAGE_STORE_COMPLETE), JSON.stringify({ version: 1, key: f.key, status: 'complete' }));
  await fs.writeFile(path.join(f.store, 'stale-package'), 'from an earlier install');
  const commands: string[][] = [], lines: string[] = [];
  let failOnline = false;
  const ctx: JobContext = { line: text => { lines.push(text); }, async run(_cmd, args) {
    const command = args.join(' '); commands.push(args);
    if (command.includes('--offline')) throw new Error('ERR_PNPM_NO_OFFLINE_TARBALL missing package');
    if (failOnline) throw new Error('network unavailable');
  } };
  await generation.runner.install(ctx);
  assert.equal(commands.length, 2); assert.ok(commands[0].join(' ').includes('--offline')); assert.ok(!commands[1].join(' ').includes('--offline'));
  assert.ok(lines.some(line => /offline install failed.*removing package store store-[a-f0-9]{20} and installing online once/.test(line)));
  await assert.rejects(fs.access(path.join(f.store, 'stale-package')), 'the store was started again');
  assert.equal(JSON.parse(await fs.readFile(path.join(f.store, PACKAGE_STORE_COMPLETE), 'utf8')).status, 'complete');

  commands.length = 0; failOnline = true;
  await assert.rejects((await f.generation()).runner.install(ctx), /network unavailable/);
  assert.equal(commands.length, 2, 'one offline attempt and one online attempt, no more');
});

test('a changed lock file uses another store, and a generation with its own store keeps it', async t => {
  const f = await fixture(t);
  const generation = await f.generation();
  await fs.appendFile(path.join(generation.snapshot, 'pnpm-lock.yaml'), '\n');
  const changed = embeddedSnapshotRunner(f.core, f.workspace, generation.work, generation.snapshot);
  assert.notEqual(changed.env.npm_config_store_dir, f.store);
  assert.match(path.basename(changed.env.npm_config_store_dir), /^store-[a-f0-9]{20}$/);
  await fs.mkdir(path.join(generation.work, 'store'));
  assert.equal(embeddedSnapshotRunner(f.core, f.workspace, generation.work, generation.snapshot).env.npm_config_store_dir, path.join(generation.work, 'store'));
});

test('an install waits for another install of the same store, so a renewal never removes a store in use', async t => {
  const f = await fixture(t);
  const [first, second] = [await f.generation(), await f.generation()];
  await fs.mkdir(f.store, { recursive: true });
  await fs.writeFile(path.join(f.store, PACKAGE_STORE_COMPLETE), JSON.stringify({ version: 1, key: f.key, status: 'complete' }));
  const order: string[] = [], lines: string[] = [];
  let releaseFirst!: () => void; const held = new Promise<void>(resolve => { releaseFirst = resolve; });
  let firstStarted!: () => void; const started = new Promise<void>(resolve => { firstStarted = resolve; });
  // The first install's offline attempt fails while the second waits: its renewal removes the store with nobody using it.
  const ctx = (name: string, block?: Promise<void>): JobContext => ({ line: text => { lines.push(`${name}: ${text}`); }, async run(_cmd, args) {
    order.push(`${name} ${args.join(' ').includes('--offline') ? 'offline' : 'online'} start`);
    if (block) { firstStarted(); await block; }
    if (name === 'first' && args.join(' ').includes('--offline')) { order.push('first offline failed'); throw new Error('ERR_PNPM_NO_OFFLINE_TARBALL'); }
    await fs.mkdir(f.store, { recursive: true }); order.push(`${name} end`);
  } });
  const one = first.runner.install(ctx('first', held));
  await started;
  const two = second.runner.install(ctx('second'));
  await new Promise(resolve => setTimeout(resolve, 600));
  assert.deepEqual(order, ['first offline start'], 'the second install has not started while the first holds the store');
  assert.ok(lines.includes(`second: Waiting for package store store-${f.key}, in use by another install…`), lines.join('\n'));
  await fs.access(`${f.store}.lock`);
  releaseFirst(); await one; await two;
  assert.deepEqual(order, ['first offline start', 'first offline failed', 'first online start', 'first end', 'second offline start', 'second end']);
  await assert.rejects(fs.access(`${f.store}.lock`), 'the lock is released');
});

test('pnpm\'s in-progress files are not store damage; a lock left by a stopped process is replaced', async t => {
  const f = await fixture(t);
  const prefix = path.join(f.store, 'v3/files/ab'); await fs.mkdir(prefix, { recursive: true });
  const { packageStoreDamage, lockPackageStore } = await import('../src/embedded-inputs.ts');
  await fs.writeFile(path.join(prefix, `${'c'.repeat(126)}123451`), 'partial');
  await fs.writeFile(path.join(prefix, `${'c'.repeat(126)}x123451`), 'partial');
  await fs.writeFile(path.join(prefix, '_tmp_12345_abcdef'), 'partial');
  assert.equal(await packageStoreDamage(f.store), null);
  await fs.writeFile(path.join(prefix, 'c'.repeat(126)), 'wrong content');
  assert.match(String(await packageStoreDamage(f.store)), /does not match its content address/);
  await fs.writeFile(`${f.store}.lock`, JSON.stringify({ pid: 2 ** 30, started: 'earlier' }));
  const lines: string[] = [], release = await lockPackageStore(f.store, { line: text => { lines.push(text); } });
  assert.ok(lines.some(line => /Removed a leftover lock/.test(line)));
  await assert.rejects(lockPackageStore(f.store, { line() {} }, { wait: false }), /in use by an install/);
  await release();
});

test('embedded tests honor scratch without moving services', async t => {
  const f = await fixture(t);
  const generation = await f.generation();
  const run = path.join(path.dirname(f.core), 'r-abc123'); await fs.mkdir(run);
  const marker = (token: string) => fs.writeFile(path.join(run, '.xrb-run.json'), JSON.stringify({ purpose: 'xr-build-test-run', version: 1, token }));
  await marker('token-1');
  const managed = { ...process.env, XRB_TEST_ROOT: run, XRB_TEST_RUN: 'token-1' };
  assert.deepEqual(inheritedTestRun(managed), { root: path.resolve(run), token: 'token-1' });
  const forwarded = embeddedTestEnvironment(f.workspace, generation.work, managed);
  for (const key of ['XRB_TEST_ROOT', 'APP_TEST_ROOT', 'TEMP', 'TMP', 'TMPDIR'] as const) assert.equal(forwarded[key], path.resolve(run), key);
  assert.equal(forwarded.XRB_TEST_RUN, 'token-1');
  // A forged or stale token, a missing marker or a relative root keeps the generation's durable test root.
  for (const env of [{ ...managed, XRB_TEST_RUN: 'other' }, { ...managed, XRB_TEST_ROOT: 'relative' }, { ...managed, XRB_TEST_RUN: '' }]) {
    const durable = embeddedTestEnvironment(f.workspace, generation.work, env);
    assert.equal(path.basename(path.dirname(durable.XRB_TEST_ROOT)), 'tests');
    assert.ok(durable.XRB_TEST_ROOT.startsWith(path.join(f.workspace, 'build')));
    assert.equal(durable.TEMP, undefined);
  }
  await marker('token-2');
  assert.equal(inheritedTestRun(managed), null, 'the marker must carry the inherited token');
  // The package store and the installed snapshot stay where non-test runs keep them.
  assert.equal(generation.runner.env.npm_config_store_dir, f.store);
  assert.ok(!generation.runner.env.npm_config_store_dir.startsWith(run));
});

test('a fixture-scoped package store and virtual-store cap stay inside the test workspace', { timeout: 240_000 }, async t => {
  const f = await fixture(t);
  const first = await f.generation(), fixtureStore = path.join(f.workspace, 's');
  const layout = { packageStoreRoot: fixtureStore, virtualStoreDirMaxLength: 60 };
  const runner = embeddedSnapshotRunner(f.core, f.workspace, first.work, first.snapshot, layout);
  assert.equal(runner.env.npm_config_store_dir, fixtureStore, 'the fixture store replaces store-<key> for this fixture only');
  assert.equal(runner.env.npm_config_virtual_store_dir_max_length, '60', 'forwarded past the inherited npm_ filter');
  const commands: string[][] = [];
  await runner.install(f.job([], commands));
  assert.equal(await f.installed(first.snapshot), 'module.exports = "original package content";\n');
  assert.equal(JSON.parse(await fs.readFile(path.join(fixtureStore, PACKAGE_STORE_COMPLETE), 'utf8')).key, f.key, 'the key marker is kept');
  await assert.rejects(fs.access(f.store), 'the shared store-<key> default is not created');
  for (const name of await fs.readdir(path.join(first.snapshot, 'node_modules/.pnpm'))) assert.ok(name.length <= 60, name);
  // A second generation reuses the complete fixture store offline, as the shared store would.
  const second = await f.generation(), offline: string[][] = [];
  await embeddedSnapshotRunner(f.core, f.workspace, second.work, second.snapshot, layout).install(f.job([], offline));
  assert.ok(offline.at(-1)!.join(' ').includes('--offline'));
  // Production callers pass no layout: their environment does not change.
  assert.equal(first.runner.env.npm_config_store_dir, f.store);
  assert.equal(first.runner.env.npm_config_virtual_store_dir_max_length, undefined);
  for (const bad of [{ packageStoreRoot: path.join(path.dirname(f.workspace), 'outside') }, { packageStoreRoot: f.workspace }, { packageStoreRoot: 'relative' }, { virtualStoreDirMaxLength: 7 }]) {
    assert.throws(() => embeddedSnapshotRunner(f.core, f.workspace, first.work, first.snapshot, bad), /fixture package store|virtualStoreDirMaxLength/);
  }
});
