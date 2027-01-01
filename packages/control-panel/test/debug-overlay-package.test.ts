import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { pathToFileURL } from 'node:url';
import { DebugTools } from '../src/debug-tools.ts';
import { REPO } from '../src/env.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import { stageDesktopPackage } from '@xr-build/desktop-package/testing';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { assertDebugAssets, portableDebugConfig } from '../src/package-content.ts';
import { debugPackage, storeDebugLayouts } from './run-settings.client.ts';
import { execFileSync } from 'node:child_process';
import { platformSource } from './helpers/platform-source.ts';
import { CPU_PACKAGE_REASON } from '../src/hand-package-support.ts';
import { runOperationFixture } from './run-operation.fixture.ts';

/** The built-in Cameras preset: the cameras card, then a second one showing the IR stream. */
const CAMERAS_CARDS = ['core.cameras', { id: 'cameras.ir', topic: 'core.cameras', camera: { device: null, mode: 'ir' } }];

test('debug inventories require the topic helper under both legacy and pipeline roots', () => {
  for (const root of ['xrb-debug', 'app-debug']) {
    const debug = { shortcut: 'Ctrl+KeyD', module: `./${root}/cards.mjs`, charts: `./${root}/charts/index.js`, preset: { cards: ['core.frame'] } };
    const files = ['cards.mjs', 'charts/index.js', 'client.mjs', 'dom-controls.mjs', 'topic-sources.mjs'].map(file => ({ relative: `${root}/${file}`, hash: '' }));
    assert.doesNotThrow(() => assertDebugAssets({ root: '', files }, debug));
    assert.throws(() => assertDebugAssets({ root: '', files: files.filter(file => !file.relative.endsWith('topic-sources.mjs')) }, debug), /disagree/);
    const other = root === 'xrb-debug' ? 'app-debug' : 'xrb-debug';
    assert.throws(() => assertDebugAssets({ root: '', files: [...files, { relative: `${other}/cards.mjs`, hash: '' }] }, debug), /disagree/);
    assert.throws(() => assertDebugAssets({ root: '', files }), /disagree/, 'None rejects either reserved inventory');
  }
});

test('portable Debug configs preserve independent instance settings and binary widths without reference aliases', () => {
  const source = { shortcut:'Ctrl+KeyD', module:'./app-debug/cards.mjs', charts:'./app-debug/charts/index.js', preset:{cards:[
    {id:'first',topic:'core.cameras',width:'fill' as const,camera:{device:'Camera 2',mode:'rgb' as const}},
    {id:'second',topic:'core.cameras',width:'block' as const,camera:{device:'Camera 2',mode:'ir' as const}},
  ]} };
  const frozen = portableDebugConfig(source);
  assert.deepEqual(frozen.preset.cards, source.preset.cards);
  source.preset.cards[0].camera.device='Changed later';
  assert.equal((frozen.preset.cards[0] as any).camera.device,'Camera 2');
  for(const cards of [
    [{id:'bad',topic:'core.cameras',width:'400px'}],
    [{id:'same',topic:'core.cameras'},{id:'same',topic:'core.frame'}],
    [{id:'bad',topic:'core.cameras',camera:{device:'Camera 2',mode:'depth'}}],
  ]) assert.throws(()=>portableDebugConfig({...source,preset:{cards}} as any),/preset/);
});

// Source: the request to hide items of a widget's card per template; a package freezes each card's choice (`hide`), so a
// packaged app leaves out what its template hid.
test('portable Debug configs keep the items each card leaves out and refuse malformed choices', () => {
  const source = { shortcut: 'Ctrl+KeyD', module: './app-debug/cards.mjs', charts: './app-debug/charts/index.js', preset: { cards: [{ id: 'core.machine', topic: 'core.machine', hide: ['history'] }, { id: 'core.frame', topic: 'core.frame', hide: ['pageCap', 'handDrops'] }] } };
  assert.deepEqual(portableDebugConfig(source).preset.cards, source.preset.cards);
  for (const hide of ['history', [''], ['-history'], [7]])
    assert.throws(() => portableDebugConfig({ ...source, preset: { cards: [{ id: 'core.machine', topic: 'core.machine', hide }] } } as any), /preset/, `refuses ${JSON.stringify(hide)}`);
});

// Source: the request for one Bar position (Top or Bottom) for every app's debug overlay toolbar; a package freezes the
// overlay options it was built with, so a packaged app shows its toolbar where the Debug page said when it was built.
test('portable Debug configs keep the toolbar\'s Bar position and refuse an edge that is not Top or Bottom', () => {
  const source = { shortcut: 'Ctrl+KeyD', module: './app-debug/cards.mjs', charts: './app-debug/charts/index.js', preset: { id: 'performance', name: 'Performance', cards: ['core.frame'], overlay: { position: 'bottom', opacity: .35, size: 'medium', toolbar: 'bottom' } } };
  assert.deepEqual(portableDebugConfig(source).preset.overlay, { position: 'bottom', opacity: .35, size: 'medium', toolbar: 'bottom' });
  const { toolbar: _, ...older } = source.preset.overlay;
  assert.deepEqual(portableDebugConfig({ ...source, preset: { ...source.preset, overlay: older } }).preset.overlay, older, 'a config without the choice stays without it and reads as Top');
  for (const toolbar of ['left', 'center', ''])
    assert.throws(() => portableDebugConfig({ ...source, preset: { ...source.preset, overlay: { ...source.preset.overlay, toolbar } } }), /preset/, `refuses ${JSON.stringify(toolbar)}`);
});

test('host packages freeze the app preset and ship only the standalone card/client/chart inventory; None ships none', async t => {
  const root = await temporaryDirectory(t, { prefix: 'overlay-package' }), tools = new DebugTools(REPO, path.join(root, 'workspace'));
  try {
    const app = path.join(root, 'web'), runtime = path.join(root, 'runtime');
    await fs.mkdir(app); await fs.mkdir(runtime);
    await fs.writeFile(path.join(app, 'index.html'), '<html><head></head><body>Example</body></html>');
    await fs.writeFile(path.join(runtime, 'app-host.exe'), 'inert host fixture');
    const options: PackagerBuildOptions = { app, runtimeDir: runtime, plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, config: { input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} }, projectName: 'Example', identity: { id: 'example', version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
    await storeDebugLayouts(path.join(root, 'workspace'));
    const debug = await debugPackage(tools, ['cameras']);
    const inputs = await stagePackagerInputs({ ...options, debug }, path.join(root, 'inputs'));
    assert.equal(inputs.debug, undefined, 'adapters see only checked app bytes and the portable config, not source directories');
    assert.equal(inputs.config!.debug!.module, './xrb-debug/cards.mjs', 'legacy publication staging keeps its compatible paths');
    await buildDelivery({ name: 'debug-target', async build(staged) {
      assert.equal(staged.debug, undefined); assert.equal(staged.pluginPayloads, undefined);
      assert.equal(staged.config!.debug!.module, './app-debug/cards.mjs');
      assert.equal(staged.config!.debug!.charts, './app-debug/charts/index.js');
      const declared = Object.keys(staged.stagedTree!.files).filter(file => file.startsWith('app/app-debug/')).sort();
      assert.deepEqual(declared, ['app/app-debug/cards.mjs', 'app/app-debug/charts/index.js', 'app/app-debug/client.mjs', 'app/app-debug/dom-controls.mjs', 'app/app-debug/topic-sources.mjs']);
      assert.doesNotMatch(await fs.readFile(path.join(staged.stagedTree!.root, 'config.json'), 'utf8'), /xrb[-_]/i);
      await stageDesktopPackage(staged, staged.out);
      return { file: staged.out, sizeBytes: 0 };
    } }, { ...options, debug }, path.join(root, 'pipeline-inputs'));
    await assert.rejects(fs.access(path.join(root, 'out/app/xrb-debug')), /ENOENT/);
    await stageDesktopPackage(inputs, path.join(root, 'package'));
    const frozen = JSON.parse(await fs.readFile(path.join(root, 'package/app.json'), 'utf8'));
    assert.equal(frozen.debug.preset.id, 'cameras'); assert.equal(frozen.debug.preset.name, 'Cameras');
    assert.deepEqual(frozen.debug.preset.cards, CAMERAS_CARDS);
    assert.equal(frozen.debug.shortcut, 'Ctrl+KeyD');
    assert.equal(frozen.debug.module, './app-debug/cards.mjs');
    assert.equal(frozen.debug.charts, './app-debug/charts/index.js');
    for (const [relative, source] of [['cards.mjs', 'embedded/plugins/debug/browser/cards.mjs'], ['client.mjs', 'embedded/plugins/debug/browser/client.mjs'], ['topic-sources.mjs', 'embedded/plugins/debug/browser/topic-sources.mjs'], ['charts/index.js', 'packages/charts/src/index.js'], ['dom-controls.mjs','packages/control-panel/ui/design-system/enhancers/dom-controls.js']])
      assert.equal(await fs.readFile(path.join(root, 'package/app/app-debug', relative), 'utf8'), await fs.readFile(path.join(REPO, source), 'utf8'));
    assert.deepEqual((await fs.readdir(path.join(root, 'package/app/app-debug'))).sort(), ['cards.mjs', 'charts', 'client.mjs', 'dom-controls.mjs', 'topic-sources.mjs']);
    assert.doesNotMatch(JSON.stringify(frozen.debug), /127\.0\.0\.1|https?:|configDir|workspace|[A-Z]:[\\/]/);
    // The module and charts import without a panel or any dependency package.
    const cards = await import(pathToFileURL(path.join(root, 'package/app/app-debug/cards.mjs')).href);
    const charts = await import(pathToFileURL(path.join(root, 'package/app/app-debug/charts/index.js')).href);
    assert.equal(typeof cards.createCards(charts).mountCards, 'function');
    debug!.config.preset.cards.length = 0;
    assert.deepEqual(inputs.config!.debug!.preset.cards, CAMERAS_CARDS, 'later preset edits cannot mutate staged config');
    const none = await stagePackagerInputs({ ...options, debug: await debugPackage(tools, []) }, path.join(root, 'none-inputs'));
    await stageDesktopPackage(none, path.join(root, 'none-package'));
    assert.equal(JSON.parse(await fs.readFile(path.join(root, 'none-package/app.json'), 'utf8')).debug, undefined);
    for (const directory of ['xrb-debug', 'app-debug']) await assert.rejects(fs.stat(path.join(root, 'none-package/app', directory)), /ENOENT/);
    assert.throws(() => portableDebugConfig({ ...frozen.debug, module: 'http://127.0.0.1/cards.mjs' }), /portable/);
    assert.throws(() => portableDebugConfig({ ...frozen.debug, charts: './xrb-debug/charts/index.js' }), /portable/);
    await assert.rejects(buildDelivery({ name: 'unused', async build() { assert.fail('WebXR debug must fail in resolve'); } }, { ...options, runtimeDir: '', config: undefined, debug }, path.join(root, 'webxr-debug')), /WebXR/);
    await assert.rejects(stagePackagerInputs({ ...options, debug, out: debug!.cardsDir }, path.join(root, 'overlap')), /overlap/);
    await fs.mkdir(path.join(app, 'app-debug')); await fs.writeFile(path.join(app, 'app-debug/cards.mjs'), 'collision');
    await assert.rejects(stagePackagerInputs({ ...options, debug }, path.join(root, 'neutral-collision')), /collides/);
    await assert.rejects(stagePackagerInputs(options, path.join(root, 'neutral-none-collision')), /disagree/);
    await fs.rm(path.join(app, 'app-debug'), { recursive: true });
    assert.throws(() => portableDebugConfig({ ...frozen.debug, preset: { cards: ['other.invalid'] } }), /preset/);
    await fs.mkdir(path.join(app, 'xrb-debug')); await fs.writeFile(path.join(app, 'xrb-debug/cards.mjs'), 'collision');
    await assert.rejects(stagePackagerInputs({ ...options, debug }, path.join(root, 'collision')), /collides/);
    await assert.rejects(stagePackagerInputs(options, path.join(root, 'none-collision')), /disagree/);
  } finally { await tools.close(); }
});

const OVERLAY_FILES = ['cards.mjs', 'charts/index.js', 'client.mjs', 'dom-controls.mjs', 'topic-sources.mjs'];
/** A panel whose desktop target writes what it was given: the host config and every staged file. */
async function delivery(t: Parameters<typeof runOperationFixture>[0]) {
  const f = await runOperationFixture(t, { debug: true }), source = await platformSource(path.join(f.workspace, '..')), dir = path.join(f.workspace, 'projects/unsorted/desk');
  const layout = (id: string, count: number) => ({ id, name: id, cards: Array.from({ length: count }, (_, index) => ({ id: `w${index}`, topic: 'core.frame' })) });
  await storeDebugLayouts(f.workspace, [layout('half', 32), layout('rest', 32), layout('much', 33), layout('many', 33)]);
  await fs.cp(path.join(REPO, 'packages/charts/src'), path.join(f.core, 'packages/charts/src'), { recursive: true });
  await fs.rename(path.join(dir, 'xrb-project.json'), path.join(dir, 'app.json')); await fs.cp(source.sourceDir, dir, { recursive: true }); await fs.copyFile(path.join(source.dependencyRoot, 'package.json'), path.join(f.workspace, 'package.json'));
  await fs.writeFile(path.join(f.workspace, 'pnpm-lock.yaml'), (await fs.readFile(path.join(source.dependencyRoot, 'pnpm-lock.yaml'), 'utf8')).replaceAll('  app', '  projects/unsorted/desk'));
  f.panel.preparationNeeded = async () => false; f.panel.workspacePackagesStale = async () => false; f.panel.prepareFor = async () => {}; f.panel.ensureBrowserBuild = async () => {}; f.panel.openInShell = () => {};
  // As the shipped Desktop packager: a package that opens the published page leaves the app out.
  const shipped = (input: any, name: string) => input.project.embed !== false || !name.startsWith('app/');
  f.panel.packagers = { found: [{ dir, plugin: { key: 'bundled:desktop' }, packager: { name: 'desktop-package', label: 'Desktop', standalone: true, identityFields: [], validate: () => [],
    artifact: {
      plan: (input: any) => ({ version: 1, paths: Object.fromEntries(Object.keys(input.built.files).filter(name => shipped(input, name)).map(name => [name, name])) }),
      inspect: async (file: string, visit: any) => { for (const [name, data] of Object.entries<string>(JSON.parse(await fs.readFile(file, 'utf8')))) await visit(name, (async function* () { yield Buffer.from(data, 'base64'); })()); },
    },
    build: async (o: any) => {
      const file = path.join(o.out, 'desk.json'), files = Object.keys(o.stagedTree.files).filter(name => shipped({ project: o }, name)); await fs.mkdir(o.out, { recursive: true });
      await fs.writeFile(file, JSON.stringify(Object.fromEntries(await Promise.all(files.map(async name => [name, (await fs.readFile(path.join(o.stagedTree.root, name))).toString('base64')]))))); return { file, sizeBytes: 1 };
    } } }], problems: [] };
  const run = async () => { const reply = await f.client.act('desk', 'run', { mode: 'built' }); assert.equal(reply.status, 200, JSON.stringify(reply.json)); return f.started.at(-1)!.config; };
  const version = { next: 1 };
  const build = async () => {
    const reply = await f.client.act('desk', 'package', { version: `1.0.${version.next++}` }); assert.equal(reply.status, 202, JSON.stringify(reply.json));
    const job = await f.done(reply.json.id); assert.equal(job.state, 'done', job.error);
    const payload: Record<string, string> = JSON.parse(await fs.readFile(job.result.zip, 'utf8')), text = (name: string) => Buffer.from(payload[name], 'base64').toString();
    return { file: job.result.zip as string, made: { config: JSON.parse(text('config.json')), overlay: Object.keys(payload).filter(name => /debug\//.test(name)).sort(), page: payload['app/index.html'] === undefined ? '' : text('app/index.html'), names: Object.keys(payload), texts: Object.keys(payload).map(text) } };
  };
  const exported = async () => {
    const reply = await f.client.act('desk', 'export-source'); assert.equal(reply.status, 202, JSON.stringify(reply.json));
    const job = await f.done(reply.json.id); assert.equal(job.state, 'done', job.error);
    const out = path.join(f.workspace, '../unpacked', String(version.next++)); await fs.mkdir(out, { recursive: true });
    execFileSync(path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/tar.exe'), ['-x', '-f', job.result.zip, '-C', out], { windowsHide: true });
    const files = (await fs.readdir(out, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => path.join(entry.parentPath, entry.name));
    return { files: files.map(file => path.relative(out, file).replaceAll('\\', '/')), texts: await Promise.all(files.map(file => fs.readFile(file, 'utf8'))), zip: job.result.zip as string, at: (name: string) => files.find(file => file.replaceAll('\\', '/').endsWith(name)) };
  };
  return { ...f, dir, run, build, exported };
}

test('the saved Debug switch decides Run and Build; live changes and a running app never change it', async t => {
  const f = await delivery(t), { run } = f;
  await f.client.choose('desk', { debug: { layoutIds: ['half'] } }); await f.client.overlay('desk', true);
  const saved = await f.client.view('desk');
  assert.equal((await run()).debug.preset.cards.length, 32);
  f.panel.runner.s.channelUrl = 'ws://127.0.0.1:4567/';
  const state = f.panel.runner.state(), off = await f.client.request('POST', '/api/debug/overlay', { projectId: 'desk', channelUrl: state.channelUrl, startedMs: state.startedMs, layoutIds: [] });
  assert.equal(off.status, 200, JSON.stringify(off.json)); assert.equal((await f.client.request('GET', '/api/debug/presets')).status, 200, 'the console keeps its own widgets');
  f.idle(); assert.deepEqual(await f.client.view('desk'), saved);
  assert.equal((await run()).debug.preset.cards.length, 32); f.idle();
  const on = await f.build(); assert.equal(on.made.config.debug.preset.cards.length, 32); assert.deepEqual(on.made.overlay, OVERLAY_FILES.map(name => `app/app-debug/${name}`));
  // Another page turns it off while nothing runs: off for every later Run and Build, with the layouts still chosen.
  await f.client.overlay('desk', false);
  assert.equal((await run()).debug.available, false); f.idle();
  const none = await f.build(); assert.equal(none.made.config.debug, undefined); assert.deepEqual(none.made.overlay, []);
  assert.deepEqual((await f.client.view('desk')).values.debug.layoutIds, ['half']);
});

test('64 cards are staged and read back; 65 and 66 refuse Build and Export before anything is replaced; Off corrects it', { skip: process.platform !== 'win32' }, async t => {
  const f = await delivery(t), bytes = async () => (await fs.readdir(path.join(f.workspace, 'config'), { recursive: true, withFileTypes: true })).filter(entry => entry.isFile() && /debug/i.test(path.join(entry.parentPath, entry.name))).map(entry => path.join(entry.parentPath, entry.name)).sort();
  await f.client.choose('desk', { general: { inputs: ['mouse', 'hand'] }, debug: { layoutIds: ['rest', 'half'] }, hands: { presetId: await f.tracker('Tracker', 'simulated', 1) } }); await f.client.overlay('desk', true);
  const full = await f.build(), cards = full.made.config.debug.preset.cards;
  assert.deepEqual([cards.length, cards[0].id, cards[63].id], [64, 'half.w0', 'rest.w31']); assert.equal(full.made.overlay.length, OVERLAY_FILES.length);
  const source = await f.exported();
  assert.deepEqual(JSON.parse(await fs.readFile(source.at('config.json')!, 'utf8')).debug.preset.cards, cards, 'Export carries the same overlay as Build');
  assert.deepEqual(source.files.filter(name => /debug\//.test(name)).map(name => name.replace(/^.*debug\//, '')).sort(), OVERLAY_FILES);
  const kept = await Promise.all([full.file, source.zip].map(file => fs.readFile(file))), libraries = await bytes(), library = await Promise.all(libraries.map(file => fs.readFile(file))), jobs = f.panel.jobs.list().length;
  assert.ok(libraries.length);
  for (const [layoutIds, count] of [[['half', 'much'], 65], [['much', 'many'], 66]] as const) {
    await f.client.choose('desk', { debug: { layoutIds, overlay: true } });
    for (const action of ['package', 'export-source', 'run']) {
      const refused = await f.client.act('desk', action, action === 'run' ? { mode: 'built' } : {});
      assert.deepEqual([refused.status, refused.json.details], [409, { reason: 'debug-card-limit', count, limit: 64 }], action);
    }
    assert.deepEqual((await f.client.view('desk')).values.debug.layoutIds.toSorted(), [...layoutIds].sort(), 'nothing is dropped to fit');
  }
  assert.equal(f.panel.jobs.list().length, jobs); assert.deepEqual(await Promise.all(libraries.map(file => fs.readFile(file))), library);
  assert.deepEqual(await Promise.all([full.file, source.zip].map(file => fs.readFile(file))), kept);
  await f.client.overlay('desk', false);
  const corrected = await f.build(); assert.equal(corrected.made.config.debug, undefined); assert.deepEqual(corrected.made.overlay, []);
});

test('a Run on a chosen screen leaves nothing of it, or of this panel, in what Build and Export write', { skip: process.platform !== 'win32' }, async t => {
  const f = await delivery(t), target = 'b'.repeat(64), screen = { index: 1, device: '\\\\.\\DISPLAY2', name: 'Screen 2', primary: false, width: 100, height: 100, targetKey: target };
  f.panel.monitors = async () => [{ ...screen, index: 0, device: '\\\\.\\DISPLAY1', name: 'Screen 1', primary: true, targetKey: 'a'.repeat(64) }, screen];
  const manifest = path.join(f.dir, 'app.json'); await fs.writeFile(manifest, JSON.stringify({ ...JSON.parse(await fs.readFile(manifest, 'utf8')), plugins: { desktop: { monitor: 3 } } }));
  await f.client.choose('desk', { general: { inputs: ['mouse', 'hand'] }, hands: { presetId: await f.tracker('Tracker', 'simulated', 1) }, render: { quality: 'low' } });
  const view = await f.client.view('desk'), { handle } = (await f.client.request('GET', '/api/monitors')).json.monitors[1];
  assert.equal((await f.client.request('PUT', '/api/projects/desk/portable-run', { action: 'monitor', platform: 'desktop', revision: view.workingRevision, handle })).status, 200);
  const { values, receipt } = await f.client.view('desk'), { monitor } = values.general; assert.match(monitor, /^slot:/);
  assert.equal((await f.run()).plugins.desktop.managedMonitor, target); f.idle();
  const before = await fs.readFile(manifest), built = await f.build(), source = await f.exported();
  for (const text of [...built.made.texts, ...source.texts]) for (const secret of [target, 'managedMonitor', monitor, handle, receipt.revision, f.workspace, f.workspace.replaceAll('\\', '/')]) assert.equal(text.includes(secret), false, secret);
  assert.equal(built.made.config.plugins.desktop.monitor, undefined); assert.equal(JSON.parse(await fs.readFile(source.at('config.json')!, 'utf8')).plugins.desktop.monitor, undefined);
  assert.equal(source.files.some(name => /portable-run|active-run-slot|run-local|presets\.json|signing/.test(name)), false);
  assert.match(built.made.page, /"quality":"low"/); assert.ok(source.texts.some(text => /__APP_RENDERING__[^<]*"quality":"low"/.test(text)), 'Export starts with the same Render choice');
  // Build keeps the version it made, and nothing else.
  const after = JSON.parse(await fs.readFile(manifest, 'utf8')); delete after.plugins['desktop-package'];
  assert.deepEqual(after, JSON.parse(before.toString()), 'the app\'s own settings are not rewritten');
});

test('an online Build opens the published page and puts neither the app nor its overlay beside it', { skip: process.platform !== 'win32' }, async t => {
  const f = await delivery(t), file = path.join(f.dir, 'app.json'), own = JSON.parse(await fs.readFile(file, 'utf8')), calls: string[] = [];
  f.panel.publishers = { found: [{ dir: f.dir, publisher: { name: 'web', origin: 'https://example.test', routePrefix: 'apps', validate: () => [], status: async () => ({ state: 'published', deployedSlug: 'desk', selectedUrl: 'https://example.test/apps/desk/' }),
    publish: async () => { calls.push('publish'); }, unpublish: async () => { calls.push('unpublish'); } } }], problems: [] };
  await f.client.choose('desk', { debug: { layoutIds: ['half'] }, render: { quality: 'low' } }); await f.client.overlay('desk', true);
  const local = await f.build(); assert.equal(local.made.overlay.length, OVERLAY_FILES.length); assert.ok(local.made.names.includes('app/index.html'));
  await fs.writeFile(file, JSON.stringify({ ...own, publication: { enabled: true, publisher: 'web', id: '11111111-1111-4111-8111-111111111111', slug: 'desk' }, plugins: { 'desktop-package': { embed: 'false' } } }));
  const online = await f.build();
  assert.deepEqual(online.made.names.filter(name => name.startsWith('app/')), []); assert.deepEqual(online.made.overlay, []);
  assert.equal(online.made.config.url, 'https://example.test/apps/desk/'); assert.equal(online.made.config.debug, undefined);
  assert.deepEqual(calls, [], 'Build never changes what is published');
  const source = await f.exported();
  assert.ok(source.files.some(name => name.endsWith('index.html')), 'Export is the same whatever Embed says'); assert.equal(source.texts.some(text => text.includes('https://example.test/apps/desk/')), false);
});

test('hand processing that cannot be packaged, or a tracker that is gone, refuses Build and Export and leaves the last ones alone', { skip: process.platform !== 'win32' }, async t => {
  const f = await delivery(t), plugin = path.join(f.workspace, 'plugins/surface');
  await fs.mkdir(path.join(plugin, 'runtime'), { recursive: true }); await fs.writeFile(path.join(plugin, 'runtime/worker.mjs'), 'throw Error("must not execute")');
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Surface', type: 'plugin', version: '1.0.0', handMesh: { version: 2, id: 'surface', label: 'Surface', program: 'runtime/worker.mjs', args: [], capabilities: [], settingsVersion: 1,
    settings: [{ key: 'compute', label: 'Processor', type: 'select', default: 'threaded', options: [{ value: 'threaded', label: 'CPU' }, { value: 'accelerated', label: 'Other' }] }], packagePolicy: { version: 1, execution: { setting: 'compute', values: ['threaded'] } } } }));
  const presetId = await f.tracker('Tracker', 'simulated', 1);
  await f.client.choose('desk', { general: { inputs: ['mouse', 'hand'] }, hands: { presetId } });
  const built = await f.build(), source = await f.exported(), files = [built.file, source.zip], kept = await Promise.all(files.map(file => fs.readFile(file))), jobs = f.panel.jobs.list().length;
  const refused = async (reason: RegExp) => {
    for (const [action, body] of [['package', { version: '1.0.1', confirm: ['replace-version'] }], ['export-source', {}]] as const) {
      const reply = await f.client.act('desk', action, body); let error = reply.json.error;
      if (reply.status === 202) { const job = await f.done(reply.json.id); assert.equal(job.state, 'failed', action); error = job.error; } else assert.equal(reply.status, 409, action);
      assert.match(error, reason, action);
    }
    assert.deepEqual(await Promise.all(files.map(file => fs.readFile(file))), kept);
  };
  const state = (await f.client.request('GET', `/api/hands/postprocessing?presetId=${presetId}`)).json;
  const set = await f.client.request('PUT', '/api/hands/postprocessing', { presetId, selected: { owner: 'workspace:surface', id: 'surface' }, enabled: true, values: { compute: 'accelerated' }, revision: state.revision, registryRevision: state.registryRevision });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  await refused(new RegExp(CPU_PACKAGE_REASON.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  f.trackers.native = false; await refused(/not available|not installed|missing|unavailable/i);
  assert.ok(jobs);
});
