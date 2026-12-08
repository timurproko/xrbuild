// Fakes only: an in-memory `$web` container with entity tags and expiring leases, the public website that serves it,
// a recorded Azure command-line tool and a fake management API. Nothing here starts a process or opens a socket.
import { createHash, randomUUID } from 'node:crypto';
import { Conflict } from '../src/storage.mjs';

export function memoryStorage({ clock = { now: Date.now } } = {}) {
  const blobs = new Map();
  let serial = 0;
  const fail = { put: null, get: null };
  const leased = (blob) => blob?.lease && blob.lease.until > clock.now();
  const storage = {
    blobs, fail, writes: 0,
    async list(prefix) {
      return [...blobs].filter(([name]) => name.startsWith(prefix)).sort(([a], [b]) => a.localeCompare(b))
        .map(([name, blob]) => ({ name, size: blob.body.length, etag: blob.etag, md5: blob.md5 }));
    },
    async get(name) {
      if (fail.get?.(name)) throw Error(`Reading ${name} failed`);
      const blob = blobs.get(name);
      return blob ? { body: Buffer.from(blob.body), etag: blob.etag, contentType: blob.contentType, cacheControl: blob.cacheControl } : null;
    },
    async put(name, body, { contentType, cacheControl, ifMatch, ifNoneMatch, leaseId } = {}) {
      if (fail.put?.(name)) throw Error(`Writing ${name} failed`);
      const current = blobs.get(name);
      if (ifNoneMatch === '*' && current) throw new Conflict(`${name} exists`);
      if (ifMatch && current?.etag !== ifMatch) throw new Conflict(`${name} changed`);
      if (leased(current) && current.lease.id !== leaseId) throw new Conflict(`${name} is leased`);
      storage.writes++;
      const etag = `"${++serial}"`;
      blobs.set(name, { body: Buffer.from(body), etag, contentType, cacheControl, md5: createHash('md5').update(body).digest('base64'), lease: current?.lease });
      return etag;
    },
    async copy(from, to) { const blob = await storage.get(from); if (!blob) throw Error(`${from} is missing`); return storage.put(to, blob.body, blob); },
    async delete(name) { if (leased(blobs.get(name))) throw new Conflict(`${name} is leased`); blobs.delete(name); },
    async acquireLease(name, seconds) {
      const blob = blobs.get(name);
      if (!blob) throw Error(`${name} does not exist`);
      if (leased(blob)) return null;
      blob.lease = { id: randomUUID(), until: clock.now() + seconds * 1000 };
      return blob.lease.id;
    },
    async renewLease(name, id) { const blob = blobs.get(name); if (blob?.lease?.id !== id) throw new Conflict('lease lost'); blob.lease.until = clock.now() + 60_000; },
    async releaseLease(name, id) { const blob = blobs.get(name); if (blob?.lease?.id === id) blob.lease = null; },
  };
  return storage;
}

/** The static website over the fake container: `<origin>/<path>` serves `$web/<path>`, a folder its index.html. */
export function publicSite(storage, origin, { stale = () => false } = {}) {
  const requests = [];
  const fetch = async (url) => {
    const u = new URL(url);
    if (u.origin !== origin) throw Error(`unexpected request to ${u.origin}`);
    requests.push(u.pathname);
    let name = decodeURIComponent(u.pathname.slice(1));
    if (!name || name.endsWith('/')) name += 'index.html';
    const found = storage.blobs.get(name), blob = found && stale(name, found.body.toString()) ? null : found;
    return blob ? new Response(blob.body, { status: 200, headers: { 'content-type': blob.contentType ?? 'application/octet-stream', 'cache-control': blob.cacheControl ?? '' } })
      : new Response('not found', { status: 404 });
  };
  return { fetch, requests };
}

/** A recorded Azure command-line tool: answers are keyed by the joined arguments. */
export function recordedCli(answers, { installed = true } = {}) {
  const calls = [];
  const lookup = (args) => {
    const key = args.filter((a) => a !== '--output' && a !== 'json' && a !== 'none').join(' ');
    calls.push(key);
    const answer = typeof answers === 'function' ? answers(key) : answers[key];
    if (answer === undefined) throw Error(`unrecorded command: az ${key}`);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return {
    calls, state: { installed },
    installed() { return this.state.installed; },
    async json(args) { return JSON.parse(lookup(args)); },
    async stream(args, { log, signal } = {}) {
      if (signal?.aborted) throw Object.assign(Error('aborted'), { name: 'AbortError' });
      const out = lookup(args);
      for (const text of String(out).split('\n')) if (text.trim()) log?.(text);
    },
  };
}

export const SUB = '0b1f6471-1bf0-4dda-aec3-111122223333';
export const ACCOUNT_ID = `/subscriptions/${SUB}/resourceGroups/xr-apps/providers/Microsoft.Storage/storageAccounts/xrdemoapps`;
export const BLOB = 'https://xrdemoapps.blob.core.windows.net';
export const WEB = 'https://xrdemoapps.z6.web.core.windows.net';

/** The management API and blob service properties of one account; `state` is changed by tests. */
export function fakeAzure(state = {}) {
  const s = Object.assign({ website: true, dataActions: ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/*'], notDataActions: [], expired: false }, state);
  const requests = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET';
    requests.push(`${method} ${u.pathname}${u.search}`);
    if (s.expired) return json({ error: { code: 'ExpiredAuthenticationToken', message: 'expired' } }, 401);
    if (u.origin === 'https://management.azure.com') {
      if (u.pathname === '/subscriptions') return json({ value: [
        { subscriptionId: SUB, displayName: 'XR Demo', state: 'Enabled' },
        { subscriptionId: '99999999-1bf0-4dda-aec3-111122223333', displayName: 'Old', state: 'Disabled' }] });
      if (u.pathname === `/subscriptions/${SUB}/providers/Microsoft.Storage/storageAccounts`) return json({ value: [
        { id: ACCOUNT_ID, kind: 'StorageV2', location: 'westeurope' },
        { id: `/subscriptions/${SUB}/resourceGroups/xr-apps/providers/Microsoft.Storage/storageAccounts/legacyblob`, kind: 'BlobStorage', location: 'westeurope' }] });
      if (u.pathname === ACCOUNT_ID) return json({ id: ACCOUNT_ID, properties: { primaryEndpoints: { blob: `${BLOB}/`, web: `${WEB}/` } } });
      if (u.pathname === `${ACCOUNT_ID}/providers/Microsoft.Authorization/permissions`) return json({ value: [{ actions: ['*'], notActions: [], dataActions: s.dataActions, notDataActions: s.notDataActions }] });
      return json({ error: { code: 'NotFound', message: 'not found' } }, 404);
    }
    if (u.origin === BLOB && u.search === '?restype=service&comp=properties') {
      if (method === 'PUT') { s.website = /<Enabled>true<\/Enabled>/.test(String(init.body)); return new Response('', { status: 202 }); }
      return new Response(`<?xml version="1.0"?><StorageServiceProperties><StaticWebsite><Enabled>${s.website}</Enabled></StaticWebsite></StorageServiceProperties>`, { status: 200 });
    }
    throw Error(`unexpected request ${method} ${url}`);
  };
  return { fetch, requests, state: s };
}

/** A recorded signed-in tool for the fake account. */
export const signedInAnswers = {
  'account show': JSON.stringify({ id: SUB, name: 'XR Demo', tenantId: 'aaaaaaaa-0000-0000-0000-000000000000', user: { name: 'you@company.example', type: 'user' } }),
  'account get-access-token --resource https://management.azure.com/': JSON.stringify({ accessToken: 'mgmt-token', expiresOn: '2026-12-08 12:00:00.000000', tokenType: 'Bearer' }),
  [`account get-access-token --resource https://management.azure.com/ --subscription ${SUB}`]: JSON.stringify({ accessToken: 'mgmt-token', tokenType: 'Bearer' }),
  'account get-access-token --resource https://storage.azure.com/': JSON.stringify({ accessToken: 'storage-token', tokenType: 'Bearer' }),
};
