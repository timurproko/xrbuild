import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publishedMeshAdmission } from '../src/published-mesh-admission.ts';

const identity = { publisher: 'web', id: 'surface-1' };
test('published admission canonicalizes HTTPS but grants only an exact route and stable app identity', () => {
  const a = publishedMeshAdmission('https://EXAMPLE.test:443/apps/surface/?v=1#main', identity);
  assert.equal(a.url, 'https://example.test/apps/surface/?v=1#main');
  assert.equal(a.origin, 'https://example.test'); assert.equal(a.route, '/apps/surface/?v=1#main');
  assert.match(a.appId, /^[a-f0-9]{64}$/); assert.ok(Object.isFrozen(a));
  assert.notEqual(a.appId, publishedMeshAdmission(a.url, { ...identity, id: 'other' }).appId);
  assert.notEqual(a.appId, publishedMeshAdmission(a.url, { ...identity, publisher: 'other' }).appId);
  for (const url of ['https://example.test/apps/other/', 'https://example.test/apps/surface/', 'https://example.test/apps/surface/?v=2#main']) {
    assert.notEqual(publishedMeshAdmission(url, identity).route, a.route);
  }
});
test('published admission rejects credentials, parser ambiguities, unsafe routes and missing identity', () => {
  for (const url of ['', 'http://example.test/a/', 'https://u:p@example.test/a/', 'https://example.test/a/../b/',
    'https://example.test/a/%2e%2e/b/', 'https://example.test/a/%2fother', 'https://example.test/a/%5cother',
    'https://example.test/a/%252e', 'https://example.test/a/%00', 'https://example.test/a/%zz', 'https://example.test/a/\n',
    'https://example.test/a\\other', ' https://example.test/', 'file:///a/', 'https:example.test/a/', 'https://@example.test/a/', 'https://example.test/a/?token=private']) assert.throws(() => publishedMeshAdmission(url, identity), /exact HTTPS/);
  for (const v of [undefined, { publisher: '', id: 'ok' }, { publisher: 'web', id: '../other' }, { ...identity, token: 'secret' }]) {
    assert.throws(() => publishedMeshAdmission('https://example.test/a/', v), /publication identity/);
  }
});
