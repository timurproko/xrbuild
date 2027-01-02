import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { VOICE_CLIP } from './voice-clip.fixture.ts';

async function voiceFixture(t: TestContext, anotherApp = false) {
  const voice = JSON.parse(await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/app.json'), 'utf8'));
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'], scripts: { build: 'build' }, componentLibraries: voice.componentLibraries }, ...(anotherApp ? { plain: { componentLibraries: voice.componentLibraries } } : {}), libraries: { 'voice-assistant': voice.componentLibrary } });
  const catalogue = path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json');
  await fs.mkdir(path.dirname(catalogue), { recursive: true });
  await fs.copyFile(path.join(REPO, 'embedded/projects/core/voice-assistant/voice-files.json'), catalogue);
  const project = await f.get();
  return { ...f, route: `/api/projects/${encodeURIComponent(project.id)}` };
}

test('approved Models row reports selected catalogue sizes and refuses opening a missing store', async t => {
  const f = await voiceFixture(t);
  const status = await f.request('GET', `${f.route}/voice-models`);
  assert.equal(status.status, 200);
  assert.equal(status.json.size, 725340374);
  assert.deepEqual(status.json.files.filter((file: { languages?: string[] }) => file.languages).map((file: { id: string; size: number }) => [file.id, file.size]), [
    ['speech-en-ru-uk', 33400935], ['speech-pl-cs-sk', 31813763], ['speech-fr-de', 32274593],
  ]);
  const opened = await f.request('POST', `${f.route}/voice-models/open-folder`);
  assert.equal(opened.status, 409);
  assert.equal(opened.json.error, 'Download voice models before opening their folder');
});

test('approved download requires acceptance before the loopback fixture is stored', async t => {
  const f = await voiceFixture(t);
  const { data } = VOICE_CLIP;
  const url = 'https://huggingface.co/test/recorded-english';
  const file = { id: 'recorded-english', url, path: 'speech-models/en-color-blue.wav', size: VOICE_CLIP.size,
    sha256: VOICE_CLIP.sha256, license: 'fixture' };
  const present = { ...file, id: 'existing-recording', path: 'speech-models/existing.wav' };
  await fs.writeFile(path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json'), JSON.stringify({ version: 1, files: [present, file] }));
  const existing = path.join(f.workspace, 'models/voice-assistant', present.path);
  await fs.mkdir(path.dirname(existing), { recursive: true });
  await fs.writeFile(existing, data);
  const status = await f.request('GET', `${f.route}/voice-models`);
  assert.equal(status.json.termsAccepted, false);
  assert.equal(status.json.size, 2 * VOICE_CLIP.size);
  assert.equal(status.json.missingSize, VOICE_CLIP.size);
  assert.deepEqual(status.json.missing, ['recorded-english']);
  const host = createServer((_req, res) => res.end(data));
  await new Promise<void>(resolve => host.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve, reject) => host.close(error => error ? reject(error) : resolve())));
  const address = host.address();
  assert.ok(address && typeof address !== 'string');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => originalFetch(input === url ? `http://127.0.0.1:${address.port}/recording` : input, init);
  t.after(() => { globalThis.fetch = originalFetch; });
  const refused = await f.request('POST', `${f.route}/voice-models`, { acceptTerms: false });
  assert.equal(refused.status, 400);
  assert.equal(refused.json.error, 'Accept the Gemma Terms of Use before downloading');
  assert.equal(f.server.panel.jobs.list().some(job => job.kind === 'voice-model-download'), false);
  const accepted = await f.request('POST', `${f.route}/voice-models`, { acceptTerms: true });
  assert.equal(accepted.status, 202);
  const job = f.server.panel.jobs.get(accepted.json.id);
  assert.ok(job);
  assert.equal((await f.server.panel.jobs.wait(job)).state, 'done');
  assert.deepEqual(await fs.readFile(path.join(f.workspace, 'models/voice-assistant', file.path)), data);
  const another = await voiceFixture(t, true);
  another.route = '/api/projects/plain';
  another.server.panel.voiceTermsDirectory = f.server.panel.voiceTermsDirectory;
  await fs.writeFile(path.join(another.core, 'embedded/projects/core/voice-assistant/voice-files.json'), JSON.stringify({ version: 1, files: [file] }));
  assert.equal((await another.request('GET', `${another.route}/voice-models`)).json.termsAccepted, true);
  const repeated = await another.request('POST', `${another.route}/voice-models`, {});
  assert.equal(repeated.status, 202);
  const repeatedJob = another.server.panel.jobs.get(repeated.json.id);
  assert.ok(repeatedJob);
  assert.equal((await another.server.panel.jobs.wait(repeatedJob)).state, 'done');
  assert.deepEqual(await fs.readFile(path.join(another.workspace, 'models/voice-assistant', file.path)), data);
  const differentUser = path.join(another.core, 'different-user');
  another.server.panel.voiceTermsDirectory = differentUser;
  assert.equal((await another.request('POST', `${another.route}/voice-models`, {})).status, 400);
  await fs.mkdir(differentUser, { recursive: true });
  await fs.writeFile(path.join(differentUser, 'voice-model-terms.json'), JSON.stringify({ gemma: '2024-02-21' }));
  assert.equal((await another.request('GET', `${another.route}/voice-models`)).json.termsAccepted, false);
  assert.equal((await another.request('POST', `${another.route}/voice-models`, {})).status, 400);
});

for (const failure of ['fetch', 'stream', 'aggregate-code', 'aggregate-inner'] as const) test(`voice download explains a ${failure} failure and preserves finished files`, async t => {
  const f = await voiceFixture(t);
  const { data } = VOICE_CLIP;
  const file = { id: 'recorded-english', url: 'https://huggingface.co/test/recorded-english', path: 'speech-models/en-color-blue.wav', size: data.length,
    sha256: VOICE_CLIP.sha256, license: 'fixture' };
  const present = { ...file, id: 'finished-recording', path: 'speech-models/finished.wav' };
  await fs.writeFile(path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json'), JSON.stringify({ version: 1, files: [present, file] }));
  const folder = path.join(f.workspace, 'models/voice-assistant/speech-models');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'finished.wav'), data);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (input !== file.url) return originalFetch(input, init);
    if (failure === 'fetch') throw new TypeError('fetch failed', { cause: new Error('DNS unavailable') });
    if (failure.startsWith('aggregate')) {
      const cause = new AggregateError([new Error('connect failed')]);
      if (failure === 'aggregate-code') Object.assign(cause, { code: 'ETIMEDOUT' });
      throw new TypeError('fetch failed', { cause });
    }
    let sent = false;
    return new Response(new ReadableStream({ pull(controller) {
      if (!sent) { sent = true; controller.enqueue(data.subarray(0, 100)); }
      else controller.error(new Error('connection reset'));
    } }, { highWaterMark: 0 }));
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  f.server.panel.voiceRetryDelays = [0];
  const started = await f.request('POST', `${f.route}/voice-models`, { acceptTerms: true });
  assert.equal(started.status, 202);
  const job = f.server.panel.jobs.get(started.json.id); assert.ok(job);
  const result = await f.server.panel.jobs.wait(job);
  assert.equal(result.state, 'failed');
  const cause = { fetch: 'DNS unavailable', stream: 'connection reset', 'aggregate-code': 'ETIMEDOUT', 'aggregate-inner': 'connect failed' }[failure];
  assert.equal(result.error, `Could not download speech-models/en-color-blue.wav after 2 tries: ${cause}. Check the connection and press Download again; finished files and received bytes are kept.`);
  assert.equal((await f.request('GET', `${f.route}/voice-models`)).json.failure, `${failure === 'aggregate-code' ? 'The connection timed out' : 'The connection failed'} (2 tries)`);
  assert.deepEqual(await fs.readdir(folder), failure === 'stream' ? ['en-color-blue.wav.part', 'en-color-blue.wav.part.json', 'finished.wav'] : ['finished.wav']);
  assert.deepEqual(await fs.readFile(path.join(folder, 'finished.wav')), data);
  const ranges: (string | null)[] = [];
  globalThis.fetch = (input, init) => input === file.url ? (ranges.push(new Headers(init?.headers).get('range')), Promise.resolve(new Response(data))) : originalFetch(input, init);
  const retried = await f.request('POST', `${f.route}/voice-models`, {});
  const retryJob = f.server.panel.jobs.get(retried.json.id); assert.ok(retryJob);
  assert.equal((await f.server.panel.jobs.wait(retryJob)).state, 'done');
  assert.deepEqual(ranges, [failure === 'stream' ? 'bytes=100-' : null]);
  assert.equal((await f.request('GET', `${f.route}/voice-models`)).json.failure, null);
  assert.deepEqual(await fs.readdir(folder), ['en-color-blue.wav', 'finished.wav']);
  assert.deepEqual(await fs.readFile(path.join(folder, 'en-color-blue.wav')), data);
});

for (const action of ['preview', 'package'] as const) test(`review choice shows the first-download message for ${action}`, async t => {
  const f = await voiceFixture(t);
  let body: object = {};
  if (action === 'preview') {
    (f.server.panel as any).launchBrowser = async () => { throw new Error('Preview launch is outside this guard check'); };
    const initial = await f.request('GET', `${f.route}/portable-run`);
    assert.equal(initial.status, 200);
    const selected = await f.request('PUT', `${f.route}/active-run-slot`, { platform: 'browser', revision: initial.json.slotRevision });
    assert.equal(selected.status, 200);
    const view = await f.request('GET', `${f.route}/portable-run`);
    assert.equal(view.status, 200);
    body = { mode: 'built', receipt: view.json.receipt };
  } else if (action === 'package') {
    const view = await f.request('GET', `${f.route}/portable-run/build`);
    assert.equal(view.status, 200);
    body = { receipt: view.json.receipt };
  }
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const download = action === 'preview' ? f.server.panel.jobs.start('voice-model-download', 'launcher', 'Download voice models', () => gate) : null;
  f.server.panel.jobs.beforeStart = () => gate;
  try {
    const result = await f.request('POST', `${f.route}/${action}`, body);
    assert.equal(result.status, 409);
    if (action === 'package') assert.equal(result.json.error, "Voice models for launcher are not on this PC. Download them in the App card's Models tab.");
    else {
      // A run waits for the app's required items: downloading is not ready yet, and the page opens their small tab.
      assert.equal(result.json.error, "launcher needs Voice models first. Get it ready in the App card's Models tab.");
      assert.deepEqual(result.json.details, { reason: 'required-items', items: [
        { id: 'voice-models', label: 'Voice models', library: 'bundled:voice-assistant', subtab: 'modelsTab', subtabLabel: 'Models', state: 'in-progress' }] });
    }
  } finally {
    for (const job of f.server.panel.jobs.active()) f.server.panel.jobs.cancel(job.id);
    release();
    if (download) await f.server.panel.jobs.wait(download);
  }
});

for (const action of ['build-web', 'rebuild-app'] as const) test(`approved missing-model guard does not block ${action}`, async t => {
  const f = await voiceFixture(t);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  f.server.panel.jobs.beforeStart = () => gate;
  try {
    const result = await f.request('POST', `${f.route}/${action}`, {});
    assert.equal(result.status, 202);
    assert.equal(result.json.kind, 'web-build');
  } finally {
    for (const job of f.server.panel.jobs.active()) f.server.panel.jobs.cancel(job.id);
    release();
  }
});
