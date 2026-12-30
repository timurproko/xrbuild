import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import type { Manifest } from '../src/projects.ts';
import { EventHub } from '../src/http.ts';
import { Panel } from '../src/panel.ts';
import { PublishingService, type PublishingPort } from '../src/features/publishing/index.ts';
import { discoverPublishers, publisherUnconfigured, type Publisher } from '../src/publishers.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function workspace(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'publisher-config' });
  await fs.mkdir(path.join(root, 'projects'), { recursive: true });
  return root;
}
const publisher = (name: string, extra: Partial<Publisher> = {}): Publisher => ({
  name, label: name === 'live' ? 'Live' : 'Production', origin: name === 'live' ? 'https://live.example' : 'https://unconfigured.invalid', routePrefix: 'apps',
  validate: () => [], status: async () => ({ state: 'unpublished', selectedUrl: '' }) as never, publish: async () => ({}) as never, unpublish: async () => ({}) as never, ...extra,
});
const manifest = (name: string) => ({ name: 'App', kind: 'app', target: 'webxr', publication: { enabled: true, publisher: name, id: '00000000-0000-4000-8000-000000000000', slug: 'app' } }) as never;
/** The publishing feature on fake ports: it reads the panel's publishers and the app's manifest, and counts the settings it admits. */
function publishingOn(panel: Panel, app: Manifest, onAdmit: () => void): PublishingService {
  const unused = (): never => { throw new Error('not used by this test'); };
  const port: PublishingPort = {
    instanceId: 'test', repo: REPO, workspace: REPO, events: { emit: () => {} },
    seams: { awaitPublicationStatus: true, publicationStatusMaxAgeMs: 15_000 },
    registry: { publishers: () => panel.publishers, replacePublishers: () => {}, packagers: () => ({ found: [], problems: [] }) },
    pluginsBusy: () => false,
    pluginServices: work => work(),
    jobs: { start: unused },
    projects: { prepare: async p => p, editable: () => app, checkEffective: async () => {}, entryOf: () => REPO },
    delivery: {
      admit: async () => { onAdmit(); return unused(); },
      selection: async () => unused(), withInputs: async () => unused(), ensureBrowserBuild: async () => {},
      recheck: async () => {}, lines: () => [],
    },
    retained: async (_ctx, result) => result,
  };
  return new PublishingService(port);
}

test('configured state defaults to configured and carries a bounded reason', () => {
  assert.equal(publisherUnconfigured(publisher('live')), null);
  assert.equal(publisherUnconfigured(publisher('prod', { configured: true })), null);
  assert.equal(publisherUnconfigured(publisher('prod', { configured: false, configurationProblem: 'Configure production in Settings' })), 'Configure production in Settings');
  assert.equal(publisherUnconfigured(publisher('prod', { configured: false })), 'This publisher is not configured');
});

test('discovery accepts the configured state and rejects malformed values', async t => {
  const w = await workspace(t);
  for (const [name, extra] of [['ok', `configured:false,configurationProblem:'Configure it'`], ['badflag', `configured:'no'`], ['badtext', `configured:false,configurationProblem:'a\nb'`]] as const) {
    const dir = path.join(w, 'plugins', name); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: name, type: 'publisher', version: '0.1.0' }));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name, xrBuild: { publisher: './p.mjs' } }));
    await fs.writeFile(path.join(dir, 'p.mjs'), `export const publisher={name:'${name}',origin:'https://unconfigured.invalid',${extra},validate(){return []},async status(){return {state:'unavailable'}},async publish(){return {}},async unpublish(){return {}}}`);
  }
  const found = await discoverPublishers(w);
  assert.deepEqual(found.found.map(item => item.publisher.name), ['ok']);
  assert.equal(found.problems.length, 2);
});

test('an unconfigured publisher is listed without its placeholder origin and is never offered for publication', async t => {
  const panel = new Panel(REPO, await workspace(t), new EventHub());
  let statusCalls = 0;
  const prod = publisher('prod', { configured: false, configurationProblem: 'Configure production in Settings', status: async () => { statusCalls++; return { state: 'unavailable' } as never; } });
  panel.publishers = { found: [{ publisher: publisher('live'), dir: '' }, { publisher: prod, dir: '', plugin: { key: 'bundled:webxr' } as never }], problems: [] };
  const info = await panel.publicationOf(manifest('prod'));
  assert.equal(info.available, false);
  assert.equal(info.reason, 'Configure production in Settings');
  assert.equal(info.status, null);
  const listed = info.publishers.find(item => item.name === 'prod')!;
  assert.deepEqual({ origin: listed.origin, configured: listed.configured, problem: listed.configurationProblem, module: listed.settingsModule, releases: listed.releases },
    { origin: '', configured: false, problem: 'Configure production in Settings', module: 'bundled:webxr', releases: false });
  assert.equal(info.publishers.find(item => item.name === 'live')!.configured, true);
  assert.deepEqual(Object.keys(await panel.publicationDestinationsOf(manifest('prod'))), ['live']);
  assert.equal(statusCalls, 0, 'a placeholder destination is never asked for status');
  let admitted = 0;
  const app = { id: 'app', manifest: manifest('prod'), dir: REPO } as never;
  const publishing = publishingOn(panel, manifest('prod'), () => { admitted++; });
  await assert.rejects(publishing.preparePublish(app, {}, { settings: {} as never, controllers: null }), /Configure production in Settings/);
  // The Publish route says so before it checks the Run settings the request came with, even outdated ones.
  await assert.rejects(publishing.publish(app, { receipt: { platform: 'desktop', revision: 'outdated' } } as never),
    (error: { message: string; status: number; details?: { configuration?: boolean } }) => /Configure production in Settings/.test(error.message) && error.status === 409 && error.details?.configuration === true);
  assert.equal(admitted, 0, 'no settings were admitted for a destination that is not set up');
});

test('discovery records the runtime setting that enables each publisher', async t => {
  const w = await workspace(t), dir = path.join(w, 'plugins', 'webxr');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'WebXR', type: 'publisher', version: '0.1.0', settings: [{ key: 'production', label: 'Production', type: 'boolean', default: true }] }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ xrBuild: { publishers: [{ module: './p.mjs', setting: 'production' }] } }));
  await fs.writeFile(path.join(dir, 'p.mjs'), `export const publisher={name:'prod',origin:'https://unconfigured.invalid',configured:false,configurationProblem:'Configure it',validate(){return []},async status(){return {state:'unavailable'}},async publish(){return {}},async unpublish(){return {}}}`);
  const found = (await discoverPublishers(w)).found;
  assert.deepEqual(found.map(item => [item.publisher.name, item.setting]), [['prod', 'production']]);
});
