import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GEMMA_TERMS_VERSION } from '../ui/shared/models/voice-terms.ts';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { voiceFiles, voiceServedPath } from '../src/voice-model-store.ts';
import { pinnedVoicePathReview } from '../src/delivery-gates.ts';
import { configureGemmaEnvironment, MODEL_ID, RUNTIME_FILES, RUNTIME_HOST } from '../../../embedded/projects/core/voice-assistant/src/model/runtime.ts';
import { LID, PACKS, SPEECH_MODEL_HOST, SPEECH_RUNTIME_HOST, VAD, WASM } from '../../../embedded/projects/core/voice-assistant/src/speech/assets.ts';

test('approved shared catalogue matches the model and runtime pins used by Voice Assistant', async () => {
  const files = await voiceFiles(REPO);
  const byId = new Map(files.map(file => [file.id, file]));
  const check = (id: string, host: string, prefix: string, pin: { path: string; sha256: string }) => {
    const file = byId.get(id);
    assert.ok(file, `Missing catalogue entry ${id}`);
    assert.equal(file.url, new URL(pin.path, host).href);
    assert.equal(file.path, `${prefix}/${pin.path}`);
    assert.equal(file.sha256, pin.sha256);
  };
  check('transformers', RUNTIME_HOST, 'commands-runtime', RUNTIME_FILES.transformers);
  check('onnx-webgpu', RUNTIME_HOST, 'commands-runtime', RUNTIME_FILES.ort);
  check('onnx-wasm-factory', RUNTIME_HOST, 'commands-runtime', RUNTIME_FILES.wasmFactory);
  check('onnx-wasm', RUNTIME_HOST, 'commands-runtime', RUNTIME_FILES.wasm);
  check('speech-wasm', SPEECH_RUNTIME_HOST, 'speech-runtime', WASM.plain);
  check('speech-wasm-relaxed', SPEECH_RUNTIME_HOST, 'speech-runtime', WASM.relaxed);
  check('speech-vad', SPEECH_MODEL_HOST, 'speech-models', VAD);
  check('speech-lid', SPEECH_MODEL_HOST, 'speech-models', LID);
  for (const id of ['commands-graph', 'transformers', 'onnx-webgpu', 'onnx-wasm-factory', 'onnx-wasm']) {
    const file = byId.get(id);
    assert.ok(file);
    assert.ok(pinnedVoicePathReview(`app/voice-assets/${voiceServedPath(file)}`, file.sha256), `Missing exact delivery review for ${id}`);
  }
  for (const pack of PACKS) {
    check(`speech-${pack.id}`, SPEECH_MODEL_HOST, 'speech-models', pack);
    assert.deepEqual(byId.get(`speech-${pack.id}`)?.languages, pack.languages);
  }
  const commands = files.filter(file => file.path.startsWith('commands/'));
  assert.ok(commands.length);
  for (const file of commands) {
    const url = new URL(file.url);
    assert.equal(url.origin, 'https://huggingface.co');
    assert.match(url.pathname, new RegExp(`^/${MODEL_ID}/resolve/[a-f0-9]{40}/`));
    assert.ok(url.pathname.endsWith(`/${file.path.slice('commands/'.length)}`));
  }
});

test('approved managed model loading does not cache another browser copy', () => {
  const env = { backends: { onnx: { wasm: { wasmPaths: null as unknown } } }, useBrowserCache: true, remoteHost: '' };
  const wasm = { mjs: 'blob:runtime-factory', wasm: 'blob:runtime-wasm' };
  configureGemmaEnvironment(env, { modelHost: 'http://127.0.0.1:53193/api/voice-files/scope/commands-model/', useBrowserCache: false }, wasm);
  assert.equal(env.useBrowserCache, false);
  assert.equal(env.remoteHost, 'http://127.0.0.1:53193/api/voice-files/scope/commands-model/');
  assert.deepEqual(env.backends.onnx.wasm.wasmPaths, wasm);
  const publicEnv = { backends: { onnx: {} }, useBrowserCache: true };
  configureGemmaEnvironment(publicEnv, {}, wasm);
  assert.equal(publicEnv.useBrowserCache, true);
});

test('the accepted Gemma terms version matches the packaged terms', async () => {
  const text = await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/licenses/GEMMA-TERMS.md'), 'utf8');
  const match = text.match(/^Last modified: ([A-Za-z]+ \d{1,2}, \d{4})$/m);
  assert.ok(match, 'Packaged terms must name their revision');
  assert.equal(new Date(`${match[1]} UTC`).toISOString().slice(0, 10), GEMMA_TERMS_VERSION);
});
