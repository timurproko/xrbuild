import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { GEMMA_TERMS_VERSION } from '../ui/shared/models/voice-terms.ts';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { voiceFiles, voiceServedPath } from '../src/voice-model-store.ts';
import { pinnedVoicePathReview } from '../src/delivery-gates.ts';

test('pinned voice runtimes keep their exact package-delivery reviews', async () => {
  const files = await voiceFiles(REPO);
  for (const id of ['commands-graph', 'transformers', 'onnx-webgpu', 'onnx-wasm-factory', 'onnx-wasm']) {
    const file = files.find(item => item.id === id);
    assert.ok(file);
    assert.ok(pinnedVoicePathReview(`app/voice-assets/${voiceServedPath(file)}`, file.sha256), `Missing exact delivery review for ${id}`);
  }
});

test('the accepted Gemma terms version matches the packaged terms', async () => {
  const text = await fs.readFile(path.join(REPO, 'embedded/projects/core/voice-assistant/licenses/GEMMA-TERMS.md'), 'utf8');
  const match = text.match(/^Last modified: ([A-Za-z]+ \d{1,2}, \d{4})$/m);
  assert.ok(match, 'Packaged terms must name their revision');
  assert.equal(new Date(`${match[1]} UTC`).toISOString().slice(0, 10), GEMMA_TERMS_VERSION);
});
