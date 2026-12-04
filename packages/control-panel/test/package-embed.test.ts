import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageEmbedded, withPackageEmbed, packagePublicationReady } from '../ui/package-embed.js';
import { packagePublication } from '../src/package-embed.ts';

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
