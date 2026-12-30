import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageEmbedded, packageNeedsPublication, packagePublicationReady, withPackageEmbed } from '../ui/shared/models/package-embed.ts';

test('captain request: unpublished packages need a notice only when Embedded is off', () => {
  for (const platform of ['desktop-package', 'station', 'headset']) {
    const manifest: any = { plugins: {}, publication: { publisher: 'web', slug: 'sample' } };
    assert.equal(packageEmbedded(manifest, platform), true, `${platform} defaults to Embedded`);
    for (const embedded of [true, false]) {
      for (const published of [true, false]) {
        const project: any = { manifest: withPackageEmbed(manifest, platform, embedded), packaging: { platform },
          publication: { status: { state: published ? 'published' : 'unpublished', deployedSlug: 'sample' } } };
        assert.equal(packageNeedsPublication(project) && !packagePublicationReady(project), !embedded && !published,
          `${platform}: embedded=${embedded}, published=${published}`);
      }
    }
  }
});
