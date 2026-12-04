import { createHash } from 'node:crypto';

export interface PublicationSnapshot { publisher: string; id: string }
export interface PublishedMeshAdmission {
  version: 1;
  mode: 'published';
  appId: string;
  url: string;
  origin: string;
  route: string;
}

/** No route-prefix authority, credentials or permissive decoding at this boundary. */
export function publishedMeshAdmission(address: unknown, identity: PublicationSnapshot | undefined): PublishedMeshAdmission {
  const invalid = () => new Error('Published hand mesh requires an exact HTTPS app address and publication identity; publish and rebuild the package');
  if (!identity || Object.keys(identity).sort().join(',') !== 'id,publisher'
    || ![identity.publisher, identity.id].every(v => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(v))) throw invalid();
  if (typeof address !== 'string' || address.length > 4096 || !/^https:\/\/[^/?#]/i.test(address) || /[\s\\\x00-\x1f\x7f]/.test(address)
    || /%(?![0-9a-f]{2})|%(?:0[0-9a-f]|1[0-9a-f]|7f|25|2e|2f|5c)/i.test(address)
    || /(?:^|\/)\.{1,2}(?:\/|[?#]|$)/.test(address)) throw invalid();
  let u: URL;
  try { u = new URL(address); } catch { throw invalid(); }
  if (u.protocol !== 'https:' || !u.hostname || u.username || u.password || u.origin === 'null'
    || address.slice(address.indexOf('://') + 3).split(/[/?#]/, 1)[0].includes('@')
    || [...u.searchParams.keys()].some(key => /token|secret|password|credential|authorization|api[-_]?key/i.test(key))) throw invalid();
  return Object.freeze({ version: 1, mode: 'published', appId: createHash('sha256').update(JSON.stringify([identity.publisher, identity.id])).digest('hex'),
    url: u.href, origin: u.origin, route: u.pathname + u.search + u.hash });
}
