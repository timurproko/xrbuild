import type { Manifest } from './projects.ts';
import { publisherFor, publicationUrl, publisherUnconfigured, type PublisherDiscovery } from './publishers.ts';

/** Check real HTTP canonicalisation before freezing an online mesh Build. No cookies,
 * certificate exemptions, cross-protocol hops or implicit identity replacement. */
export async function checkPublishedAddress(address: string, fetchAddress: typeof fetch = fetch, signal?: AbortSignal): Promise<void> {
  const selected = new URL(address).href;
  let current = selected;
  const deadline = AbortSignal.timeout(10000);
  const timeout = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    for (let hop = 0; hop <= 5; ++hop) {
      const url = new URL(current);
      if (url.protocol !== 'https:' || url.username || url.password || [...url.searchParams.keys()].some(key => /token|secret|password|credential|authorization|api[-_]?key/i.test(key))) throw new Error('Published app redirect requires an HTTPS address without credentials');
      timeout.throwIfAborted();
      const response = await fetchAddress(current, { redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: timeout });
      await response.body?.cancel();
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('location');
        if (!location) throw new Error('Published app redirect has no final address');
        const next = new URL(location, current);
        // Browsers inherit a fragment when Location supplies none.
        if (!location.includes('#')) next.hash = url.hash;
        current = next.href; continue;
      }
      if (!response.ok) throw new Error(`Published app address returned HTTP ${response.status}`);
      if (current !== selected) throw new Error(`Published app address redirects to ${current}. Update the publisher to this final app address, publish again, then Build; mesh requires the exact frozen address`);
      return;
    }
    throw new Error('Published app address has too many redirects');
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(`Cannot verify published app address for hand mesh: ${(error as Error).message}. Check publication and retry Build`);
  }
}

/**
 * Resolve from the selected publisher, never a caller-supplied URL or an old destination. A published-only platform
 * (`content: 'published'`) ignores any stored Embed choice and always needs the live HTTPS route.
 */
export interface PackagePublication { embed: boolean; content?: 'published'; launchUrl?: string; publication?: { publisher: string; id: string } }
export async function packagePublication(m: Manifest, platform: string, publishers: PublisherDiscovery, content?: 'published'): Promise<PackagePublication> {
  const published = content === 'published';
  const embed = !published && m.plugins?.[platform]?.embed !== 'false';
  if (embed) return { embed };
  const publication = m.publication;
  const found = publication && publisherFor(publishers, publication.publisher);
  if (!publication || !found || publisherUnconfigured(found.publisher)) throw new Error('Publish the app first');
  const status = await found.publisher.status({ id: publication.id, slug: publication.slug });
  if (status.state !== 'published' || (status.deployedSlug !== undefined && status.deployedSlug !== publication.slug)) throw new Error('Publish the app first');
  const launchUrl = publicationUrl(found.publisher, publication.slug);
  const url = new URL(launchUrl);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Published app requires an HTTPS address');
  return { embed: false, ...(published ? { content: 'published' as const } : {}), launchUrl, publication: { publisher: publication.publisher, id: publication.id } };
}

/**
 * An explicit save drops the obsolete Embed choice of each published-only platform, and nothing else. Reads never
 * call this: an old stored value is ignored where it is read, without rewriting the project.
 */
export function withoutObsoleteEmbed(m: Manifest, platforms: readonly string[]): Manifest {
  const stale = platforms.filter(platform => m.plugins?.[platform] && Object.hasOwn(m.plugins[platform]!, 'embed'));
  if (!stale.length) return m;
  const plugins = { ...m.plugins };
  for (const platform of stale) { const { embed: _obsolete, ...rest } = plugins[platform]!; plugins[platform] = rest; }
  return { ...m, plugins };
}
