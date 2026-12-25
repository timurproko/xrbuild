import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { connectAppSettings, renderingDocument, type AppSetting } from '@app/runtime';
import { renderDeliveryOptions } from '../ui/shared/models/render-settings.js';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { peFixture } from './pe.fixture.ts';
import { stagePackagerInputs } from '../src/package-staging.ts';
import { stageDesktopPackage } from '@xr-build/desktop-package/testing';
import { prepareDelivery, buildDelivery } from '../src/build-pipeline.ts';
import { handProfile } from '@app/runtime/core';
import { stagedHostConfig } from '../src/host-package-config.ts';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'adapter-staging' });
  const write = async (file: string, value: unknown) => { const target = path.join(root, file); await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return target; };
  for (const file of ['app-host.exe', 'libcef.dll', 'testpages/test.html', 'test-plugins/test.dll', 'host-tests.exe', '.env', '.git/config', 'plugins/unused/unused.dll']) await write(`runtime/${file}`, file);
  await write('app/index.html', '<html>Public app</html>');
  await write('plugin/tracker.dll', peFixture()); await write('plugin/data/model.bin', 'MODEL'); await write('plugin/secret.key', 'DO NOT SHIP');
  await write('plugin/xrb-runtime.json', { version: 1, files: ['tracker.dll', 'data/model.bin'] });
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '' };
  const options = { app: path.join(root, 'app'), runtimeDir: path.join(root, 'runtime'), pluginDirs: { tracker: path.join(root, 'plugin') }, plugins: ['tracker'], selection,
    projectName: 'Fixture', identity: { id: 'fixture', title: 'Fixture', version: '1.0.0' }, config: { ...selection, plugins: {} }, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  return { root, options, write };
}

test('every adapter receives checked selected inputs, and desktop restaging retains explicitly inventoried assets', async t => {
  const f = await fixture(t), staged = await stagePackagerInputs({ ...f.options, originalSource: 'DO NOT FORWARD' } as any, path.join(f.root, 'staged'));
  assert.notEqual(staged.app, f.options.app); assert.notEqual(staged.runtimeDir, f.options.runtimeDir);
  assert.equal((staged as any).originalSource, undefined);
  assert.deepEqual((await fs.readdir(staged.runtimeDir)).sort(), ['app-host.exe', 'libcef.dll']);
  assert.equal(await fs.readFile(path.join(staged.pluginDirs!.tracker, 'data/model.bin'), 'utf8'), 'MODEL');
  await assert.rejects(fs.access(path.join(staged.pluginDirs!.tracker, 'secret.key')));
  const out = path.join(f.root, 'desktop'); await stageDesktopPackage(staged, out);
  assert.equal(await fs.readFile(path.join(out, 'plugins/tracker/data/model.bin'), 'utf8'), 'MODEL');
  await assert.rejects(fs.access(path.join(out, 'plugins/unused')));
});

test('complete config is authoritative, frozen for both target contracts and copied byte-for-byte by Desktop', async t => {
  const f = await fixture(t);
  const profile = handProfile({ offsetMm: { x: 27 }, sizeFactor: 1.2 });
  const config = { ...f.options.config, plugins: { tracker: { quality: 'high', nested: { threshold: .6 } } }, handProfile: profile };
  for (const embed of [true, false]) {
    const options = { ...f.options, config, embed, launchUrl: 'https://example.test/apps/frozen/' };
    const staged = await prepareDelivery(options, path.join(f.root, `complete-${embed}`));
    const original = await stagedHostConfig(staged.stagedTree!, staged.config!);
    assert.deepEqual(original.config.handProfile, profile);
    assert.deepEqual(original.config.plugins, config.plugins);
    assert.ok(Object.isFrozen(staged.config!.plugins.tracker));
    config.plugins.tracker.nested.threshold = .8;
    const folder = path.join(f.root, `desktop-${embed}`);
    await stageDesktopPackage(staged, folder);
    assert.deepEqual(await fs.readFile(path.join(folder, 'app.json')), original.bytes);
    await assert.rejects(stagedHostConfig(staged.stagedTree!, { ...staged.selection, plugins: {} }), /disagrees/);
    config.plugins.tracker.nested.threshold = .6;
    for (const modern of [true, false]) {
      const inspect = (snapshot: typeof config) => {
        assert.deepEqual(snapshot.handProfile, profile);
        assert.deepEqual(snapshot.plugins, config.plugins);
        assert.throws(() => { snapshot.plugins.tracker.nested.threshold = 0; }, TypeError);
      };
      await buildDelivery(modern ? { name: 'modern', needs: { built: true }, async build(o) {
        inspect(o.project.config as typeof config); return { file: '', sizeBytes: 0 };
      } } : { name: 'legacy', async build(o) { inspect(o.config as typeof config); return { file: '', sizeBytes: 0 }; } }, options, path.join(f.root, `target-${embed}-${modern}`));
    }
  }
});

test('embedded Desktop freezes App values; online delivery leaves the published address authoritative', async t => {
  const f = await fixture(t), original = await fs.readFile(path.join(f.options.app, 'index.html'), 'utf8');
  const appSettings = { music: false }, declaration: AppSetting[] = [{ id: 'music', label: 'Music', type: 'toggle', default: true }];
  const launchUrl = 'https://example.test/apps/fixture/';
  for (const embed of [true, false]) {
    const staged = await prepareDelivery({ ...f.options, embed, launchUrl, appSettings }, path.join(f.root, `app-params-${embed}`));
    const entry = await fs.readFile(path.join(staged.app, 'index.html'), 'utf8');
    assert.doesNotMatch(entry, /app-preview-token|app-panel/);
    if (embed) {
      const script = entry.match(/<!--app-settings--><script>(.*?)<\/script>/)![1];
      const stamped = JSON.parse(runInNewContext(`${script}\nJSON.stringify(__APP_SETTINGS__)`));
      const offline = connectAppSettings(declaration, { stamped, href: 'https://app.local/', fetch: async () => { assert.fail('offline polling'); } });
      assert.equal(offline.get('music'), false);
      const out = path.join(f.root, 'desktop-with-app-settings');
      await stageDesktopPackage(staged, out);
      assert.equal(await fs.readFile(path.join(out, 'app/index.html'), 'utf8'), entry);
    } else {
      assert.doesNotMatch(entry, /__APP_SETTINGS__/);
      assert.equal(staged.launchUrl, launchUrl);
      assert.equal(staged.config?.url, launchUrl);
    }
  }
  const headset = await prepareDelivery({ ...f.options, content: 'published', launchUrl, appSettings,
    runtimeDir: '', plugins: [], pluginDirs: undefined, config: undefined }, path.join(f.root, 'published-only'));
  assert.equal(headset.launchUrl, launchUrl);
  assert.doesNotMatch(await fs.readFile(path.join(headset.app, 'index.html'), 'utf8'), /__APP_SETTINGS__/);
  assert.equal(await fs.readFile(path.join(f.options.app, 'index.html'), 'utf8'), original);
});

test('Build and Publish staging leave an authored Render stamp alone without a panel choice', async t => {
  const f = await fixture(t);
  const authored = renderingDocument('<html><head><title>Fixture</title></head></html>', { renderScale: .75 });
  await f.write('app/index.html', authored);
  assert.deepEqual(renderDeliveryOptions({}), {});
  const build = await prepareDelivery({ ...f.options, ...renderDeliveryOptions({}) }, path.join(f.root, 'build-render'));
  assert.equal(await fs.readFile(path.join(build.app, 'index.html'), 'utf8'), authored);
  const publication = { ...f.options, runtimeDir: '', pluginDirs: undefined, plugins: [], config: undefined };
  const publish = await stagePackagerInputs({ ...publication, ...renderDeliveryOptions({}) }, path.join(f.root, 'publish-render'));
  assert.equal(await fs.readFile(path.join(publish.app, 'index.html'), 'utf8'), authored);
  const overridden = await stagePackagerInputs({ ...publication, ...renderDeliveryOptions({ rendering: { renderScale: 1.25 } }) }, path.join(f.root, 'override-render'));
  assert.equal(await fs.readFile(path.join(overridden.app, 'index.html'), 'utf8'), renderingDocument(authored, { renderScale: 1.25 }));
});

test('frozen config metadata uses the exact portable JSON representation, including negative zero', async t => {
  const f = await fixture(t);
  const staged = await prepareDelivery({ ...f.options, config: { ...f.options.config, plugins: { tracker: { gain: -0 } } } }, path.join(f.root, 'json-representation'));
  const checked = await stagedHostConfig(staged.stagedTree!, staged.config!);
  assert.equal(Object.is((checked.config.plugins.tracker as any).gain, -0), false);
  await stageDesktopPackage(staged, path.join(f.root, 'json-package'));
  assert.deepEqual(await fs.readFile(path.join(f.root, 'json-package/app.json')), checked.bytes);
});

test('WebXR adapters get app-only snapshots and static project metadata is explicitly omitted, not shipped', async t => {
  const f = await fixture(t);
  await f.write('app/xrb-project.json', { name: 'Static', kind: 'app', entry: '.' });
  await f.write('app/package.json', { name: 'static', private: true });
  const options = { ...f.options, runtimeDir: '', pluginDirs: {}, plugins: [], config: undefined };
  await assert.rejects(stagePackagerInputs(options, path.join(f.root, 'strict')), /forbidden/);
  const result = await stagePackagerInputs(options, path.join(f.root, 'static'), true);
  assert.equal(result.runtimeDir, ''); assert.equal('pluginDirs' in result, false); assert.equal(result.config, undefined);
  assert.deepEqual(await fs.readdir(result.app), ['index.html']);
  await assert.rejects(stagePackagerInputs({ ...options, plugins: ['tracker'] }, path.join(f.root, 'invalid')), /WebXR/);
  await f.write('app/.env', 'private state');
  await assert.rejects(stagePackagerInputs(options, path.join(f.root, 'unsafe'), true), /forbidden/);
});

test('adapter output aliases, linked destinations and private/machine identities fail before snapshot creation', async t => {
  const f = await fixture(t), folder = path.join(f.root, 'staged');
  for (const identity of [{ ...f.options.identity, signing: 'secret' }, { ...f.options.identity, id: 'C:\\machine\\id' }]) {
    await assert.rejects(stagePackagerInputs({ ...f.options, identity }, folder), /identity/); await assert.rejects(fs.access(folder));
  }
  await assert.rejects(stagePackagerInputs({ ...f.options, out: f.options.app }, folder), /overlap/);
  const external = path.join(f.root, 'external'); await fs.mkdir(external);
  const linked = path.join(f.root, 'linked-out'); await fs.symlink(external, linked, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(stagePackagerInputs({ ...f.options, out: linked }, folder), /unlinked/);
  assert.deepEqual(await fs.readdir(external), []);
});

test('a Desktop package with Embed off carries its Close button choice in the published address it opens', async t => {
  const f = await fixture(t), launchUrl = 'https://example.test/apps/sample/?lang=en';
  for (const closeButton of [true, false]) {
    const staged = await stagePackagerInputs({ ...f.options, embed: false, launchUrl, closeButton } as any, path.join(f.root, `online-${closeButton}`));
    const expected = `https://example.test/apps/sample/?lang=en&app-close-button=${closeButton ? 1 : 0}`;
    assert.equal(staged.launchUrl, expected, 'the package opens the address with the choice');
    assert.equal((staged as any).config.url, expected, 'the frozen configuration holds the same address');
    const out = path.join(f.root, `desktop-online-${closeButton}`); await stageDesktopPackage(staged, out);
    await assert.rejects(fs.access(path.join(out, 'app')), 'Embed off ships no local page, so its stamp could not carry the choice');
  }
  const unset = await stagePackagerInputs({ ...f.options, embed: false, launchUrl } as any, path.join(f.root, 'online-unset'));
  assert.equal(unset.launchUrl, launchUrl, 'never switched: the published page decides');
});
