// One native-only tracker: a managed Browser run and a web publication both go out with Hand off and say so once.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { mutateHandPresets, readHandPresetsState } from '../src/hands-presets-state.ts';
import { readProject } from '../src/projects.ts';
import { writeBuildReceipt } from '../src/publication.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { runOperationFixture } from './run-operation.fixture.ts';

const reason = /does not run in the browser/;
async function fixture(t: TestContext) {
  const f = await runOperationFixture(t), dir = path.join(f.workspace, 'projects/unsorted/page'), file = path.join(dir, 'xrb-project.json');
  await fs.writeFile(file, JSON.stringify({ ...JSON.parse(await fs.readFile(file, 'utf8')), inputs: ['mouse', 'hand'], plugins: { headset: { embed: 'false' } }, publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'page' } }));
  await writeBuildReceipt(f.workspace, 'page', (await readProject(dir, 'page', 'unsorted'))!.manifestMtimeMs, path.join(dir, 'dist'));
  const served: Array<{ html: string; files: string[]; publication: any }> = [];
  const publish = async (input: any) => { served.push({ html: await fs.readFile(path.join(input.app, 'index.html'), 'utf8'), files: (await fs.readdir(input.app, { recursive: true })).sort(), publication: input.publication }); return { url: 'https://example.test/apps/page/', releaseId: 'rel-1', version: input.version }; };
  const use = (versioned: boolean) => { f.panel.publishers = { found: [{ dir, publisher: { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [], status: async () => ({ state: 'unpublished' }), publish, unpublish: async () => ({}),
    ...(versioned ? { releases: { catalog: async () => ({ revision: 'r1', releases: [] }), publish, activate: async () => ({}), delete: async () => ({}) } } : {}) } }], problems: [] }; };
  f.panel.packagers = { found: [{ dir, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' }, packager: { name: 'headset', label: 'Headset', target: 'webxr', identityFields: [], validate: () => [], build: async () => ({}) } }], problems: [] };
  const publishPage = async (versioned: boolean) => {
    use(versioned);
    const reply = await f.client.act('page', 'publish', versioned ? { version: '0.1.0', expectedRevision: 'r1' } : {}); assert.equal(reply.status, 202, JSON.stringify(reply.json));
    const job = await f.done(reply.json.id); assert.equal(job.state, 'done', job.error); return { ...served.at(-1)!, job };
  };
  use(false);
  return { ...f, file, served, publishPage };
}

// Asked for: Run hides Hands where it cannot run, "so i will not have this modal eather": Play starts without it.
test('the same native-only tracker runs a Browser preview and a publication with Hand off, once in each log', async t => {
  const f = await fixture(t), native = await f.tracker('Tracker', 'simulated', .8);
  await f.client.choose('page', { general: { inputs: ['mouse', 'hand'] }, hands: { presetId: native } });
  const before = await fs.readFile(f.file), saved = await f.client.view('page');
  const preview = await f.client.act('page', 'preview', { mode: 'built', token: 'preview-token-1234567890' });
  assert.equal(preview.status, 200, JSON.stringify(preview.json));
  assert.equal(f.opened.length, 1); assert.equal(f.panel.previewProjection.handPolicy, 'off');
  assert.deepEqual(f.panel.runner.logLines().filter((line: string) => reason.test(line)), ['[panel] Hands: Synthetic hands does not run in the browser; running without hand input.']);
  f.idle();
  for (const versioned of [false, true]) {
    const page = await f.publishPage(versioned);
    assert.match(page.html, /__APP_HAND_POLICY__="off"/); assert.doesNotMatch(page.html, /webxr|"sizeFactor":0\.8/i);
    assert.deepEqual(page.files.filter(file => file !== 'app-icon.png'), ['index.html'], 'no native worker, profile runtime or overlay is staged');
    assert.equal(page.job.lines.filter((line: string) => reason.test(line)).length, 1);
    assert.deepEqual(page.publication, { id: '11111111-1111-4111-8111-111111111111', slug: 'page' });
  }
  assert.equal(f.started.length, 0);
  assert.deepEqual((await f.client.view('page')).values, saved.values); assert.deepEqual(await fs.readFile(f.file), before);
});

test('a tracker that runs in the browser stays on in both', async t => {
  const f = await fixture(t), web = await f.tracker('Web', 'webxr', 1.2);
  await f.client.choose('page', { general: { inputs: ['hand'] }, hands: { presetId: web } });
  const page = await f.publishPage(false);
  assert.match(page.html, /__APP_HAND_POLICY__="webxr"/); assert.match(page.html, /"sizeFactor":1\.2/); assert.equal(page.job.lines.some((line: string) => reason.test(line)), false);
  assert.equal((await f.client.act('page', 'preview', { mode: 'built', token: 'preview-token-1234567890' })).status, 200); assert.equal(f.opened.length, 1);
});

// A missing tracker is no transport mismatch: Run hides Hands for it too, so a run goes without it, but a publication refuses.
test('a missing tracker runs a Browser or Desktop app with Hand off but does not publish; a Hands preset that is gone does neither', async t => {
  const f = await fixture(t), native = await f.tracker('Tracker', 'simulated', .8);
  await f.client.choose('page', { general: { inputs: ['hand'] }, hands: { presetId: native } });
  await f.client.choose('desk', { general: { inputs: ['mouse', 'hand'] }, hands: { presetId: native } });
  f.trackers.native = false;
  assert.equal((await f.client.act('page', 'publish', {})).status, 409, 'publish');
  const preview = await f.client.act('page', 'preview', { mode: 'built', token: 'preview-token-1234567890' });
  assert.equal(preview.status, 200, JSON.stringify(preview.json)); assert.equal(f.panel.previewProjection.handPolicy, 'off');
  assert.equal(f.panel.runner.logLines().filter((line: string) => /^\[panel\] Hands: .+; running without hand input\.$/.test(line)).length, 1);
  f.idle();
  const run = await f.client.act('desk', 'run', { mode: 'built' });
  assert.equal(run.status, 200, JSON.stringify(run.json));
  assert.equal(f.started.at(-1)!.request.handPolicy, 'off');
  assert.equal(f.started.at(-1)!.request.notices.filter((line: string) => /^Hands: .+; running without hand input\.$/.test(line)).length, 1);
  f.idle();
  f.trackers.native = true;
  await mutateHandPresets(f.core, f.workspace, 'delete', native, { revision: (await readHandPresetsState(f.core, f.workspace)).revision });
  for (const action of ['publish', 'preview']) { const refused = await f.client.act('page', action, action === 'preview' ? { mode: 'built', token: 'preview-token-1234567890' } : {}); assert.equal(refused.status, 409, action); assert.match(refused.json.error, /deleted/); }
  assert.deepEqual([f.served, f.opened.length], [[], 1], 'only the first preview opened'); assert.equal((await f.client.view('page')).values.hands.presetId, native, 'the choice stays');
});

test('a Headset page uses the headset\'s own hands, not the desktop tracker', async t => {
  const f = await fixture(t); await f.tracker('Tracker', 'simulated', .8);
  await f.client.platform('page', 'headset');
  const page = await f.publishPage(false);
  assert.match(page.html, /__APP_HAND_POLICY__="webxr"/); assert.match(page.html, /__APP_XR_INPUTS__/); assert.equal(page.job.lines.some((line: string) => reason.test(line)), false);
});
