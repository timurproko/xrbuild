import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DebugTools } from '../src/debug-tools.ts';
import { REPO } from '../src/env.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { stageDesktopPackage } from '../../desktop-package/src/packager.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';
import { portableDebugConfig } from '../src/package-content.ts';
import { debugScratchRoot } from './helpers/debug-scratch.ts';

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
    await stageDesktopPackage(inputs, path.join(root, 'package'));
    const frozen = JSON.parse(await fs.readFile(path.join(root, 'package/xrb-app.json'), 'utf8'));
    assert.equal(frozen.debug.preset.id, 'cameras'); assert.equal(frozen.debug.preset.name, 'Cameras');
    assert.deepEqual(frozen.debug.preset.cards, ['core.frame', 'core.cameras']);
    assert.equal(frozen.debug.shortcut, 'Ctrl+KeyD');
    assert.equal(frozen.debug.module, './xrb-debug/cards.mjs');
    assert.equal(frozen.debug.charts, './xrb-debug/charts/index.js');
    for (const [relative, source] of [['cards.mjs', 'embedded/plugins/debug/browser/cards.mjs'], ['client.mjs', 'embedded/plugins/debug/browser/client.mjs'], ['topic-sources.mjs', 'embedded/plugins/debug/browser/topic-sources.mjs'], ['charts/index.js', 'packages/charts/src/index.js']])
      assert.equal(await fs.readFile(path.join(root, 'package/app/xrb-debug', relative), 'utf8'), await fs.readFile(path.join(REPO, source), 'utf8'));
    assert.deepEqual((await fs.readdir(path.join(root, 'package/app/xrb-debug'))).sort(), ['cards.mjs', 'charts', 'client.mjs', 'topic-sources.mjs']);
    assert.doesNotMatch(JSON.stringify(frozen.debug), /127\.0\.0\.1|https?:|configDir|workspace|[A-Z]:[\\/]/);
    // The module and charts import without a panel or any dependency package.
    const cards = await import(pathToFileURL(path.join(root, 'package/app/xrb-debug/cards.mjs')).href);
    const charts = await import(pathToFileURL(path.join(root, 'package/app/xrb-debug/charts/index.js')).href);
    assert.equal(typeof cards.createCards(charts).mountCards, 'function');
    debug!.config.preset.cards.length = 0;
    assert.deepEqual(inputs.config!.debug!.preset.cards, ['core.frame', 'core.cameras'], 'later preset edits cannot mutate staged config');
    const none = await stagePackagerInputs({ ...options, debug: await tools.packageSnapshot('none') }, path.join(root, 'none-inputs'));
    await stageDesktopPackage(none, path.join(root, 'none-package'));
    assert.equal(JSON.parse(await fs.readFile(path.join(root, 'none-package/xrb-app.json'), 'utf8')).debug, undefined);
    await assert.rejects(fs.stat(path.join(root, 'none-package/app/xrb-debug')), /ENOENT/);
    assert.throws(() => portableDebugConfig({ ...frozen.debug, module: 'http://127.0.0.1/cards.mjs' }), /portable/);
    assert.throws(() => portableDebugConfig({ ...frozen.debug, preset: { cards: ['other.invalid'] } }), /preset/);
    await fs.mkdir(path.join(app, 'xrb-debug')); await fs.writeFile(path.join(app, 'xrb-debug/cards.mjs'), 'collision');
    await assert.rejects(stagePackagerInputs({ ...options, debug }, path.join(root, 'collision')), /collides/);
    await assert.rejects(stagePackagerInputs(options, path.join(root, 'none-collision')), /disagree/);
  } finally { await tools.close(); await fs.rm(root, { recursive: true, force: true }); }
});
