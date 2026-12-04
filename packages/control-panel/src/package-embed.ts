import type { Manifest } from './projects.ts';
import { publisherFor, publicationUrl, publisherUnconfigured, type PublisherDiscovery } from './publishers.ts';

/** Resolve from the selected publisher, never a caller-supplied URL or an old destination. */
export async function packagePublication(m: Manifest, platform: string, publishers: PublisherDiscovery) {
  const embed = m.plugins?.[platform]?.embed !== 'false';
  if (embed) return { embed };
  const publication = m.publication;
  const found = publication && publisherFor(publishers, publication.publisher);
  if (!publication || !found || publisherUnconfigured(found.publisher)) throw new Error('Publish the app first');
  const status = await found.publisher.status({ id: publication.id, slug: publication.slug });
  if (status.state !== 'published' || (status.deployedSlug !== undefined && status.deployedSlug !== publication.slug)) throw new Error('Publish the app first');
  const launchUrl = publicationUrl(found.publisher, publication.slug);
  const url = new URL(launchUrl);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Published app requires an HTTPS address');
  return { embed, launchUrl, publication: { publisher: publication.publisher, id: publication.id } };
}
