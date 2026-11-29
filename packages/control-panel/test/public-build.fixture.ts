// Explicit CI lane: real public apps and format targets, fixture-only native payloads. No devices/servers.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { parse } from 'yaml';
import { REPO } from '../src/env.ts';
import { copyAppRuntime } from '../src/app-runtime.ts';
import { embeddedInputs, prepareEmbeddedSnapshot, buildStateDirectory } from '../src/embedded-inputs.ts';
import { embeddedWorkspacePlan } from '../src/embedded-workspace.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import { exportSource } from '../src/source-export.ts';
import { DeliveryGateError } from '../src/delivery-gates.ts';
import { runProcess } from '../src/jobs.ts';
import { readZipEntry } from '../src/packages.ts';
import { packager } from '../../desktop-package/src/packager.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { peFixture } from './pe.fixture.ts';

const scratch = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/build-gate');
const reports = path.resolve(process.env.XRB_BUILD_GATE_REPORTS ?? path.join(scratch, 'reports'));

async function report(name: string, action: (log: (line: string) => void) => Promise<void>) {
  const started = performance.now(), lines: string[] = [];
  const log = (line: string) => { lines.push(line); console.log(`[${name}] ${line}`); };
  let failure: unknown;
  try { await action(log); } catch (error) { failure = error; throw error; }
  finally {
    await fs.mkdir(reports, { recursive: true });
    await fs.writeFile(path.join(reports, `${name}.json`), JSON.stringify({ name, status: failure ? 'failed' : 'passed', seconds: (performance.now() - started) / 1000,
      ...(failure ? { error: String(failure), findings: failure instanceof DeliveryGateError ? failure.findings : [] } : {}), lines }, null, 2));
  }
}

function pnpm(args: string[], cwd: string, log: (line: string) => void) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:npm_|pnpm_|node_(?:options|path)$|init_cwd$)/i.test(key)));
  const result = spawnSync('cmd.exe', ['/d', '/s', '/c', `corepack pnpm ${args.join(' ')}`], { cwd, env: { ...env, INIT_CWD: cwd }, encoding: 'utf8', timeout: 120000, windowsHide: true });
  log(`pnpm ${args.join(' ')}\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  assert.equal(result.status, 0, String(result.error ?? 'pnpm failed'));
}

async function fixtureNative(root: string, app: string, log: (line: string) => void): Promise<PackagerBuildOptions> {
  const runtimeDir = path.join(root, 'runtime'), plugin = path.join(root, 'tracker');
  await fs.mkdir(runtimeDir, { recursive: true }); await fs.mkdir(path.join(plugin, 'data'), { recursive: true });
  // Non-executable bytes deliberately isolate delivery gates from the nightly real-host acceptance lane.
  await fs.writeFile(path.join(runtimeDir, 'xrb-host.exe'), peFixture(['kernel32.dll']));
  await fs.writeFile(path.join(plugin, 'tracker.dll'), peFixture(['helper.dll', 'kernel32.dll']));
  await fs.writeFile(path.join(plugin, 'helper.dll'), peFixture(['kernel32.dll']));
  await fs.writeFile(path.join(plugin, 'data/model.bin'), 'fixture model');
  await fs.writeFile(path.join(plugin, 'unused.txt'), 'not selected');
  await fs.writeFile(path.join(plugin, 'xrb-runtime.json'), JSON.stringify({ version: 2, files: [{ from: 'bin', include: ['tracker.dll', 'helper.dll', 'data/model.bin'], redistributable: true }] }));
  const selection = { display: 'desktop', input: 'tracker', inputs: ['tracker'], platform: '' };
  return { app, runtimeDir, plugins: ['tracker'], pluginDirs: { tracker: plugin }, selection, config: { ...selection, plugins: {} },
    projectName: 'Public app', identity: { id: 'public-app', title: 'Public app', version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log };
}

async function extract(zip: string, folder: string) {
  await fs.mkdir(folder);
  const result = spawnSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/tar.exe'), ['-xf', zip, '-C', folder], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

// Not enrolled by *.test.ts: this lane performs its own installs and is called explicitly by CI.
test('public template and embedded apps pass desktop and source targets', { timeout: 480000 }, async t => {
  assert.equal(process.platform, 'win32', 'public build targets require the Windows archive implementation');
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'public-targets-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const template = path.join(root, 'template');
  await report('prepare-template', async log => {
    await fs.cp(path.join(REPO, 'templates/app'), template, { recursive: true });
    await copyAppRuntime(REPO, root, path.join(template, 'runtime'));
    const file = path.join(template, 'package.json');
    const pkg = JSON.parse((await fs.readFile(file, 'utf8')).replace('__PACKAGE__', 'public-template'));
    // The template has no lock until creation. Pin the same reviewed Rollup as the committed public Vite graph.
    const pinned = parse(await fs.readFile(path.join(REPO, 'embedded/pnpm-lock.yaml'), 'utf8'));
    const vite = Object.entries(pinned.snapshots).find(([key]) => key === `vite@${pkg.devDependencies.vite}` || key.startsWith(`vite@${pkg.devDependencies.vite}(`));
    assert.ok(vite, 'template Vite version must exist in the reviewed public graph');
    pkg.devDependencies.rollup = (vite[1] as { dependencies: { rollup: string } }).dependencies.rollup;
    await fs.writeFile(file, JSON.stringify(pkg, null, 2));
    await fs.writeFile(path.join(template, 'pnpm-workspace.yaml'), 'packages: []\n');
    pnpm(['install', '--lockfile-only', '--no-frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'], template, log);
    pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--config.package-import-method=copy'], template, log);
    pnpm(['run', 'build'], template, log);
  });
  let embedded!: string, owner!: string;
  await report('prepare-embedded', async log => {
    const workspace = path.join(root, 'embedded-cache'); await fs.mkdir(workspace);
    const plan = await embeddedWorkspacePlan(REPO), inputs = await embeddedInputs(REPO, plan.excluded);
    const state = await buildStateDirectory(REPO, workspace, path.join(workspace, 'build'), true);
    const snapshot = await prepareEmbeddedSnapshot(REPO, workspace, state, inputs, plan.excluded);
    const ctx = { line: log, async run(command: string, args: string[], options?: import('node:child_process').SpawnOptions) {
      assert.equal(await runProcess(command, args, log, options), 0, `command failed: ${command}`);
    } };
    await snapshot.install(ctx);
    await snapshot.run(ctx, 'projects/archive/hello-cube', 'build');
    await snapshot.run(ctx, 'projects/archive/hello-cube', 'test');
    await snapshot.markWorking('complete');
    owner = snapshot.snapshot; embedded = path.join(owner, 'projects/archive/hello-cube');
  });
  for (const [name, source, dependencyRoot] of [['template', template, template], ['embedded', embedded, owner]]) {
    for (const target of ['desktop', 'source']) await t.test(`${name} ${target}`, async () => report(`${name}-${target}`, async output => {
      const messages: string[] = [], log = (line: string) => { messages.push(line); output(line); };
      const targetRoot = path.join(root, `${name}-${target}`);
      const native = await fixtureNative(targetRoot, path.join(source, 'dist'), log);
      const stage = path.join(targetRoot, 'verified');
      const result = target === 'desktop'
        ? await buildDelivery(packager, native, stage)
        : await exportSource({ sourceDir: source, dependencyRoot, native, log }, stage, native.out, native.workDir);
      assert.ok(result.sizeBytes > 0, 'target must produce a ZIP');
      const relocated = path.join(targetRoot, 'relocated'); await extract(result.file, relocated);
      const prefix = target === 'desktop' ? '' : 'native/';
      for (const file of ['tracker.dll', 'helper.dll', 'data/model.bin']) {
        assert.deepEqual(await fs.readFile(path.join(relocated, prefix, 'plugins/tracker', file)), await fs.readFile(path.join(native.pluginDirs!.tracker, file)));
      }
      await assert.rejects(fs.access(path.join(relocated, prefix, 'plugins/tracker/unused.txt')));
      const expected = target === 'desktop'
        ? ['pipeline: resolve', 'pipeline: stage', 'pipeline: verify', 'pipeline: target desktop-package']
        : ['pipeline: resolve source', 'pipeline: stage source', 'pipeline: verify source', 'pipeline: target source'];
      let previous = -1;
      // assert order without depending on the source producer's nested native pipeline messages.
      for (const message of expected) { const index = messages.indexOf(message); assert.ok(index > previous, `${message} must run in order`); previous = index; }
      if (target === 'source') {
        assert.match(await readZipEntry(result.file, 'vendor/runtime/package.json'), /@app\/runtime/);
        pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--config.package-import-method=copy'], relocated, log);
        pnpm(['run', 'build'], relocated, log);
        assert.ok((await fs.stat(path.join(relocated, 'dist/index.html'))).size > 0);
      } else {
        assert.ok((await fs.stat(path.join(relocated, 'app/index.html'))).size > 0);
        const scripts = (await fs.readdir(native.app, { recursive: true })).filter(file => file.endsWith('.js'));
        assert.ok(scripts.length > 0, 'real Vite output required');
        for (const file of scripts) assert.deepEqual(await fs.readFile(path.join(relocated, 'app', file)), await fs.readFile(path.join(native.app, file)), `authored script preserved: ${file}`);
      }
    }));
  }
});
