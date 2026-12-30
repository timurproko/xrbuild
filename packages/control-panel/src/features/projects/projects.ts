import type { IdentityField } from '../../packagers.ts';
import type { Manifest } from '../../projects.ts';

/**
 * The package identity a packager validates and builds with: the platform's string plugin settings plus derived
 * defaults. For a published-only packager, the obsolete stored Embed choice is excluded from that identity.
 */
export function packageIdentityOf(m: Manifest, platform: string, fields: readonly IdentityField[], publishedOnlyPackager = false): Record<string, string> {
  const identity = Object.fromEntries(Object.entries(m.plugins?.[platform] ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && !(publishedOnlyPackager && entry[0] === 'embed')));
  if (fields.some((field) => field.key === 'title') && !identity.title) identity.title = m.name;
  if (fields.some((field) => field.key === 'version') && !identity.version) identity.version = '0.1.0';
  const idField = fields.find((field) => field.key === 'id' && field.deriveStyle);
  if (idField && (!identity.id || idField.followsTitle)) {
    const title = identity.title ?? m.name;
    if (idField.deriveStyle === 'filename') identity.id = `${idField.prefix ?? ''}${title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
    else {
      const name = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
      identity.id = `${idField.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
    }
  }
  return identity;
}
