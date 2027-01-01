import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { fetchVerified, RUNTIME_FILES, RUNTIME_HOST } from '../src/model/runtime.ts';

// The runtime is fetched when the model loads; a file that is not the tested release must be refused, never run.
const served = (bytes, status = 200) => async () => new Response(bytes, { status });
const fileFor = bytes => ({ path: '@huggingface/transformers@4.4.0/dist/transformers.web.min.js', sha256: crypto.createHash('sha256').update(bytes).digest('hex') });

test('a runtime file whose bytes match the pinned SHA-256 is returned whole', async () => {
  const bytes = new TextEncoder().encode('export const env = {};');
  assert.deepEqual(new Uint8Array(await fetchVerified(RUNTIME_HOST, fileFor(bytes), served(bytes))), bytes);
});

test('a runtime file with other bytes than the pinned release is refused', async () => {
  const bytes = new TextEncoder().encode('export const env = {};');
  await assert.rejects(fetchVerified(RUNTIME_HOST, fileFor(bytes), served(new TextEncoder().encode('export const env = { evil: 1 };'))), /not the release this app was tested with/);
});

test('a runtime file the host does not have is an error that names the file', async () => {
  const bytes = new TextEncoder().encode('x');
  await assert.rejects(fetchVerified(RUNTIME_HOST, fileFor(bytes), served('', 404)), /transformers\.web\.min\.js could not be fetched \(404\)/);
});

test('the four pinned runtime files name exact releases and full SHA-256 digests', () => {
  for (const file of Object.values(RUNTIME_FILES)) {
    assert.match(file.path, /@\d+\.\d+\.\d+\/dist\//, `${file.path} names an exact version`);
    assert.match(file.sha256, /^[0-9a-f]{64}$/);
  }
});
