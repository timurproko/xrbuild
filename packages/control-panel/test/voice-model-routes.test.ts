import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServer } from 'node:http';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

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
  const data = await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/test/speech/clips/en-color-blue.wav'));
  const url = 'https://huggingface.co/test/recorded-english';
  const file = { id: 'recorded-english', url, path: 'speech-models/en-color-blue.wav', size: 61518,
    sha256: '5bc09bf170d94138bb20cefd6b2bef8da91d24085ba4f7e789f0d38a62c41086', license: 'fixture' };
  const present = { ...file, id: 'existing-recording', path: 'speech-models/existing.wav' };
  await fs.writeFile(path.join(f.core, 'embedded/projects/core/voice-assistant/voice-files.json'), JSON.stringify({ version: 1, files: [present, file] }));
  const existing = path.join(f.workspace, 'models/voice-assistant', present.path);
  await fs.mkdir(path.dirname(existing), { recursive: true });
  await fs.writeFile(existing, data);
  const status = await f.request('GET', `${f.route}/voice-models`);
  assert.equal(status.json.termsAccepted, false);
  assert.equal(status.json.size, 123036);
  assert.equal(status.json.missingSize, 61518);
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
    assert.equal(result.json.error, "Voice models for launcher are not on this PC. Download them in the App card's Models row.");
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
