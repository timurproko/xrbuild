import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createAzurePublisher, INVENTORY, cacheControl, contentType, normalizeInventory } from '../src/publisher.mjs';
import { memoryStorage, publicSite, WEB } from './fakes.mjs';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

const A = { id: '11111111-1111-4111-8111-111111111111', slug: 'hello' };
const B = { id: '22222222-2222-4222-8222-222222222222', slug: 'other' };
const card = { name: 'Hello', description: 'A cube', icon: { default: true, color: 'blue', shape: 'cube', model: false } };
async function build(t, files) {
  const root = await temporaryDirectory(t, { prefix: 'xrb-azure' });
  for (const [name, body] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true }); await fs.writeFile(path.join(root, name), body); }
  return root;
}
function site(options = {}) {
  const clock = { t: 1_800_000_000_000, now() { return this.t; } };
  const storage = memoryStorage({ clock: { now: () => clock.t } });
  const web = publicSite(storage, WEB, options);
  const publisher = createAzurePublisher({ origin: WEB, routePrefix: 'apps', verifyTimeoutMs: 3000 }, { storage, fetch: web.fetch, now: () => clock.t, sleep: async (ms) => { clock.t += ms; }, lockWaitMs: 10_000 });
  const log = [];
  return { storage, web, publisher, clock, log, o: { log: (l) => log.push(l) } };
}
const names = (storage, prefix) => [...storage.blobs.keys()].filter((n) => n.startsWith(prefix)).sort();
const body = (storage, name) => storage.blobs.get(name)?.body.toString();
const inventory = (storage) => JSON.parse(body(storage, INVENTORY));

test('a first publish serves the app at its owned route and status verifies it publicly', async t => {
  const s = site();
  s.storage.blobs.set('index.html', { body: Buffer.from('site root'), etag: '"x"' });
  const app = await build(t, { 'index.html': '<p>v1</p>', 'assets/app-4f9a2c1b.js': 'js', 'model.glb': 'glb' });
  assert.equal((await s.publisher.status(A)).state, 'unpublished');
  const result = await s.publisher.publish({ app, publication: A, card, ...s.o });
  assert.equal(result.url, `${WEB}/apps/hello/`);
  assert.deepEqual(names(s.storage, 'apps/'), ['apps/hello/assets/app-4f9a2c1b.js', 'apps/hello/index.html', 'apps/hello/model.glb']);
  assert.equal(body(s.storage, 'index.html'), 'site root', 'unrelated files are untouched');
  assert.equal(s.storage.blobs.get('apps/hello/index.html').cacheControl, 'no-cache');
  assert.equal(s.storage.blobs.get('apps/hello/assets/app-4f9a2c1b.js').cacheControl, 'public, max-age=31536000, immutable');
  assert.equal(s.storage.blobs.get('apps/hello/model.glb').contentType, 'model/gltf-binary');
  const status = await s.publisher.status(A);
  assert.equal(status.state, 'published');
  assert.equal(status.deployedUrl, `${WEB}/apps/hello/`);
  const record = inventory(s.storage).publications[0];
  assert.deepEqual(record.card, card, 'the launcher card is served with the live record in the public inventory');
  assert.equal(s.storage.blobs.get(INVENTORY).lease, null, 'the lease is released');
});

test('the entry document is written last and stale files are removed only after verification', async t => {
  const s = site();
  await s.publisher.publish({ app: await build(t, { 'index.html': 'v1', 'old.js': 'old', 'keep.js': 'k1' }), publication: A, ...s.o });
  const order = [];
  const put = s.storage.put;
  s.storage.put = async (name, ...rest) => { if (name.startsWith('apps/')) order.push(name); return put(name, ...rest); };
  await s.publisher.publish({ app: await build(t, { 'index.html': 'v2', 'keep.js': 'k2', 'new.js': 'n' }), publication: A, ...s.o });
  assert.equal(order.at(-1), 'apps/hello/index.html');
  assert.deepEqual(names(s.storage, 'apps/hello/'), ['apps/hello/index.html', 'apps/hello/keep.js', 'apps/hello/new.js']);
  assert.equal(inventory(s.storage).catalogs[0].releases.length, 1, 'an unversioned update replaces the unversioned release');
});

test('a slug owned by another app, unowned files at a route and unsafe builds are refused before any write', async t => {
  const s = site();
  await s.publisher.publish({ app: await build(t, { 'index.html': 'a' }), publication: A, ...s.o });
  const writes = s.storage.writes;
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'b' }), publication: { ...B, slug: 'hello' }, ...s.o }), /belongs to another app/);
  assert.equal((await s.publisher.status({ ...B, slug: 'hello' })).state, 'failed');
  s.storage.blobs.set('apps/other/index.html', { body: Buffer.from('foreign'), etag: '"f"' });
  const before = s.storage.writes;
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'b' }), publication: B, ...s.o }), /no app owns/);
  assert.equal(body(s.storage, 'apps/other/index.html'), 'foreign');
  assert.ok(s.storage.writes - before <= 1 + 1, 'only the archive of the refused build was written and removed');
  assert.deepEqual(names(s.storage, 'releases/' + B.id), [], 'the refused archive is gone');
  for (const files of [{ 'index.html': 'x', '.env': 'SECRET=1' }, { 'index.html': 'x', 'key.pem': 'k' }, { 'index.html': 'x', 'app.js.map': '{}' }, { 'app.js': 'no entry' }]) {
    const w = s.storage.writes;
    await assert.rejects(s.publisher.publish({ app: await build(t, files), publication: B, ...s.o }), /private or excluded|no index.html/);
    assert.equal(s.storage.writes, w, 'nothing is uploaded');
  }
  const linked = await build(t, { 'index.html': 'x' });
  try { await fs.symlink(path.join(linked, 'index.html'), path.join(linked, 'link.html')); } catch { return; }
  await assert.rejects(s.publisher.publish({ app: linked, publication: B, ...s.o }), /link/);
  assert.ok(writes > 0);
});

test('a failed verification restores the previous app, and an interrupted upload never touches the route', async t => {
  let stale = false;
  const s = site({ stale: (name, served) => stale && name === 'apps/hello/index.html' && served === 'v2' });
  await s.publisher.publish({ app: await build(t, { 'index.html': 'v1', 'a.js': 'a1' }), publication: A, ...s.o });
  stale = true;
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'v2', 'a.js': 'a2', 'b.js': 'b' }), publication: A, ...s.o }), /did not serve the new app/);
  stale = false;
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'v1');
  assert.equal(body(s.storage, 'apps/hello/a.js'), 'a1');
  assert.equal(s.storage.blobs.has('apps/hello/b.js'), false);
  assert.equal(inventory(s.storage).catalogs[0].releases.length, 1, 'the failed release is not listed');
  assert.equal((await s.publisher.status(A)).state, 'published');

  s.storage.fail.put = (name) => name.endsWith('/b.js') && name.startsWith('releases/');
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'v3', 'b.js': 'b' }), publication: A, ...s.o }), /Writing/);
  s.storage.fail.put = null;
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'v1');
  const archives = new Set(names(s.storage, `releases/${A.id}/`).map((n) => n.split('/')[2]));
  assert.equal(archives.size, 1, 'the incomplete archive was removed');

  const first = site({ stale: () => true });
  await assert.rejects(first.publisher.publish({ app: await build(t, { 'index.html': 'v1' }), publication: A, ...first.o }), /did not serve/);
  assert.deepEqual(names(first.storage, 'apps/'), [], 'with no previous app the route is removed');
});

test('unpublish removes only the live route; retained releases and other apps stay', async t => {
  const s = site();
  await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'a1' }), publication: A, version: '1.0.0', expectedRevision: null, ...s.o });
  await s.publisher.publish({ app: await build(t, { 'index.html': 'b' }), publication: B, ...s.o });
  await s.publisher.unpublish({ publication: A, ...s.o });
  assert.deepEqual(names(s.storage, 'apps/'), ['apps/other/index.html']);
  assert.equal((await s.publisher.status(A)).state, 'unpublished');
  const catalog = await s.publisher.releases.catalog(A);
  assert.equal(catalog.releases.length, 1);
  assert.equal(catalog.requestedReleaseId, null);
  assert.equal(catalog.liveReleaseId, null);
});

test('versioned releases are retained and immutable: version rules, activate exact bytes, delete rules', async t => {
  const s = site();
  const r1 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'one', 'x.js': '1' }), publication: A, version: '1.0.0', expectedRevision: null, card, ...s.o });
  let catalog = await s.publisher.releases.catalog(A);
  assert.equal(catalog.liveReleaseId, r1.releaseId);
  assert.equal(catalog.releases[0].url, `${WEB}/releases/${A.id}/${r1.releaseId}/`);
  assert.equal(body(s.storage, `releases/${A.id}/${r1.releaseId}/index.html`), 'one', 'the archive is also its public preview');
  await assert.rejects(s.publisher.releases.publish({ app: await build(t, { 'index.html': 'other' }), publication: A, version: '1.0.0', expectedRevision: catalog.revision, ...s.o }), /already retained with different output/);
  await assert.rejects(s.publisher.releases.publish({ app: await build(t, { 'index.html': 'older' }), publication: A, version: '0.9.0', expectedRevision: catalog.revision, ...s.o }), /not above/);
  await assert.rejects(s.publisher.releases.publish({ app: await build(t, { 'index.html': 'x' }), publication: A, version: '2.0', expectedRevision: catalog.revision, ...s.o }), /three-part/);
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'x' }), publication: A, ...s.o }), /versioned releases/);
  s.clock.t += 1000;
  const r2 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'two' }), publication: A, version: '1.1.0', expectedRevision: catalog.revision, ...s.o });
  assert.deepEqual(names(s.storage, 'apps/'), ['apps/hello/index.html']);
  catalog = await s.publisher.releases.catalog(A);
  assert.deepEqual(catalog.releases.map((r) => r.version), ['1.0.0', '1.1.0']);
  await assert.rejects(s.publisher.releases.delete({ publication: A, releaseId: r2.releaseId, expectedRevision: catalog.revision, ...s.o }), /is live/);
  const writes = s.storage.writes;
  await s.publisher.releases.activate({ publication: A, releaseId: r1.releaseId, expectedRevision: catalog.revision, card, ...s.o });
  assert.ok(s.storage.writes > writes);
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'one');
  assert.equal(body(s.storage, 'apps/hello/x.js'), '1', 'the exact retained bytes, without a rebuild');
  catalog = await s.publisher.releases.catalog(A);
  assert.equal(catalog.liveReleaseId, r1.releaseId);
  assert.equal(catalog.requestedReleaseId, r1.releaseId);
  await s.publisher.releases.delete({ publication: A, releaseId: r2.releaseId, expectedRevision: catalog.revision, ...s.o });
  assert.deepEqual(names(s.storage, `releases/${A.id}/${r2.releaseId}/`), []);
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'one', 'the live route is unchanged');
  assert.deepEqual((await s.publisher.releases.catalog(A)).releases.map((r) => r.version), ['1.0.0']);
});

test('a damaged archive is refused on activate; republishing the same version with identical bytes redeploys it', async t => {
  const s = site();
  const r1 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'one' }), publication: A, version: '1.0.0', expectedRevision: null, ...s.o });
  const r2 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'two' }), publication: A, version: '2.0.0', expectedRevision: null, ...s.o });
  s.storage.blobs.get(`releases/${A.id}/${r1.releaseId}/index.html`).body = Buffer.from('tampered');
  await assert.rejects(s.publisher.releases.activate({ publication: A, releaseId: r1.releaseId, expectedRevision: null, ...s.o }), /damaged/);
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'two');
  const again = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'two' }), publication: A, version: '2.0.0', expectedRevision: null, ...s.o });
  assert.equal(again.releaseId, r2.releaseId);
});

test('a stale revision is refused before any change, and other apps do not move a revision', async t => {
  const s = site();
  await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'one' }), publication: A, version: '1.0.0', expectedRevision: null, ...s.o });
  const seen = (await s.publisher.releases.catalog(A)).revision;
  await s.publisher.publish({ app: await build(t, { 'index.html': 'b' }), publication: B, ...s.o });
  assert.equal((await s.publisher.releases.catalog(A)).revision, seen, 'another app does not move this revision');
  await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'two' }), publication: A, version: '2.0.0', expectedRevision: seen, ...s.o });
  const writes = s.storage.writes;
  await assert.rejects(s.publisher.releases.publish({ app: await build(t, { 'index.html': 'three' }), publication: A, version: '3.0.0', expectedRevision: seen, ...s.o }), /changed since it was read/);
  assert.equal(s.storage.writes, writes, 'nothing was written');
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'two');
});

test('another writer\'s lock is waited for a bounded time and never broken; an expired one is taken over', async t => {
  const s = site();
  await s.publisher.publish({ app: await build(t, { 'index.html': 'a' }), publication: A, ...s.o });
  const foreign = await s.storage.acquireLease(INVENTORY, 60);
  s.storage.blobs.get(INVENTORY).lease.until = Infinity;
  const writes = s.storage.writes;
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'b' }), publication: A, ...s.o }), /still in progress/);
  assert.equal(s.storage.writes, writes);
  assert.equal(s.storage.blobs.get(INVENTORY).lease.id, foreign, 'the other writer still holds its lease');
  s.storage.blobs.get(INVENTORY).lease.until = s.clock.t + 5000;
  await s.publisher.publish({ app: await build(t, { 'index.html': 'c' }), publication: A, ...s.o });
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'c');
});

test('a corrupt inventory fails closed; content types and caching come from fixed tables', async t => {
  const s = site();
  s.storage.blobs.set(INVENTORY, { body: Buffer.from('{"version":2}'), etag: '"1"' });
  await assert.rejects(s.publisher.publish({ app: await build(t, { 'index.html': 'a' }), publication: A, ...s.o }), /inventory .* is invalid/);
  assert.equal((await s.publisher.status(A)).state, 'unavailable');
  assert.throws(() => normalizeInventory({ version: 1, publications: [{ id: A.id, slug: 'x', releaseId: 'abc-0123456789ab', publishedMs: 1 }], catalogs: [] }), /not retained/);
  assert.equal(contentType('a/b.unknown'), 'application/octet-stream');
  assert.equal(cacheControl('index.html'), 'no-cache');
  assert.equal(cacheControl('logo.png'), 'public, max-age=300');
  assert.deepEqual(s.publisher.validate({ id: A.id, slug: '' }).map((e) => e.field), ['slug']);
  assert.deepEqual(s.publisher.validate({ id: 'x', slug: 'Bad Slug' }).map((e) => e.field), ['id', 'slug']);
  assert.throws(() => createAzurePublisher({ origin: WEB, routePrefix: 'releases' }, { storage: s.storage }), /prefix/);
});

test('a cleanup failure after the commit is a warning: the new release stays live and its archive retained', async t => {
  const s = site();
  const r1 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'one', 'old.js': 'o' }), publication: A, version: '1.0.0', expectedRevision: null, ...s.o });
  const remove = s.storage.delete;
  s.storage.delete = async (name) => { if (name === 'apps/hello/old.js') throw Error('network blip'); return remove(name); };
  const r2 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'two' }), publication: A, version: '1.1.0', expectedRevision: null, ...s.o });
  s.storage.delete = remove;
  assert.ok(s.log.some((l) => /Warning: the new app is live, but removing old files failed: network blip/.test(l)));
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'two');
  assert.deepEqual(names(s.storage, `releases/${A.id}/${r2.releaseId}/`), [`releases/${A.id}/${r2.releaseId}/index.html`], 'the live release keeps its archive');
  const catalog = await s.publisher.releases.catalog(A);
  assert.equal(catalog.liveReleaseId, r2.releaseId);
  await s.publisher.releases.activate({ publication: A, releaseId: r1.releaseId, expectedRevision: null, ...s.o });
  await s.publisher.releases.activate({ publication: A, releaseId: r2.releaseId, expectedRevision: null, ...s.o });
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'two', 'the release can be activated again');
});

test('a failed inventory commit puts the previous app back; the inventory still names it', async t => {
  const s = site();
  const r1 = await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'one', 'a.js': 'a1' }), publication: A, version: '1.0.0', expectedRevision: null, ...s.o });
  s.storage.fail.put = (name) => name === INVENTORY;
  await assert.rejects(s.publisher.releases.publish({ app: await build(t, { 'index.html': 'two', 'b.js': 'b' }), publication: A, version: '1.1.0', expectedRevision: null, ...s.o }), /Writing xrb\/inventory.json failed/);
  s.storage.fail.put = null;
  assert.equal(body(s.storage, 'apps/hello/index.html'), 'one');
  assert.equal(body(s.storage, 'apps/hello/a.js'), 'a1');
  assert.equal(s.storage.blobs.has('apps/hello/b.js'), false);
  const catalog = await s.publisher.releases.catalog(A);
  assert.equal(catalog.liveReleaseId, r1.releaseId);
  assert.deepEqual(catalog.releases.map((r) => r.version), ['1.0.0'], 'the unconfirmed release is not listed');
  assert.ok(names(s.storage, `releases/${A.id}/`).some((n) => !n.includes(r1.releaseId)), 'its archive is kept: the write may have reached storage');
});

test('unpublish puts the app back when the inventory commit fails', async t => {
  const s = site();
  await s.publisher.releases.publish({ app: await build(t, { 'index.html': 'one', 'a.js': 'a' }), publication: A, version: '1.0.0', expectedRevision: null, ...s.o });
  s.storage.fail.put = (name) => name === INVENTORY;
  await assert.rejects(s.publisher.unpublish({ publication: A, ...s.o }), /Writing xrb\/inventory.json failed/);
  s.storage.fail.put = null;
  assert.deepEqual(names(s.storage, 'apps/'), ['apps/hello/a.js', 'apps/hello/index.html']);
  assert.equal((await s.publisher.status(A)).state, 'published');
});

test('the inventory is created only when absent', async t => {
  const s = site();
  const puts = [];
  const put = s.storage.put;
  s.storage.put = async (name, bytes, options = {}) => { if (name === INVENTORY) puts.push(options); return put(name, bytes, options); };
  await s.publisher.publish({ app: await build(t, { 'index.html': 'a' }), publication: A, ...s.o });
  assert.equal(puts[0].ifNoneMatch, '*');
  assert.ok(puts[1].ifMatch && puts[1].leaseId, 'the commit is conditional and leased');
});
