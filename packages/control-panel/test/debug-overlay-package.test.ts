import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DebugTools } from '../src/debug-tools.ts';
import { REPO } from '../src/env.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import { stageDesktopPackage } from '../../desktop-package/src/packager.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { assertDebugAssets, portableDebugConfig } from '../src/package-content.ts';
import { debugScratchRoot } from './helpers/debug-scratch.ts';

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

test('host packages freeze the app preset and ship only the standalone card/client/chart inventory; None ships none', async () => {
  const parent = debugScratchRoot(); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'overlay-package-')), tools = new DebugTools(REPO, path.join(root, 'workspace'));
  try {
    const app = path.join(root, 'web'), runtime = path.join(root, 'runtime');
    await fs.mkdir(app); await fs.mkdir(runtime);
    await fs.writeFile(path.join(app, 'index.html'), '<html><head></head><body>Example</body></html>');
    await fs.writeFile(path.join(runtime, 'xrb-host.exe'), 'inert host fixture');
    const options: PackagerBuildOptions = { app, runtimeDir: runtime, plugins: [], selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, config: { input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} }, projectName: 'Example', identity: { id: 'example', version: '1.0.0' }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
    const debug = await tools.packageSnapshot('cameras');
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
    const frozen = JSON.parse(await fs.readFile(path.join(root, 'package/xrb-app.json'), 'utf8'));
    assert.equal(frozen.debug.preset.id, 'cameras'); assert.equal(frozen.debug.preset.name, 'Cameras');
    assert.deepEqual(frozen.debug.preset.cards, CAMERAS_CARDS);
    assert.equal(frozen.debug.shortcut, 'Ctrl+KeyD');
    assert.equal(frozen.debug.module, './app-debug/cards.mjs');
    assert.equal(frozen.debug.charts, './app-debug/charts/index.js');
    for (const [relative, source] of [['cards.mjs', 'embedded/plugins/debug/browser/cards.mjs'], ['client.mjs', 'embedded/plugins/debug/browser/client.mjs'], ['topic-sources.mjs', 'embedded/plugins/debug/browser/topic-sources.mjs'], ['charts/index.js', 'packages/charts/src/index.js'], ['dom-controls.mjs','packages/control-panel/ui/dom-controls.js']])
      assert.equal(await fs.readFile(path.join(root, 'package/app/app-debug', relative), 'utf8'), await fs.readFile(path.join(REPO, source), 'utf8'));
    assert.deepEqual((await fs.readdir(path.join(root, 'package/app/app-debug'))).sort(), ['cards.mjs', 'charts', 'client.mjs', 'dom-controls.mjs', 'topic-sources.mjs']);
    assert.doesNotMatch(JSON.stringify(frozen.debug), /127\.0\.0\.1|https?:|configDir|workspace|[A-Z]:[\\/]/);
    // The module and charts import without a panel or any dependency package.
    const cards = await import(pathToFileURL(path.join(root, 'package/app/app-debug/cards.mjs')).href);
    const charts = await import(pathToFileURL(path.join(root, 'package/app/app-debug/charts/index.js')).href);
    assert.equal(typeof cards.createCards(charts).mountCards, 'function');
    debug!.config.preset.cards.length = 0;
    assert.deepEqual(inputs.config!.debug!.preset.cards, CAMERAS_CARDS, 'later preset edits cannot mutate staged config');
    const none = await stagePackagerInputs({ ...options, debug: await tools.packageSnapshot('none') }, path.join(root, 'none-inputs'));
    await stageDesktopPackage(none, path.join(root, 'none-package'));
    assert.equal(JSON.parse(await fs.readFile(path.join(root, 'none-package/xrb-app.json'), 'utf8')).debug, undefined);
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
  } finally { await tools.close(); await fs.rm(root, { recursive: true, force: true }); }
});
