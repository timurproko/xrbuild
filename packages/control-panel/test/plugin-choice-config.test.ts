import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { PluginServices } from '../src/features/plugins/service.ts';
import type { NativeProviders, PluginsHost } from '../src/features/plugins/contracts.ts';
import { MAX_CONFIG_CHOICES, normalizeConfigChoices, writeUserPluginConfig } from '../src/plugin-config.ts';
import { effectiveSettings, pluginMeta, validateSettings } from '../src/plugin-manager.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

async function workspace(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'plugin-choice' });
  await fs.mkdir(path.join(root, 'projects'), { recursive: true });
  return root;
}
/** The host the plugin services read from: no jobs, no busy holds and no extensions, so discovery and choices run alone. */
function fakeHost(root: string): PluginsHost {
  const idle = () => false;
  return {
    repo: REPO, workspace: root, events: { emit() {} },
    activeJobs: () => [], startJob: () => { throw new Error('this test starts no job'); },
    pluginDirs: async () => ({}), nativeProvidersSeam: () => undefined,
    disposing: idle, restartPreparing: idle, restartPending: idle, savingHands: idle, preparingRebuild: idle,
    preparingNativeRun: idle, preparingPreview: idle, handsBusy: idle, runnerBusy: idle, maintainingCache: idle,
    changingPlugins: idle, setChangingPlugins() {}, pluginConsumers: () => 0, enterPluginConsumer: () => () => {},
    settingsWritesBusy: idle, captureOwner: () => null, refuseCaptureConflict() {}, refuseRestartFileWrite() {},
    withRestartFileWrite: work => work(() => {}), markWarmActivity() {}, extensionsBusy: idle,
    extensions: { has: () => false, needsRestart: () => false, invalidate: async () => {}, refresh: async () => {} },
    publishing: { statusReads: () => [], clearStatuses() {} }, clearFreshness() {}, clearHeadsetStatus() {},
    settingInUse: () => null, nativeProviders: async () => ({}) as NativeProviders,
  };
}
async function meta(root: string, id: string, config: unknown, extra: Record<string, unknown> = {}) {
  const dir = path.join(root, 'plugins', id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: id, type: 'publisher', version: '0.1.0', config, ...extra }));
  return dir;
}
const CONFIG = [
  { key: 'subscription', label: 'Subscription', type: 'choice' },
  { key: 'account', label: 'Storage account', type: 'choice', dependsOn: ['subscription'] },
];

test('choice config fields accept dependsOn naming other config fields, and only in config', async t => {
  const root = await workspace(t);
  await meta(root, 'good', CONFIG);
  const fields = (await pluginMeta(root, 'good')).config!;
  assert.deepEqual(fields.map(field => [field.key, field.type, field.dependsOn]), [['subscription', 'choice', undefined], ['account', 'choice', ['subscription']]]);
  const refused: Array<[string, unknown, Record<string, unknown>?, RegExp?]> = [
    ['unknown-dep', [{ key: 'a', label: 'A', type: 'choice', dependsOn: ['missing'] }], undefined, /dependsOn names no field missing/],
    ['self-dep', [{ key: 'a', label: 'A', type: 'choice', dependsOn: ['a'] }], undefined, /invalid dependsOn/],
    ['text-dep', [{ key: 'a', label: 'A', type: 'text', dependsOn: [] }], undefined, /invalid dependsOn/],
    ['cycle', [{ key: 'a', label: 'A', type: 'choice', dependsOn: ['b'] }, { key: 'b', label: 'B', type: 'choice', dependsOn: ['a'] }], undefined, /must not form a cycle/],
    ['runtime-choice', undefined, { settings: [{ key: 'a', label: 'A', type: 'choice' }] }, /choice fields are config only/],
  ];
  for (const [id, config, extra, pattern] of refused) {
    await meta(root, id, config, extra);
    await assert.rejects(pluginMeta(root, id), pattern, id);
  }
});

test('saved choice values are bounded single-line text; a value no longer offered still loads', () => {
  assert.deepEqual(validateSettings(CONFIG as never, { subscription: '0000-sub', account: '' }), { subscription: '0000-sub', account: '' });
  assert.throws(() => validateSettings(CONFIG as never, { subscription: 'a\nb' }), /invalid setting subscription/);
  assert.throws(() => validateSettings(CONFIG as never, { subscription: 7 }), /invalid setting subscription/);
  assert.deepEqual(effectiveSettings(CONFIG as never, { account: 'gone-account' }), { account: 'gone-account' });
});

test('plugin options are validated and capped before a page sees them', () => {
  assert.deepEqual(normalizeConfigChoices({ options: [{ value: 's1', label: 'XR Demos', detail: 'Contoso' }] }), { options: [{ value: 's1', label: 'XR Demos', detail: 'Contoso' }] });
  assert.deepEqual(normalizeConfigChoices({ options: [], problem: 'Sign in to list subscriptions.' }), { options: [], problem: 'Sign in to list subscriptions.' });
  const invalid = { options: [], problem: 'The plugin returned invalid options.' };
  assert.deepEqual(normalizeConfigChoices({ options: [{ value: 's1', label: 'A' }, { value: 's1', label: 'B' }] }), invalid, 'duplicates');
  assert.deepEqual(normalizeConfigChoices({ options: [{ value: 's1', label: '<b>\n' }] }), invalid, 'control characters');
  assert.deepEqual(normalizeConfigChoices({ options: [{ value: 's1', label: 'A', html: '<b>' }] }), invalid, 'unknown keys');
  assert.deepEqual(normalizeConfigChoices({ options: Array.from({ length: MAX_CONFIG_CHOICES + 1 }, (_, i) => ({ value: `v${i}`, label: `V${i}` })) }), invalid, 'more than 200');
  assert.equal(normalizeConfigChoices({ options: Array.from({ length: MAX_CONFIG_CHOICES }, (_, i) => ({ value: `v${i}`, label: `V${i}` })) }).options.length, MAX_CONFIG_CHOICES);
  assert.deepEqual(normalizeConfigChoices('nope'), invalid);
});

test('the panel serves a plugin\'s options for the given dependency values and refuses an unoffered value on save', async t => {
  const root = await workspace(t);
  const dir = await meta(root, 'chooser', CONFIG);
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'chooser', xrBuild: { publisher: './p.mjs' } }));
  await fs.writeFile(path.join(dir, 'p.mjs'), `
export function createPublisher(context) { return { name: 'chooser', origin: 'https://site.example', validate() { return []; }, async status() { return { state: 'unpublished', selectedUrl: '' }; }, async publish() { return {}; }, async unpublish() { return {}; } }; }
export async function configChoices(context, key, values) {
  if (!context.plugin || !context.workspace) throw new Error('no context');
  if (key === 'subscription') return { options: [{ value: 's1', label: 'XR Demos' }, { value: 's2', label: 'Other' }] };
  if (key === 'account') return values.subscription === 's1' ? { options: [{ value: 'xrdemoapps', label: 'xrdemoapps', detail: 'West Europe' }] } : { options: [], problem: 'No storage accounts in this subscription.' };
  return { options: [{ value: 'x', label: 'x' }, { value: 'x', label: 'y' }] };
}`);
  const services = new PluginServices(fakeHost(root));
  await services.loadPublishers();
  const key = services.publishers.found.find(item => item.publisher.name === 'chooser')!.plugin!.key;
  const fields = (await pluginMeta(root, 'chooser')).config!;
  assert.deepEqual(await services.pluginConfigChoices(key, fields, 'subscription', {}), { options: [{ value: 's1', label: 'XR Demos' }, { value: 's2', label: 'Other' }] });
  assert.deepEqual(await services.pluginConfigChoices(key, fields, 'account', { subscription: 's1' }), { options: [{ value: 'xrdemoapps', label: 'xrdemoapps', detail: 'West Europe' }] });
  assert.deepEqual(await services.pluginConfigChoices(key, fields, 'account', { subscription: 's2', unrelated: 'ignored' }), { options: [], problem: 'No storage accounts in this subscription.' });
  await assert.rejects(services.pluginConfigChoices(key, fields, 'nope', {}), /key must name a choice field/);
  await assert.rejects(services.pluginConfigChoices(key, fields, 'account', { subscription: 'a\nb' }), /valid configuration values/);
  const check = (changes: Record<string, unknown>) => services.checkChoiceValues({ key, id: 'chooser' }, fields, changes, 'absent');
  await check({ subscription: 's1', account: 'xrdemoapps' });
  await check({ subscription: '', account: '' });
  await assert.rejects(check({ subscription: 's1', account: 'someone-else' }), /Storage account: choose one of the offered options/);
  await assert.rejects(check({ subscription: 's9' }), /Subscription: choose one of the offered options/);
  // A saved value the plugin no longer offers is kept when it is not changed.
  await writeUserPluginConfig(root, 'chooser', fields, { subscription: 's1', account: 'gone' }, 'absent');
  const saved = await (await import('../src/plugin-config.ts')).readUserPluginConfigState(root, 'chooser', fields);
  await services.checkChoiceValues({ key, id: 'chooser' }, fields, { subscription: 's1', account: 'gone' }, saved.revision);

  // The same options over HTTP, with the plugin's key percent-encoded as the page sends it.
  const { createServer } = await import('../src/server.ts'), { freePort } = await import('../src/host-runner.ts');
  const port = await freePort(), app = createServer({ repo: REPO, workspace: root, port });
  onTeardown(t, () => app.close());
  // The server's panel loads its plugin services as the panel does at start, before the first request reads them.
  await app.panel.plugins.refreshPluginServices();
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  const choices = (body: unknown) => fetch(`http://127.0.0.1:${port}/api/plugins/manage/${encodeURIComponent(key)}/config/choices`, {
    method: 'POST', headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  const offered = await choices({ key: 'subscription', values: {} });
  assert.equal(offered.status, 200);
  assert.deepEqual(await offered.json(), { options: [{ value: 's1', label: 'XR Demos' }, { value: 's2', label: 'Other' }] });
  const unrelated = await choices({ key: 'account', values: { subscription: 's2', unrelated: 'ignored' } });
  assert.equal(unrelated.status, 200);
  assert.deepEqual(await unrelated.json(), { options: [], problem: 'No storage accounts in this subscription.' });
});

// Intent: XR2-979 FFmpeg plan, Recorder "Video format": the panel answers a plugin's choice field itself when the core owns its
// options (the display host's GPU probe), so the setting works with no publisher, and a refused field is still refused.
test('a choice field whose options the core owns is answered by the core, with no publisher', async t => {
  const root = await workspace(t);
  const host = { ...fakeHost(root), coreConfigChoices: (plugin: string, key: string) => plugin === 'bundled:hand-recorder' && key === 'videoFormat' ? Promise.resolve({ options: [{ value: 'h264', label: 'MP4 · H.264', detail: 'Plays everywhere' }] }) : null };
  const service = new PluginServices(host);
  const fields = [{ key: 'videoFormat', label: 'Video format', type: 'choice' as const, default: 'h264' }];
  assert.deepEqual(await service.pluginConfigChoices('bundled:hand-recorder', fields as never, 'videoFormat', {}), { options: [{ value: 'h264', label: 'MP4 · H.264', detail: 'Plays everywhere' }] });
  assert.match((await service.pluginConfigChoices('other', fields as never, 'videoFormat', {})).problem ?? '', /Turn the plugin on/);
});
