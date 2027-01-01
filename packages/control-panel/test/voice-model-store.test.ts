import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { downloadVoiceFiles, missingVoiceFiles, requireVoiceFiles, selectVoiceFiles, voiceFiles, voiceStoreRoot, type VoiceFile } from '../src/voice-model-store.ts';

const core = fileURLToPath(new URL('../../../', import.meta.url));
const clip = fileURLToPath(new URL('../../../embedded/projects/core/voice-assistant/test/speech/clips/en-color-blue.wav', import.meta.url));
const recording: VoiceFile = {
  id: 'recorded-english', url: 'https://huggingface.co/recorded-english', path: 'speech-models/en-color-blue.wav',
  sha256: '5bc09bf170d94138bb20cefd6b2bef8da91d24085ba4f7e789f0d38a62c41086', size: 61518, license: 'fixture',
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
  const data = await fs.readFile(clip);
  assert.deepEqual((await missingVoiceFiles(core, workspace, [recording])).map(file => file.id), ['recorded-english']);
  await downloadVoiceFiles(core, workspace, [recording], { fetcher: async () => new Response(data) });
  assert.deepEqual(await missingVoiceFiles(core, workspace, [recording]), []);
  const stored = path.join(voiceStoreRoot(workspace), ...recording.path.split('/'));
  const changed = Buffer.from(data); changed[changed.length - 1] ^= 0xff;
  await fs.writeFile(stored, changed);
  assert.deepEqual((await missingVoiceFiles(core, workspace, [recording])).map(file => file.id), ['recorded-english']);
  await assert.rejects(requireVoiceFiles(core, workspace, [recording]), /Download voice models in the App card's Models row before continuing: speech-models\/en-color-blue\.wav/);
});

test('approved download cancellation never publishes partial files', async t => {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'voice-cancel' }));
  const data = await fs.readFile(clip), controller = new AbortController();
  await assert.rejects(downloadVoiceFiles(core, workspace, [recording], {
    signal: controller.signal, fetcher: async () => new Response(data), progress: () => controller.abort(),
  }));
  assert.deepEqual((await missingVoiceFiles(core, workspace, [recording])).map(file => file.id), ['recorded-english']);
  assert.deepEqual(await fs.readdir(path.join(voiceStoreRoot(workspace), 'speech-models')), []);
});
