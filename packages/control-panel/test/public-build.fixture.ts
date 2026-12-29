// Explicit CI lane: real public apps and format targets, fixture-only native payloads. No devices/servers.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fork, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { parse } from 'yaml';
import { refreshCoreCopies } from '../src/core-copies.ts';
import { readProject, UNSORTED } from '../src/projects.ts';
import { copyBundledProject } from '../src/embedded-projects.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { REPO } from '../src/env.ts';
import { copyAppRuntime } from '../src/app-runtime.ts';
import { stageTemplateAssets } from '../src/template-assets.ts';
import { embeddedInputs, prepareEmbeddedSnapshot, buildStateDirectory } from '../src/embedded-inputs.ts';
import { embeddedWorkspacePlan } from '../src/embedded-workspace.ts';
import { buildDelivery, prepareDelivery } from '../src/build-pipeline.ts';
import { exportSource } from '../src/source-export.ts';
import { DeliveryGateError, verifyDelivery } from '../src/delivery-gates.ts';
import { appContent } from '../src/package-content.ts';
import { scanDeliveryFile } from '../src/delivery-scan.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { runProcess } from '../src/jobs.ts';
import { readZipEntry } from '../src/packages.ts';
import { packager } from '@xr-build/desktop-package/testing';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { peFixture } from './pe.fixture.ts';

const scratch = path.resolve(process.env.XRB_TEST_ROOT ?? '.artifacts/build-gate');
// Reports are retained outside the (removed) test run by default, in the same place CI uploads them from.
const reports = path.resolve(process.env.XRB_BUILD_GATE_REPORTS ?? path.join(REPO, '.artifacts', 'public-build-reports'));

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
  await fs.writeFile(path.join(runtimeDir, 'app-host.exe'), peFixture(['kernel32.dll']));
  await fs.writeFile(path.join(plugin, 'tracker.dll'), peFixture(['helper.dll', 'kernel32.dll']));
  await fs.writeFile(path.join(plugin, 'helper.dll'), peFixture(['kernel32.dll']));
  await fs.writeFile(path.join(plugin, 'data/model.bin'), 'fixture model');
  await fs.writeFile(path.join(plugin, 'unused.txt'), 'not selected');
  await fs.writeFile(path.join(plugin, 'xrb-runtime.json'), JSON.stringify({ version: 2, files: [{ from: 'bin', include: ['tracker.dll', 'helper.dll', 'data/model.bin'], redistributable: true }] }));
  const selection = { display: 'desktop', input: 'tracker', inputs: ['tracker'], platform: '' };
  return { app, runtimeDir, plugins: ['tracker'], pluginDirs: { tracker: plugin }, pluginPayloads: { tracker: { sourceRoot: plugin, dependencyRoot: root } }, selection, config: { ...selection, plugins: {} },
    projectName: 'Public app', identity: { id: 'public-app', title: 'Public app', version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log };
}

async function extract(zip: string, folder: string) {
  await fs.mkdir(folder);
  const result = spawnSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/tar.exe'), ['-xf', zip, '-C', folder], { encoding: 'utf8', windowsHide: true, timeout: 30000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

/** Files of an extracted archive whose name or content names the build tool, read as the target wrote them. */
async function buildToolNames(folder: string) {
  const found: string[] = [];
  for (const name of await fs.readdir(folder, { recursive: true })) {
    const file = path.join(folder, name);
    if ((await fs.stat(file)).isFile() && (await scanDeliveryFile(file, name.split(path.sep).join('/'))).marker) found.push(name);
  }
  return found;
}

/** Check actual production bytes before packaging, using the same profile Station uses during verify. */
async function verifyRuntimeBundle(dist: string, log: (line: string) => void) {
  const { root, files } = await appContent(dist);
  await verifyDelivery(root, Object.fromEntries(files.map(({ relative, hash }) => [relative, hash])), log, 'package');
  const scripts = files.filter(({ relative }) => relative.endsWith('.js'));
  const chunks = await Promise.all(scripts.map(({ relative }) => fs.readFile(path.join(root, relative), 'utf8')));
  assert.ok(chunks.some(js => js.includes('run-ended-detail') && js.includes('appHeadsetEnded')), 'the shipped headset fallback must be present in the production bundle');
}

async function minimalSource(root: string) {
  const source = path.join(root, 'source');
  await fs.mkdir(path.join(source, 'src'), { recursive: true }); await fs.mkdir(path.join(source, 'runtime'));
  await fs.writeFile(path.join(source, 'package.json'), JSON.stringify({ name: 'gate-fixture', type: 'module', packageManager: 'pnpm@9.15.9', scripts: { dev: 'node src/main.js', build: 'node src/main.js' }, dependencies: { '@app/runtime': 'file:./runtime' } }));
  await fs.writeFile(path.join(source, 'src/main.js'), 'export const value = 42;');
  await fs.writeFile(path.join(source, 'index.html'), '<html>Gate fixture</html>');
  await fs.writeFile(path.join(source, 'runtime/package.json'), JSON.stringify({ name: '@app/runtime', version: '1.0.0', type: 'module', exports: './index.js' }));
  await fs.writeFile(path.join(source, 'runtime/index.js'), 'export const value = 42;');
  await fs.writeFile(path.join(source, 'pnpm-lock.yaml'), `lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .:\n    dependencies:\n      '@app/runtime':\n        specifier: file:./runtime\n        version: link:runtime\n  runtime: {}\npackages: {}\nsnapshots: {}\n`);
  return source;
}

/** The measured limiting tail below a run root; `@xr-build/test-runner` FIXTURE_TAIL budgets the same number. */
export const FIXTURE_TAIL = 196;
/**
 * pnpm virtual-store folder cap for the fixture. The design's 60 measured 198 on the real tree (an @babel source map);
 * at 56 or less the longest real path is 196 (use-sync-external-store, not shortened by the cap). 50 keeps margin.
 */
export const VIRTUAL_STORE_CAP = 50;
/** Longest path below `base` in a tree, without following links (installed workspace links point back into it). */
export async function longestGeneratedPath(tree: string, base: string) {
  let longest = { length: 0, path: '' };
  const walk = async (dir: string): Promise<void> => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name), relative = path.relative(base, file);
      if (relative.length > longest.length) longest = { length: relative.length, path: relative };
      if (entry.isDirectory() && !entry.isSymbolicLink()) await walk(file);
    }
  };
  await walk(tree);
  return longest;
}

// Not enrolled by *.test.ts: this lane performs its own installs and is called explicitly by CI.
test('public template and embedded apps pass desktop and source targets', { timeout: 480000 }, async t => {
  assert.equal(process.platform, 'win32', 'public build targets require the Windows archive implementation');
  await fs.mkdir(scratch, { recursive: true });
  // Resolve a Windows 8.3 scratch alias once: Vite's realpath-based HTML proxy keys must
  // use the same spelling as its root (the caller may deliberately use a short test path).
  // Compact names (`p-`, `e`) keep the longest pinned package member inside the workflow path budget.
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'p', env: { ...process.env, XRB_TEST_ROOT: scratch } }));
  const template = path.join(root, 'template');
  await report('prepare-template', async log => {
    await fs.cp(path.join(REPO, 'templates/app'), template, { recursive: true });
    await stageTemplateAssets(REPO, root, template);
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
    await t.test('fresh template bundles a neutral runtime', async () => report('template-runtime-bundle',
      log => verifyRuntimeBundle(path.join(template, 'dist'), log)));
    // Test the generated dev import as a module, not just production bundling.
    const probeDev = async (scene: string, legacy = false) => {
    const viteServer = fork(fileURLToPath(new URL('./fixtures/vite-dev-probe.mjs', import.meta.url)), [template], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    const exited = once(viteServer, 'exit');
    try {
      const address = await Promise.race([once(viteServer, 'message', { signal: AbortSignal.timeout(20000) }).then(([url]) => url as string),
        exited.then(([code]) => { throw new Error(`Dev server exited before listening (${code})`); })]);
      const font = 'assets/fonts/helvetiker/helvetiker_bold.typeface.json';
      const raw = await fetch(new URL(font, address));
      assert.match(raw.headers.get('content-type') ?? '', /application\/json/);
      const imported = await fetch(new URL(`${font}?import`, address));
      assert.ok(imported.ok); assert.match(imported.headers.get('content-type') ?? '', /javascript/);
      assert.match(await imported.text(), /export default/);
      if (legacy) {
        const source = await fetch(new URL(scene, address));
        assert.ok(source.ok);
        assert.match(await source.text(), /\/assets\/fonts\/helvetiker\/helvetiker_bold\.typeface\.json\?import/);
      }
      if (process.env.XRB_TEST_BROWSER) await withBrowser(async ({ navigate, evaluate, send }) => {
        await send('Page.addScriptToEvaluateOnNewDocument', { source: `window.draws=0; const draw=WebGL2RenderingContext.prototype.drawElements; WebGL2RenderingContext.prototype.drawElements=function(...args){window.draws++; return draw.apply(this,args);};` });
        await navigate(address, `window.draws>5 && !!document.querySelector('canvas')`);
        await sleep(50);
        assert.ok(await evaluate(`window.draws>5`));
      });
    } finally {
      if (viteServer.connected) viteServer.disconnect();
      const kill = setTimeout(() => viteServer.kill(), 5000);
      try { await exited; } finally { clearTimeout(kill); }
    }
    };
    await probeDev('src/scene.tsx');
    // The same old template builds after Rebuild with its import unchanged, even if an author moved the scene.
    const original = 'src/scene.tsx', moved = 'src/assets/starter-scene.tsx';
    const code = await fs.readFile(path.join(template, original), 'utf8');
    const entries = await Promise.all(['src/main.tsx', 'src/index.ts'].map(async name => ({ name, code: await fs.readFile(path.join(template, name), 'utf8') })));
    const oldPackage = { ...pkg, dependencies: { ...pkg.dependencies, three: '0.170.0' }, devDependencies: { ...pkg.devDependencies, '@types/three': '0.170.0' } };
    const old = 'three/examples/fonts/helvetiker_bold.typeface.json';
    for (const [location, form] of [[original, 'import'], [moved, 'import-query'], [original, 'comment']] as const) {
      let body = form === 'comment' ? `${code}\n// Older apps used ${old}.\n` : code.replace('../assets/fonts/helvetiker/helvetiker_bold.typeface.json', old + (form === 'import-query' ? '?import' : ''));
      if (location === moved) body = body.replace('./icon-theme.js', '../icon-theme.js');
      await fs.rm(path.join(template, original), { force: true });
      await fs.rm(path.join(template, moved), { force: true });
      await fs.mkdir(path.dirname(path.join(template, location)), { recursive: true });
      await fs.writeFile(path.join(template, location), body);
      for (const entry of entries) await fs.writeFile(path.join(template, entry.name), location === moved ? entry.code.replaceAll('./scene.tsx', './assets/starter-scene.tsx') : entry.code);
      const fontDir = path.join(template, 'assets/fonts/helvetiker');
      await fs.rm(fontDir, { recursive: true });
      if (location === moved) {
        await fs.mkdir(fontDir, { recursive: true });
        await fs.writeFile(path.join(fontDir, 'README.md'), 'Author font notes');
      }
      await fs.writeFile(file, JSON.stringify(oldPackage, null, 2));
      const project = await readProject(template, 'template', 'unsorted');
      assert.ok(project);
      assert.equal((await refreshCoreCopies(REPO, root, project, log)).dependenciesChanged, true);
      assert.equal(await fs.readFile(path.join(template, location), 'utf8'), body);
      pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--config.package-import-method=copy'], template, log);
      pnpm(['run', 'build'], template, log);
      if (location === moved) {
        assert.equal(await fs.readFile(path.join(fontDir, 'README.md'), 'utf8'), 'Author font notes');
        await probeDev(location, true);
      }
    }
  });
  let embedded!: string, launcher!: string, owner!: string;
  await report('prepare-embedded', async log => {
    const workspace = path.join(root, 'e'); await fs.mkdir(workspace);
    const plan = await embeddedWorkspacePlan(REPO), inputs = await embeddedInputs(REPO, plan.excluded);
    const state = await buildStateDirectory(REPO, workspace, path.join(workspace, 'build'), true);
    const snapshot = await prepareEmbeddedSnapshot(REPO, workspace, state, inputs, plan.excluded, inputs.fingerprint, { packageStoreRoot: path.join(workspace, 's'), virtualStoreDirMaxLength: VIRTUAL_STORE_CAP });
    const ctx = { line: log, async run(command: string, args: string[], options?: import('node:child_process').SpawnOptions) {
      assert.equal(await runProcess(command, args, log, options), 0, `command failed: ${command}`);
    } };
    await snapshot.install(ctx);
    await snapshot.run(ctx, 'projects/archive/hello-cube', 'build');
    await snapshot.run(ctx, 'projects/archive/hello-cube', 'test');
    await snapshot.run(ctx, 'projects/core/launcher', 'build');
    await snapshot.run(ctx, 'projects/core/ui-kit', 'build');
    await t.test('UI Kit bundles a neutral runtime', async () => report('ui-kit-runtime-bundle',
      log => verifyRuntimeBundle(path.join(snapshot.snapshot, 'projects/core/ui-kit/dist'), log)));
    await snapshot.markWorking('complete');
    owner = snapshot.snapshot; embedded = path.join(owner, 'projects/archive/hello-cube');
    launcher = path.join(owner, 'projects/core/launcher');
    // The real generated tree, not string arithmetic: every installed and stored path fits the declared fixture tail.
    const longest = await longestGeneratedPath(workspace, await fs.realpath(scratch));
    log(`longest generated path below the test root: ${longest.length} characters (${longest.path})`);
    assert.ok(longest.length <= FIXTURE_TAIL, `generated path ${longest.path} is ${longest.length} > ${FIXTURE_TAIL} characters below the test root`);
  });
  const runtimeRequire = createRequire(import.meta.resolve('@app/runtime'));
  for (const [name, source, dependencyRoot, targets] of [
    ['template', template, template, ['desktop', 'source']], ['embedded', embedded, owner, ['desktop', 'source']],
    ['launcher', launcher, owner, ['desktop']],
  ] as const) {
    for (const target of targets) await t.test(`${name} ${target}`, async () => report(`${name}-${target}`, async output => {
      const messages: string[] = [], log = (line: string) => { messages.push(line); output(line); };
      const targetRoot = path.join(root, `${name}-${target}`);
      const native = await fixtureNative(targetRoot, path.join(source, 'dist'), log);
      native.rendering = { quality: 'high', ambientOcclusion: 'off', renderScale: 1 };
      const stage = path.join(targetRoot, 'verified');
      const result = target === 'desktop'
        ? await buildDelivery(packager, native, stage)
        : await exportSource({ sourceDir: source, dependencyRoot, native, log }, stage, native.out, native.workDir);
      assert.ok(result.sizeBytes > 0, 'target must produce a ZIP');
      const relocated = path.join(targetRoot, 'relocated'); await extract(result.file, relocated);
      // The verify step reads the staged tree; this reads the archive itself, after the target has written it.
      assert.deepEqual(await buildToolNames(relocated), [], 'the produced ZIP names the build tool');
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
        const html = await fs.readFile(path.join(relocated, 'app/index.html'), 'utf8');
        assert.match(html, /__APP_RENDERING__=\{"renderScale":1,"quality":"high","ambientOcclusion":"off"\}/);
        const notices = path.join(relocated, 'app/assets/licenses');
        for (const [dependency, upstream] of [['n8ao', 'LICENSE'], ['postprocessing', 'LICENSE.md']]) {
          const dependencyRoot = path.dirname(path.dirname(runtimeRequire.resolve(dependency)));
          assert.deepEqual(await fs.readFile(path.join(notices, `${dependency}-LICENSE.txt`)), await fs.readFile(path.join(dependencyRoot, upstream)));
        }
        const scripts = (await fs.readdir(native.app, { recursive: true })).filter(file => file.endsWith('.js'));
        assert.ok(scripts.some(file => /(?:^|[/\\])N8AO-[\w-]+\.js$/.test(file)), 'real Vite AO chunk required');
        for (const file of scripts) assert.deepEqual(await fs.readFile(path.join(relocated, 'app', file)), await fs.readFile(path.join(native.app, file)), `authored script preserved: ${file}`);
      }
    }));
  }
});

test('a bundled UI Kit copy passes the shared source gate and keeps its README in the ZIP', { timeout: 180000 }, async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'k', env: { ...process.env, XRB_TEST_ROOT: scratch } }));
  await report('ui-kit-copy-source', async log => {
    const bundled = await readProject(path.join(REPO, 'embedded/projects/core/ui-kit'), 'bundled:ui-kit', 'core');
    assert.ok(bundled?.manifest);
    const workspace = path.join(root, 'w');
    const folder = await copyBundledProject(REPO, workspace, { ...bundled, origin: 'bundled' }, 'kit-copy', 'UI Kit copy');
    const sourceDir = path.join(workspace, 'projects', UNSORTED, folder);
    for (const name of ['package.json', 'pnpm-workspace.yaml']) await fs.copyFile(path.join(REPO, 'templates/workspace', name), path.join(workspace, name));
    pnpm(['install', '--lockfile-only', '--no-frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile'], workspace, log);
    const options = { sourceDir, dependencyRoot: workspace, log };
    const authorReadme = await fs.readFile(path.join(bundled.dir, 'README.md'), 'utf8');
    const copyReadme = path.join(sourceDir, 'README.md');
    const uneditedCopy = await fs.readFile(copyReadme, 'utf8');
    // Reintroduce the old SDK reference in the disposable copy to demonstrate the refusal that blocked both targets.
    await fs.appendFile(copyReadme, '\nAuthored spatial UI controls and icon, consuming the core SDK/UI kit directly through `XRB_CORE`.\n');
    await assert.rejects(prepareSourceDelivery(options, path.join(root, 'rejected')), /README\.app\.md: build-tool marker/);
    log('Refused the old SDK wording in README.app.md');
    await fs.writeFile(copyReadme, uneditedCopy);
    const zip = await exportSource(options, path.join(root, 'verified'), path.join(root, 'out'), path.join(root, 'work'));
    assert.equal(await readZipEntry(zip.file, 'README.app.md'), authorReadme);
    log('Exported the bundled README unchanged as README.app.md');
  });
});

test('public gates reject private signing storage and standalone identity files without reading them', async t => {
  await fs.mkdir(scratch, { recursive: true });
  const root = await temporaryDirectory(t, { prefix: 'signing-leaks', env: { ...process.env, XRB_TEST_ROOT: scratch } });
  let forbidden = '';
  for (const method of ['open', 'readFile'] as const) {
    const original = fs[method].bind(fs) as (...args: any[]) => any;
    t.mock.method(fs, method, (...args: any[]) => { assert.notEqual(path.resolve(String(args[0])), forbidden, 'private signing content must not be opened/read by the gate'); return original(...args); });
  }
  for (const profile of ['package', 'source'] as const) for (const name of ['app/config/plugins/platform-neutral/signing/com.example.app/neutral.bin', 'config/plugins/platform-neutral/signing/.app.preparing-123/neutral.bin', 'app/android.keystore', 'app/secret.json']) {
    const folder = path.join(root, String(Math.random()).slice(2)), file = path.join(folder, name);
    await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, 'synthetic-private-sentinel'); forbidden = path.resolve(file);
    await assert.rejects(verifyDelivery(folder, { [name]: 'not-needed-private-file-must-not-be-read' }, () => {}, profile), (error: unknown) => {
      assert.ok(error instanceof DeliveryGateError);
      assert.ok(error.findings.some(finding => /private signing storage/.test(finding.reason)));
      assert.ok(!String(error).includes('synthetic-private-sentinel')); return true;
    });
  }
});

// A refusal must be the intended gate finding, never just any thrown setup/target error.
test('public build gates refuse planted leaks for desktop and source profiles', { timeout: 60000 }, async t => {
  await fs.mkdir(scratch, { recursive: true });
  const root = await temporaryDirectory(t, { prefix: 'negative-targets', env: { ...process.env, XRB_TEST_ROOT: scratch } });
  for (const target of ['desktop', 'source'] as const) for (const kind of ['marker', 'short-name', 'absolute-path', 'undeclared', 'missing-payload', 'missing-import'] as const) {
    await t.test(`${target} refuses ${kind}`, async () => report(`negative-${target}-${kind}`, async log => {
      const folder = path.join(root, `${target}-${kind}`), app = path.join(folder, 'app');
      await fs.mkdir(path.join(app, 'assets'), { recursive: true });
      await fs.writeFile(path.join(app, 'index.html'), '<html>Gate fixture</html>');
      const native = await fixtureNative(folder, app, log), source = await minimalSource(folder);
      await fs.mkdir(native.out); await fs.writeFile(path.join(native.out, 'keep.txt'), 'existing output');
      const stage = path.join(folder, 'verified');
      let expectedPath: string, reason: RegExp;
      if (kind === 'marker') {
        // Scan binary UTF-16 as well as filenames/text; neither profile may silently allow it.
        if (target === 'desktop') await fs.appendFile(path.join(native.pluginDirs!.tracker, 'helper.dll'), Buffer.from('unreviewed XRBuild payload', 'utf16le'));
        else await fs.writeFile(path.join(source, 'src/planted.bin'), Buffer.from('unreviewed XRBuild payload', 'utf16le'));
        expectedPath = target === 'desktop' ? 'plugins/tracker/helper.dll' : 'src/planted.bin'; reason = /build-tool marker/;
      } else if (kind === 'short-name') {
        // The short name alone, as a library export and as a JSON key: the forms the joined-name rule missed.
        if (target === 'desktop') await fs.appendFile(path.join(native.pluginDirs!.tracker, 'helper.dll'), Buffer.from('\0OrtGetApiBase\0XrbOrtWrapperConfigure\0', 'latin1'));
        else await fs.writeFile(path.join(source, 'src/settings.json'), '{"xrb":{"view":"3d"}}');
        expectedPath = target === 'desktop' ? 'plugins/tracker/helper.dll' : 'src/settings.json'; reason = /build-tool marker/;
      } else if (kind === 'absolute-path') {
        const relative = target === 'desktop' ? 'assets/planted.js' : 'src/main.js';
        await fs.writeFile(path.join(target === 'desktop' ? app : source, relative), 'const origin="C:/Users/author/private/source.js";');
        expectedPath = target === 'desktop' ? `app/${relative}` : relative; reason = /absolute author path/;
      } else if (kind === 'missing-payload') {
        await fs.unlink(path.join(native.pluginDirs!.tracker, 'data/model.bin'));
        expectedPath = 'data/model.bin'; reason = /missing declared payload/;
      } else if (kind === 'missing-import') {
        await fs.writeFile(path.join(native.pluginDirs!.tracker, 'tracker.dll'), peFixture(['absent.dll']));
        // Source performs the native package-profile gate before its stricter final source gate.
        expectedPath = 'plugins/tracker/tracker.dll'; reason = /unresolved library import absent.dll/;
      } else {
        expectedPath = 'injected.txt'; reason = /undeclared file outside the closure/;
      }
      const deliver = async () => {
        if (kind === 'undeclared') {
          // Inject after declaration capture, rather than making the planted file part of the closure.
          const tree = target === 'desktop'
            ? (await prepareDelivery(native, stage)).stagedTree!
            : await prepareSourceDelivery({ sourceDir: source, dependencyRoot: source, native, log }, stage);
          await fs.writeFile(path.join(tree.root, expectedPath), 'not in the selected closure');
          await verifyDelivery(tree.root, tree.files, log, target === 'source' ? 'source' : 'package');
        } else if (target === 'desktop') await buildDelivery(packager, native, stage);
        else await exportSource({ sourceDir: source, dependencyRoot: source, native, log }, stage, native.out, native.workDir);
      };
      await assert.rejects(deliver, (error: unknown) => {
        if (kind === 'missing-payload') {
          assert.match(String(error), /Plugin tracker: entry 0: missing declared payload data\/model.bin/);
        } else {
          assert.ok(error instanceof DeliveryGateError, 'must fail at the content gate, not an unrelated error');
          assert.ok(error.findings.some(finding => finding.path === expectedPath && reason.test(finding.reason)), JSON.stringify(error.findings));
        }
        log(`refused ${expectedPath}: ${String(error)}`); return true;
      });
      assert.deepEqual(await fs.readdir(native.out), ['keep.txt']);
      assert.equal(await fs.readFile(path.join(native.out, 'keep.txt'), 'utf8'), 'existing output');
    }));
  }
});
