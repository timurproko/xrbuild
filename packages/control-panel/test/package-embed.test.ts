import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageEmbedded, withPackageEmbed } from '../ui/package-embed.js';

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
