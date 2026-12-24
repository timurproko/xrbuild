// Intent: review finding R27 - the panel's tests must never read the real Credential Manager; only a consented live check may.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultCredentialBackend } from '../src/stores/credential-manager.mjs';

const realBackend = () => { throw new Error('the real Credential Manager was requested'); };

test('under the test runner the default backend keeps keys in memory and never asks for the real one', async () => {
  const backend = defaultCredentialBackend({ XRB_TEST_RUN: '1', XRB_TEST_ROOT: 'run-root' }, realBackend);
  assert.equal(await backend.get('xr-build/agents/cloudflare-refresh-token'), null);
  await backend.set('xr-build/agents/key/openai', 'sk-test-DISTINCT-7f3a91c2b8e4d6');
  assert.equal(await backend.get('xr-build/agents/key/openai'), 'sk-test-DISTINCT-7f3a91c2b8e4d6');
  await backend.delete('xr-build/agents/key/openai');
  assert.equal(await backend.get('xr-build/agents/key/openai'), null);
});

test('outside the test runner the default backend is the real Credential Manager', () => {
  const real = { marker: 'real' };
  assert.equal(defaultCredentialBackend({}, () => real), real);
  assert.equal(defaultCredentialBackend({ XRB_TEST_RUN: '1' }, () => real), real, 'a run id without a run root is not a managed test run');
});
