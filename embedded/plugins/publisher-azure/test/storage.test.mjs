import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlobStorage, parseList, Conflict } from '../src/storage.mjs';
import { BLOB } from './fakes.mjs';

const account = { tokens: 0, async token(resource) { assert.equal(resource, 'https://storage.azure.com/'); this.tokens++; return 'storage-token'; } };
function blobApi(handler) {
  const seen = [];
  const fetch = async (url, init) => { const u = new URL(url); seen.push({ method: init.method, path: decodeURIComponent(u.pathname), query: u.search, headers: init.headers }); return handler(u, init); };
  return { seen, storage: createBlobStorage({ endpoint: `${BLOB}/`, account, fetch }) };
}

test('list follows pages and reads sizes, entity tags and digests', async () => {
  const pages = {
    '': '<EnumerationResults><Blobs><Blob><Name>apps/a &amp; b/index.html</Name><Properties><Content-Length>5</Content-Length><Etag>0x1</Etag><Content-MD5>q83vEjRWeJA=</Content-MD5></Properties></Blob></Blobs><NextMarker>m2</NextMarker></EnumerationResults>',
    m2: '<EnumerationResults><Blobs><Blob><Name>apps/x.js</Name><Properties><Content-Length>7</Content-Length><Etag>0x2</Etag><Content-MD5 /></Properties></Blob></Blobs><NextMarker /></EnumerationResults>',
  };
  const { storage, seen } = blobApi((u) => new Response(pages[u.searchParams.get('marker') ?? ''], { status: 200 }));
  assert.deepEqual(await storage.list('apps/'), [
    { name: 'apps/a & b/index.html', size: 5, etag: '0x1', md5: 'q83vEjRWeJA=' },
    { name: 'apps/x.js', size: 7, etag: '0x2', md5: null }]);
  assert.equal(seen[0].path, '/$web');
  assert.match(seen[0].query, /restype=container&comp=list&prefix=apps%2F/);
  assert.equal(seen[0].headers.authorization, 'Bearer storage-token');
  assert.equal(parseList('<x/>').blobs.length, 0);
});

test('writes carry content type, caching, preconditions and the lease; a lost precondition is a Conflict', async () => {
  const { storage, seen } = blobApi((u, init) => init.headers['if-match'] === '"old"' ? new Response('', { status: 412 }) : new Response('', { status: 201, headers: { etag: '"new"' } }));
  assert.equal(await storage.put('apps/a b/index.html', Buffer.from('hi'), { contentType: 'text/html; charset=utf-8', cacheControl: 'no-cache', ifMatch: '"cur"', leaseId: 'L' }), '"new"');
  const h = seen[0].headers;
  assert.equal(seen[0].path, '/$web/apps/a b/index.html');
  assert.equal(h['x-ms-blob-type'], 'BlockBlob');
  assert.equal(h['x-ms-blob-content-type'], 'text/html; charset=utf-8');
  assert.equal(h['x-ms-blob-cache-control'], 'no-cache');
  assert.equal(h['if-match'], '"cur"');
  assert.equal(h['x-ms-lease-id'], 'L');
  await assert.rejects(storage.put('xrb/inventory.json', Buffer.from('{}'), { ifMatch: '"old"' }), (e) => e instanceof Conflict);
});

test('leases: a held lease reads as null (never broken), copy keeps type and caching, delete ignores missing, 403 names the role', async () => {
  const actions = [];
  const { storage } = blobApi((u, init) => {
    if (u.search === '?comp=lease') { actions.push(init.headers['x-ms-lease-action']); return init.headers['x-ms-lease-action'] === 'acquire' ? new Response('', { status: 409 }) : new Response('', { status: 200 }); }
    if (init.method === 'GET' && u.pathname.endsWith('/denied')) return new Response('<Error><Code>AuthorizationPermissionMismatch</Code></Error>', { status: 403 });
    if (init.method === 'GET') return new Response('bytes', { status: 200, headers: { 'content-type': 'model/gltf-binary', 'cache-control': 'public, max-age=300', etag: '"e"' } });
    if (init.method === 'DELETE') return new Response('', { status: 404 });
    return new Response('', { status: 201, headers: { etag: `"${init.headers['x-ms-blob-content-type']}|${init.headers['x-ms-blob-cache-control']}"` } });
  });
  assert.equal(await storage.acquireLease('xrb/inventory.json', 60), null);
  assert.ok(!actions.includes('break'));
  assert.equal(await storage.copy('releases/a/m.glb', 'apps/x/m.glb'), '"model/gltf-binary|public, max-age=300"');
  await storage.delete('apps/x/gone.js');
  await assert.rejects(storage.get('denied'), /Storage Blob Data Contributor/);
});
