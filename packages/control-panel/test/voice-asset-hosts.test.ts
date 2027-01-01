import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

const runtime = import.meta.resolve('@app/runtime/core');
const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
  return specifier === '@app/runtime/core' ? { url: runtime, shortCircuit: true } : nextResolve(specifier, context);
} });
const { voiceAssetHosts } = await import('../../../embedded/projects/core/voice-assistant/src/asset-hosts.ts');
hooks.deregister();

test('approved model store uses the active managed preview scope and leaves public pages on public hosts', () => {
  const preview = new URL('http://127.0.0.1:53193/preview/bundled/voice-assistant/');
  preview.searchParams.set('app-panel', 'http://127.0.0.1:53193/');
  preview.searchParams.set('app-project', 'bundled:voice-assistant');
  preview.searchParams.set('app-preview-token', 'preview-token');
  preview.searchParams.set('app-preview-session', 'preview-session');
  preview.searchParams.set('app-preview-route', '/preview/bundled/voice-assistant/');
  const hosts = voiceAssetHosts(preview.href, null);
  assert.ok(hosts);
  const url = new URL(hosts.commands);
  const scope = new URLSearchParams(Buffer.from(url.pathname.split('/')[3], 'base64url').toString('utf8'));
  assert.equal(scope.get('project'), 'bundled:voice-assistant');
  assert.equal(scope.get('token'), 'preview-token');
  assert.ok(url.pathname.endsWith('/commands-model/'));
  assert.ok(hosts.speechModels.endsWith('/speech-models/'));
  assert.equal(voiceAssetHosts('https://example.org/voice-assistant/', null), null);
});
