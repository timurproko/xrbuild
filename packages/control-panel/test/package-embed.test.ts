import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageEmbedded, withPackageEmbed, packagePublicationReady } from '../ui/package-embed.js';
import { checkPublishedAddress, packagePublication } from '../src/package-embed.ts';

test('online packages require the selected published route on every platform', async () => {
  const publication = { publisher: 'web', id: 'id', slug: 'sample' };
  let status: any = { state: 'unpublished' };
  const publisher: any = { name: 'web', origin: 'https://example.test', routePrefix: 'apps', status: async () => status };
  const publishers = { found: [{ dir: '', publisher }], problems: [] };
  for (const platform of ['desktop-package', 'station', 'headset']) {
    const m: any = { kind: 'app', name: 'Sample', publication, plugins: { [platform]: { embed: 'false' } } };
    await assert.rejects(packagePublication(m, platform, publishers), /Publish the app first/);
    assert.equal(packagePublicationReady({ manifest: m, publication: { status } }), false);
    status = { state: 'published', deployedSlug: 'other' };
    await assert.rejects(packagePublication(m, platform, publishers), /Publish the app first/);
    status = { state: 'published', deployedSlug: 'sample' };
    assert.deepEqual(await packagePublication(m, platform, publishers), { embed: false, launchUrl: 'https://example.test/apps/sample/', publication: { publisher: 'web', id: 'id' } });
    assert.equal(packagePublicationReady({ manifest: m, publicationDestinations: { web: { status } } }), true);
    assert.deepEqual(await packagePublication(withPackageEmbed(m, platform, true), platform, { found: [], problems: [] }), { embed: true });
    await assert.rejects(packagePublication({ ...m, publication: undefined }, platform, publishers), /Publish the app first/);
    status = { state: 'unpublished' };
  }
});

test('online mesh Build checks the real final address without inheriting redirect authority', async () => {
  const selected = 'https://publisher.test/apps/sample/?mode=live#scene';
  const calls: string[] = [];
  const stable = (async (url, options) => {
    calls.push(String(url));
    assert.equal(options?.redirect, 'manual'); assert.equal(options?.credentials, 'omit');
    assert.equal(options?.cache, 'no-store'); assert.ok(options?.signal);
    return new Response(null, { status: 200 });
  }) as typeof fetch;
  await checkPublishedAddress(selected, stable); assert.deepEqual(calls, [selected]);
  for (const final of ['/apps/sample/index.html', '/other-app/', 'https://cdn.test/apps/sample/']) {
    let hops = 0;
    await assert.rejects(checkPublishedAddress(selected, (async () => ++hops === 1
      ? new Response(null, { status: 302, headers: { location: final } })
      : new Response(null, { status: 200 })) as typeof fetch), /redirects to .*Update the publisher.*exact frozen address/);
    assert.equal(hops, 2);
  }
  for (const location of ['http://publisher.test/apps/sample/', 'https://user:private@publisher.test/apps/sample/']) {
    let hops = 0;
    await assert.rejects(checkPublishedAddress(selected, (async () => {
      ++hops; return new Response(null, { status: 301, headers: { location } });
    }) as typeof fetch), /HTTPS address without credentials/);
    assert.equal(hops, 1, 'unsafe redirects are never fetched');
  }
  let hops = 0;
  await assert.rejects(checkPublishedAddress(selected, (async () => { ++hops; return new Response(null, { status: 307, headers: { location: selected } }); }) as typeof fetch), /too many redirects/);
  assert.equal(hops, 6);
  await assert.rejects(checkPublishedAddress(selected, (async () => new Response(null, { status: 503 })) as typeof fetch), /HTTP 503.*retry Build/);
  await assert.rejects(checkPublishedAddress(selected, (async () => { throw new Error('certificate validation failed'); }) as typeof fetch), /certificate validation failed/);
  const controller = new AbortController(); controller.abort(new Error('Build cancelled'));
  await assert.rejects(checkPublishedAddress(selected, stable, controller.signal), /Build cancelled/);
});

test('Embed defaults on and persists independently per platform without changing identity', () => {
  let manifest: any = { name: 'Sample', plugins: { headset: { id: 'com.example.sample', version: '1.0.0' } } };
  for (const platform of ['desktop-package', 'station', 'headset']) assert.equal(packageEmbedded(manifest, platform), true);
  manifest = withPackageEmbed(manifest, 'headset', false);
  const saved = JSON.parse(JSON.stringify(manifest));
  assert.equal(packageEmbedded(saved, 'headset'), false);
  assert.equal(packageEmbedded(saved, 'station'), true);
  assert.equal(packageEmbedded(saved, 'desktop-package'), true);
  const restored = withPackageEmbed(saved, 'headset', true);
  assert.deepEqual(restored.plugins.headset, { id: 'com.example.sample', version: '1.0.0' });
  assert.equal(saved.plugins.headset.embed, 'false', 'updates never mutate the previous manifest');
});
