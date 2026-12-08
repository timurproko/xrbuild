// The `$web` container of one storage account over the Blob REST API, signed in with a short-lived storage token.
// Only list, read, write, copy, delete and leases are used; writes may carry an entity-tag precondition and a lease.
import { STORAGE_RESOURCE } from './account.mjs';

export const CONTAINER = '$web';
const VERSION = '2023-11-03';
/** A conditional write lost to another writer, or a lease held by one. */
export class Conflict extends Error {}

const blobPath = (name) => name.split('/').map(encodeURIComponent).join('/');
const xmlText = (value) => value.replace(/&(lt|gt|amp|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (_, n, d, h) => d ? String.fromCodePoint(Number(d)) : h ? String.fromCodePoint(parseInt(h, 16)) : ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" })[n.toLowerCase()]);
const tag = (xml, name) => { const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml); return m ? xmlText(m[1]) : null; };

/** Parses one page of a List Blobs answer. */
export function parseList(xml) {
  const blobs = [...String(xml).matchAll(/<Blob>([\s\S]*?)<\/Blob>/g)].map(([, body]) => ({
    name: tag(body, 'Name'), size: Number(tag(body, 'Content-Length')), etag: tag(body, 'Etag'), md5: tag(body, 'Content-MD5') || null,
  })).filter((blob) => blob.name && Number.isFinite(blob.size));
  return { blobs, next: tag(String(xml), 'NextMarker') || null };
}

/**
 * The real client. `token()` returns a storage token for each request batch; the account's blob endpoint is
 * `https://<account>.blob.core.windows.net`.
 */
export function createBlobStorage({ endpoint, account, fetch: fetchImpl = globalThis.fetch }) {
  const base = `${new URL(endpoint).origin}/${encodeURIComponent(CONTAINER)}`;
  let token = null, tokenAt = 0;
  async function request(method, name, { query = '', headers = {}, body } = {}) {
    // A token is fetched per operation and kept for at most ten minutes, well inside its lifetime.
    if (!token || Date.now() - tokenAt > 600_000) { token = await account.token(STORAGE_RESOURCE); tokenAt = Date.now(); }
    return fetchImpl(`${base}${name === null ? '' : `/${blobPath(name)}`}${query}`, { method, body, redirect: 'error',
      headers: { authorization: `Bearer ${token}`, 'x-ms-version': VERSION, 'x-ms-date': new Date().toUTCString(), ...headers } });
  }
  const failed = async (response, what) => {
    if (response.status === 401) return Error('The Azure sign-in expired. Sign in again in Settings.');
    if (response.status === 403) return Error('Azure Storage refused access. Ask for the Storage Blob Data Contributor role on the storage account.');
    if (response.status === 409 || response.status === 412) return new Conflict(`${what}: another writer changed it`);
    const code = /<Code>([^<]+)<\/Code>/.exec(await response.text().catch(() => ''))?.[1];
    return Error(`${what} failed: Azure Storage answered ${response.status}${code ? ` (${code})` : ''}.`);
  };
  return {
    async list(prefix) {
      const out = [];
      let marker = null;
      do {
        const query = `?restype=container&comp=list&prefix=${encodeURIComponent(prefix)}&maxresults=5000${marker ? `&marker=${encodeURIComponent(marker)}` : ''}`;
        const response = await request('GET', null, { query });
        if (!response.ok) throw await failed(response, 'Listing the site');
        const page = parseList(await response.text());
        out.push(...page.blobs); marker = page.next;
      } while (marker && out.length < 100_000);
      return out;
    },
    async get(name) {
      const response = await request('GET', name);
      if (response.status === 404) return null;
      if (!response.ok) throw await failed(response, `Reading ${name}`);
      return { body: Buffer.from(await response.arrayBuffer()), etag: response.headers.get('etag'),
        contentType: response.headers.get('content-type'), cacheControl: response.headers.get('cache-control') };
    },
    /** Writes one block blob; `ifMatch`/`ifNoneMatch` make it conditional and `leaseId` writes a leased blob. */
    async put(name, body, { contentType, cacheControl, ifMatch, ifNoneMatch, leaseId } = {}) {
      const headers = { 'x-ms-blob-type': 'BlockBlob', 'content-length': String(body.length),
        ...(contentType ? { 'x-ms-blob-content-type': contentType } : {}), ...(cacheControl ? { 'x-ms-blob-cache-control': cacheControl } : {}),
        ...(ifMatch ? { 'if-match': ifMatch } : {}), ...(ifNoneMatch ? { 'if-none-match': ifNoneMatch } : {}), ...(leaseId ? { 'x-ms-lease-id': leaseId } : {}) };
      const response = await request('PUT', name, { headers, body });
      if (!response.ok) throw await failed(response, `Writing ${name}`);
      return response.headers.get('etag');
    },
    /** Copies a blob inside the site with its content type and caching; the bytes pass through this process. */
    async copy(from, to) {
      const blob = await this.get(from);
      if (!blob) throw Error(`${from} is missing from the site.`);
      return this.put(to, blob.body, { contentType: blob.contentType, cacheControl: blob.cacheControl });
    },
    async delete(name) {
      const response = await request('DELETE', name);
      if (!response.ok && response.status !== 404) throw await failed(response, `Removing ${name}`);
    },
    /** Acquires a lease; resolves null while another writer holds one. Leases are never broken. */
    async acquireLease(name, seconds) {
      const response = await request('PUT', name, { query: '?comp=lease', headers: { 'x-ms-lease-action': 'acquire', 'x-ms-lease-duration': String(seconds) } });
      if (response.status === 409) return null;
      if (!response.ok) throw await failed(response, `Locking ${name}`);
      return response.headers.get('x-ms-lease-id');
    },
    async renewLease(name, leaseId) {
      const response = await request('PUT', name, { query: '?comp=lease', headers: { 'x-ms-lease-action': 'renew', 'x-ms-lease-id': leaseId } });
      if (!response.ok) throw await failed(response, `Keeping the lock on ${name}`);
    },
    async releaseLease(name, leaseId) {
      const response = await request('PUT', name, { query: '?comp=lease', headers: { 'x-ms-lease-action': 'release', 'x-ms-lease-id': leaseId } });
      if (!response.ok && response.status !== 409) throw await failed(response, `Unlocking ${name}`);
    },
  };
}
