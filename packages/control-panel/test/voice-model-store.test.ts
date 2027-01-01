import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { downloadVoiceFiles, missingVoiceFiles, requireVoiceFiles, selectVoiceFiles, VoiceDownloadError, voiceFailureReason, voiceFiles, voiceStoreRoot, type VoiceFile } from '../src/voice-model-store.ts';

const core = fileURLToPath(new URL('../../../', import.meta.url));
const data = Buffer.from('voice model store test fixture');
const recording: VoiceFile = {
  id: 'recorded-english', url: 'https://huggingface.co/recorded-english', path: 'speech-models/en-color-blue.wav',
  sha256: createHash('sha256').update(data).digest('hex'), size: data.length, license: 'fixture',
};

test('approved Voice Assistant languages select only the shared packs they need', async () => {
  const files = await voiceFiles(core);
  const chosen = selectVoiceFiles(files, ['en', 'uk', 'de']);
  assert.deepEqual(chosen.filter(file => file.languages).map(file => file.id), ['speech-en-ru-uk', 'speech-fr-de']);
  assert.ok(chosen.some(file => file.id === 'commands-weights'));
  assert.ok(chosen.some(file => file.id === 'onnx-wasm'));
  assert.ok(chosen.some(file => file.id === 'speech-wasm'));
});

test('approved model store refuses a changed file and keeps verified downloads', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-model-store' }));
  assert.deepEqual((await missingVoiceFiles(core, workspace, [recording])).map(file => file.id), ['recorded-english']);
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: async () => new Response(data) });
  assert.deepEqual(await missingVoiceFiles(core, workspace, [recording]), []);
  const stored = path.join(voiceStoreRoot(workspace), ...recording.path.split('/'));
  const changed = Buffer.from(data); changed[changed.length - 1] ^= 0xff;
  await fs.writeFile(stored, changed);
  assert.deepEqual((await missingVoiceFiles(core, workspace, [recording])).map(file => file.id), ['recorded-english']);
  await assert.rejects(requireVoiceFiles(core, workspace, [recording], 'Voice Assistant'), /Missing or damaged: speech-models\/en-color-blue\.wav/);
});

test('the review choice uses the prototype refusal on first use and names partial or damaged files', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-refusal' }));
  const second = { ...recording, id: 'recorded-again', path: 'speech-models/en-color-blue-copy.wav' };
  const files = [recording, second];
  const message = "Voice models for Voice Assistant are not on this PC. Download them in the App card's Models row.";
  await assert.rejects(requireVoiceFiles(core, workspace, files, 'Voice Assistant'), (error: Error) => { assert.equal(error.message, message); return true; });
  const stored = path.join(voiceStoreRoot(workspace), ...recording.path.split('/'));
  await fs.mkdir(path.dirname(stored), { recursive: true });
  await fs.writeFile(stored, data);
  await assert.rejects(requireVoiceFiles(core, workspace, files, 'Voice Assistant'), (error: Error) => {
    assert.equal(error.message, "Download voice models in the App card's Models row before continuing. Missing or damaged: speech-models/en-color-blue-copy.wav"); return true;
  });
  await fs.writeFile(stored, 'damaged');
  await assert.rejects(requireVoiceFiles(core, workspace, files, 'Voice Assistant'), (error: Error) => {
    assert.equal(error.message, "Download voice models in the App card's Models row before continuing. Missing or damaged: speech-models/en-color-blue.wav, speech-models/en-color-blue-copy.wav"); return true;
  });
});

test('approved download cancellation never publishes partial files', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-cancel' }));
  const controller = new AbortController();
  await assert.rejects(downloadVoiceFiles(core, workspace, [recording], {
    signal: controller.signal, fetcher: async () => new Response(data), progress: () => controller.abort(),
  }));
  assert.deepEqual((await missingVoiceFiles(core, workspace, [recording])).map(file => file.id), ['recorded-english']);
  assert.deepEqual(await fs.readdir(path.join(voiceStoreRoot(workspace), 'speech-models')), []);
});

const reset = () => new TypeError('fetch failed', { cause: Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' }) });
/** Sends `bytes`, then drops the connection. */
const dropAfter = (bytes: Buffer) => {
  let sent = false;
  return new Response(new ReadableStream({ pull(controller) {
    if (!sent) { sent = true; controller.enqueue(bytes); } else controller.error(new Error('read ECONNRESET'));
  } }, { highWaterMark: 0 }));
};
const rest = (from: number, range = `bytes ${from}-${data.length - 1}/${data.length}`, body = data.subarray(from)) =>
  new Response(body, { status: 206, headers: { 'content-range': range } });
/** Answers each request in turn and records the range it asked for. */
function scripted(...answers: (() => Response)[]) {
  const ranges: (string | null)[] = [];
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    ranges.push(new Headers(init?.headers).get('range'));
    const answer = answers.shift();
    assert.ok(answer, 'no more requests expected');
    return answer();
  }) as typeof fetch;
  return { ranges, fetcher };
}
const storedPath = (workspace: string) => path.join(voiceStoreRoot(workspace), ...recording.path.split('/'));
const folder = (workspace: string) => fs.readdir(path.join(voiceStoreRoot(workspace), 'speech-models'));

test('a connection reset at the start is retried by itself', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-reset-start' }));
  const host = scripted(() => { throw reset(); }, () => new Response(data));
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: host.fetcher, retryDelays: [0] });
  assert.deepEqual(host.ranges, [null, null]);
  assert.deepEqual(await fs.readFile(storedPath(workspace)), data);
  assert.deepEqual(await folder(workspace), ['en-color-blue.wav']);
});

test('a reset in the middle continues from the bytes already received', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-reset-middle' }));
  const host = scripted(() => dropAfter(data.subarray(0, 10)), () => rest(10));
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: host.fetcher, retryDelays: [0] });
  assert.deepEqual(host.ranges, [null, 'bytes=10-']);
  assert.deepEqual(await fs.readFile(storedPath(workspace)), data);
  assert.deepEqual(await folder(workspace), ['en-color-blue.wav']);
});

test('a wrong range answer is not appended and the file starts again', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-wrong-range' }));
  const host = scripted(() => dropAfter(data.subarray(0, 10)), () => rest(10, `bytes 0-${data.length - 1}/${data.length}`, data), () => new Response(data));
  const lines: string[] = [];
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: host.fetcher, retryDelays: [0, 0], log: line => lines.push(line) });
  assert.deepEqual(host.ranges, [null, 'bytes=10-', null]);
  assert.deepEqual(await fs.readFile(storedPath(workspace)), data);
  assert.match(lines[1]!, /from byte 0 \(try 3 of 3\): the host answered bytes 0-29\/30 for bytes 10-$/);
});

test('cancel stops at once while a retry waits and keeps no partial bytes', { timeout: 10_000 }, async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-cancel-retry' }));
  const controller = new AbortController();
  const host = scripted(() => dropAfter(data.subarray(0, 10)));
  const started = Date.now();
  await assert.rejects(downloadVoiceFiles(core, workspace, [recording], {
    signal: controller.signal, fetcher: host.fetcher, retryDelays: [60_000], log: () => controller.abort(),
  }), { name: 'AbortError' });
  assert.ok(Date.now() - started < 5000);
  assert.deepEqual(await folder(workspace), []);
});

test('when retries end the short reason stays and the next download continues from the received bytes', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-retries-end' }));
  const failing = scripted(() => dropAfter(data.subarray(0, 10)), () => { throw reset(); });
  await assert.rejects(downloadVoiceFiles(core, workspace, [recording], { fetcher: failing.fetcher, retryDelays: [0] }), (error: VoiceDownloadError) => {
    assert.ok(error instanceof VoiceDownloadError);
    assert.equal(voiceFailureReason(error), 'Connection failed: read ECONNRESET (2 tries)');
    assert.equal(error.message, 'Could not download speech-models/en-color-blue.wav after 2 tries: read ECONNRESET. Check the connection and press Download again; finished files and received bytes are kept.');
    return true;
  });
  assert.deepEqual(failing.ranges, [null, 'bytes=10-']);
  assert.deepEqual(await missingVoiceFiles(core, workspace, [recording]), [recording]);
  const again = scripted(() => rest(10));
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: again.fetcher, retryDelays: [] });
  assert.deepEqual(again.ranges, ['bytes=10-']);
  assert.deepEqual(await fs.readFile(storedPath(workspace)), data);
  assert.deepEqual(await folder(workspace), ['en-color-blue.wav']);
});

test('a damaged or outdated partial file starts again', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-damaged-partial' }));
  const part = `${storedPath(workspace)}.part`;
  const keepTenBytes = async () => {
    await assert.rejects(downloadVoiceFiles(core, workspace, [recording], { fetcher: scripted(() => dropAfter(data.subarray(0, 10))).fetcher, retryDelays: [] }), VoiceDownloadError);
    assert.deepEqual(await fs.readFile(part), data.subarray(0, 10));
  };
  await keepTenBytes();
  const damaged = Buffer.from(data.subarray(0, 10)); damaged[3] ^= 0xff;
  await fs.writeFile(part, damaged);
  const afterDamage = scripted(() => new Response(data));
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: afterDamage.fetcher });
  assert.deepEqual(afterDamage.ranges, [null]);
  assert.deepEqual(await fs.readFile(storedPath(workspace)), data);
  await fs.rm(storedPath(workspace));
  await keepTenBytes();
  const update = Buffer.from('voice model store test fixture, new version');
  const updated = { ...recording, sha256: createHash('sha256').update(update).digest('hex'), size: update.length };
  const afterUpdate = scripted(() => new Response(update));
  await downloadVoiceFiles(core, workspace, [updated], { fetcher: afterUpdate.fetcher });
  assert.deepEqual(afterUpdate.ranges, [null]);
  assert.deepEqual(await fs.readFile(storedPath(workspace)), update);
  assert.deepEqual(await folder(workspace), ['en-color-blue.wav']);
});
