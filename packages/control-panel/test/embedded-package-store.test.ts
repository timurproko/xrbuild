import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { embeddedSnapshotRunner, embeddedStateRoot, packageStoreKey, PACKAGE_STORE_COMPLETE } from '../src/embedded-inputs.ts';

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
  await write(path.join(template, 'package.json'), { private: true, packageManager: MANAGER });
  await write(path.join(template, 'pnpm-workspace.yaml'), "packages:\n  - 'projects/*/*'\n");
  await write(path.join(template, 'projects/core/demo/package.json'), { name: 'demo', private: true, dependencies: { 'fixture-dep': 'file:../../../vendor/fixture-dep-1.0.0.tgz' } });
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
  const next = await f.generation(), lines: string[] = [];
  await next.runner.install(f.job(lines));
  assert.equal(await f.installed(next.snapshot), 'module.exports = "original package content";\n', lines.join('\n'));
  assert.ok(lines.some(line => /shared package store is damaged .*does not match its content address.*installing online once/.test(line)), lines.join('\n'));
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
