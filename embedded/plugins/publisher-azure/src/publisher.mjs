// Publishing WebXR apps into the `$web` container of one storage account static website.
//
//   <prefix>/<slug>/…                     the live app at its canonical route
//   releases/<publication-id>/<release>/… immutable retained output, also its public preview
//   xrb/inventory.json                    route ownership, release catalogs, live records and launcher cards
//
// Every change holds a lease on the inventory and commits with a conditional write on its entity tag. Anything else in
// the container is never read or written. Every live route is a copy of one retained release, so a failed change can
// always put the previous release back.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Conflict } from './storage.mjs';

export const INVENTORY = 'xrb/inventory.json';
export const RELEASES = 'releases';
const LEASE_SECONDS = 60;
const RELEASE_ID = /^[a-z0-9]{1,16}-[0-9a-f]{12}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const RESERVED = new Set(['xrb', RELEASES]);
const forbiddenNames = new Set(['.git', '.github', '.npmrc', '.yarnrc', '.gitconfig', '.xrbuild', 'node_modules', 'app.json', 'xrb-project.json', 'pnpm-lock.yaml', 'package.json', 'claude.md', 'web.config', '.htaccess']);
const forbiddenExtensions = new Set(['.key', '.map', '.p12', '.pem', '.pfx']);
// A fixed table: nothing is guessed from content, and anything unknown is served as bytes.
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2', '.hdr': 'image/vnd.radiance',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
};
export const contentType = (file) => CONTENT_TYPES[path.posix.extname(file).toLowerCase()] ?? 'application/octet-stream';
/** Entry documents are always revalidated; files whose name carries a content hash are cached for a year. */
export function cacheControl(file) {
  if (/\.html?$/i.test(file) || /(^|\/)(sw|service-worker)\.js$/i.test(file) || /\.webmanifest$/i.test(file)) return 'no-cache';
  return /[.-][0-9a-zA-Z_-]{8,}\.[a-z0-9]+$/.test(path.posix.basename(file)) && /[0-9]/.test(path.posix.basename(file)) ? 'public, max-age=31536000, immutable' : 'public, max-age=300';
}

const stableVersion = (value) => typeof value === 'string' && VERSION.test(value) && value.split('.').every((part) => Number.isSafeInteger(Number(part)));
function compareVersions(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}
const sha256 = (body) => createHash('sha256').update(body).digest('hex');
const md5 = (body) => createHash('md5').update(body).digest('base64');
const validFile = (relative) => typeof relative === 'string' && !!relative && relative.length <= 512 && !relative.includes('\\')
  && relative.split('/').every((part) => part && part !== '.' && part !== '..' && !/[<>:"|?*#%\x00-\x1f]/.test(part) && !/[. ]$/.test(part));

/** The launcher card the panel records with a deployment. */
export const validCard = (card) => !!card && typeof card === 'object'
  && typeof card.name === 'string' && !!card.name.trim() && card.name.length <= 120
  && typeof card.description === 'string' && card.description.length <= 400
  && !!card.icon && typeof card.icon === 'object' && typeof card.icon.default === 'boolean' && typeof card.icon.model === 'boolean'
  && typeof card.icon.color === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(card.icon.color) && typeof card.icon.shape === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(card.icon.shape);
const cardRecord = (card) => validCard(card) ? { card: { name: card.name, description: card.description, icon: { default: card.icon.default, color: card.icon.color, shape: card.icon.shape, model: card.icon.model } } } : {};

const EMPTY = () => ({ version: 1, publications: [], catalogs: [] });
/** The site inventory as read from storage; anything unexpected fails closed instead of resetting ownership. */
export function normalizeInventory(value) {
  const bad = (what) => { throw Error(`The site inventory (${INVENTORY}) is invalid: ${what}. Nothing was changed; review it in the storage account.`); };
  if (!value || value.version !== 1 || !Array.isArray(value.publications) || !Array.isArray(value.catalogs)) bad('unsupported format');
  const releaseOf = (r) => {
    if (!r || !RELEASE_ID.test(r.releaseId ?? '') || (r.version !== null && !stableVersion(r.version)) || !/^[0-9a-f]{64}$/.test(r.contentHash ?? '')
      || !/^[0-9a-f]{64}$/.test(r.indexHash ?? '') || !Number.isFinite(r.createdMs) || !Array.isArray(r.files) || !r.files.length
      || !r.files.every((f) => f && validFile(f.path) && Number.isSafeInteger(f.size) && f.size >= 0 && typeof f.md5 === 'string' && f.md5.length <= 32)
      || !r.files.some((f) => f.path === 'index.html')) bad('a release entry is malformed');
    return { releaseId: r.releaseId, version: r.version, contentHash: r.contentHash, indexHash: r.indexHash, createdMs: r.createdMs, files: r.files.map((f) => ({ path: f.path, size: f.size, md5: f.md5 })) };
  };
  const catalogs = value.catalogs.map((c) => {
    if (!c || !UUID.test(c.publicationId ?? '') || !Array.isArray(c.releases)) bad('a release catalog is malformed');
    const releases = c.releases.map(releaseOf);
    if (new Set(releases.map((r) => r.releaseId)).size !== releases.length) bad('a catalog has duplicate releases');
    const versions = releases.map((r) => r.version).filter((v) => v !== null);
    if (new Set(versions).size !== versions.length) bad('a catalog has duplicate versions');
    const requested = c.requested ?? null;
    if (requested !== null && (!releases.some((r) => r.releaseId === requested.releaseId) || !Number.isFinite(requested.at))) bad('a catalog decision is malformed');
    return { publicationId: c.publicationId.toLowerCase(), releases, requested: requested && { releaseId: requested.releaseId, at: requested.at } };
  });
  const publications = value.publications.map((p) => {
    if (!p || !UUID.test(p.id ?? '') || !SLUG.test(p.slug ?? '') || !RELEASE_ID.test(p.releaseId ?? '') || !Number.isFinite(p.publishedMs)
      || (p.card !== undefined && !validCard(p.card))) bad('a publication record is malformed');
    const catalog = catalogs.find((c) => c.publicationId === p.id.toLowerCase());
    if (!catalog?.releases.some((r) => r.releaseId === p.releaseId)) bad('a live route names a release that is not retained');
    return { id: p.id.toLowerCase(), slug: p.slug, releaseId: p.releaseId, publishedMs: p.publishedMs, ...(p.card ? cardRecord(p.card) : {}) };
  });
  if (new Set(publications.map((p) => p.id)).size !== publications.length || new Set(publications.map((p) => p.slug)).size !== publications.length) bad('two records own one app or route');
  if (new Set(catalogs.map((c) => c.publicationId)).size !== catalogs.length) bad('two catalogs for one app');
  return { version: 1, publications, catalogs };
}

/** Precondition token of one publication: its own catalog, decision and live release only, so other apps never move it. */
export function catalogRevision(inventory, publicationId) {
  const catalog = inventory.catalogs.find((c) => c.publicationId === publicationId);
  const record = inventory.publications.find((p) => p.id === publicationId);
  return sha256(JSON.stringify([(catalog?.releases ?? []).map((r) => [r.releaseId, r.version, r.contentHash]), catalog?.requested?.releaseId ?? null, record ? [record.slug, record.releaseId] : null])).slice(0, 24);
}

/** The verified build folder: browser files only, nothing private, no links. */
export async function buildFiles(root) {
  const stat = await fs.lstat(root).catch(() => null);
  if (!stat?.isDirectory()) throw Error('The build output is missing.');
  const out = [];
  let bytes = 0;
  async function visit(dir, prefix) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name, lower = entry.name.toLowerCase();
      if (entry.isSymbolicLink()) throw Error(`The build contains a link: ${relative}. Nothing was uploaded.`);
      if (forbiddenNames.has(lower) || lower.startsWith('.env') || forbiddenExtensions.has(path.extname(lower))) throw Error(`The build contains a private or excluded file: ${relative}. Nothing was uploaded.`);
      if (!validFile(relative)) throw Error(`The build contains a file name the site cannot serve: ${relative}.`);
      if (entry.isDirectory()) await visit(path.join(dir, entry.name), relative);
      else if (entry.isFile()) {
        const body = await fs.readFile(path.join(dir, entry.name));
        bytes += body.length;
        out.push({ path: relative, body });
        if (out.length > 20_000 || bytes > 500 * 1024 * 1024) throw Error('The build exceeds 20,000 files or 500 MB.');
      } else throw Error(`The build contains an unsupported entry: ${relative}.`);
    }
  }
  await visit(root, '');
  if (!out.some((f) => f.path === 'index.html')) throw Error('The build has no index.html.');
  out.sort((a, b) => a.path.localeCompare(b.path));
  const hash = createHash('sha256');
  for (const f of out) { hash.update(f.path); hash.update('\0'); hash.update(f.body); hash.update('\0'); }
  return { files: out, contentHash: hash.digest('hex'), indexHash: sha256(out.find((f) => f.path === 'index.html').body) };
}

/**
 * The publisher over one site. `storage` is the `$web` client (real or the in-memory fake), `fetch` reads the public
 * website for verification, `sleep` and `now` are injectable for tests.
 */
export function createAzurePublisher(config, { storage, fetch: fetchImpl = globalThis.fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, lockWaitMs = 90_000 } = {}) {
  const origin = new URL(config.origin).origin;
  const prefix = config.routePrefix ?? 'apps';
  if (!SLUG.test(prefix) || RESERVED.has(prefix)) throw Error('the app route prefix must be lower-case words separated by hyphens, and not xrb or releases');
  const verifyTimeoutMs = Math.max(1000, Number(config.verifyTimeoutMs) || 120_000);
  const url = (slug) => `${origin}/${prefix}/${slug}/`;
  const route = (slug) => `${prefix}/${slug}/`;
  const archive = (id, releaseId) => `${RELEASES}/${id}/${releaseId}/`;
  const archiveUrl = (id, releaseId) => `${origin}/${archive(id, releaseId)}`;
  const id = (publication) => String(publication.id).toLowerCase();
  let tail = Promise.resolve();
  const serialized = (work) => { const result = tail.then(work, work); tail = result.catch(() => {}); return result; };

  async function readInventory() {
    const blob = await storage.get(INVENTORY);
    if (!blob) return { inventory: EMPTY(), etag: null };
    let value;
    try { value = JSON.parse(blob.body.toString('utf8')); } catch { throw Error(`The site inventory (${INVENTORY}) is not valid JSON. Nothing was changed.`); }
    return { inventory: normalizeInventory(value), etag: blob.etag };
  }
  const writeInventory = (inventory, { etag, leaseId, ifNoneMatch }) => storage.put(INVENTORY, Buffer.from(JSON.stringify(inventory, null, 2) + '\n'),
    { contentType: 'application/json', cacheControl: 'no-cache', ifMatch: etag, ifNoneMatch, leaseId });

  /** Runs one change under the inventory lease; waits a bounded time for another writer and never breaks its lease. */
  async function locked(log, work) {
    if (!(await storage.get(INVENTORY))) {
      try { await writeInventory(EMPTY(), { ifNoneMatch: '*' }); } catch (error) { if (!(error instanceof Conflict)) throw error; }
      // The empty inventory is created only when absent: a concurrent creator wins and its content stays.
      if (!(await storage.get(INVENTORY))) throw Error('The site inventory could not be created.');
    }
    const deadline = now() + lockWaitMs;
    let leaseId = await storage.acquireLease(INVENTORY, LEASE_SECONDS);
    if (!leaseId) log('Another publish to this site is in progress; waiting for it to finish.');
    while (!leaseId) {
      if (now() >= deadline) throw Error('Another publish to this site is still in progress. Nothing was changed; try again when it finishes.');
      await sleep(3000);
      leaseId = await storage.acquireLease(INVENTORY, LEASE_SECONDS);
    }
    let renewError = null;
    const renew = setInterval(() => storage.renewLease(INVENTORY, leaseId).catch((error) => { renewError = error; }), (LEASE_SECONDS / 3) * 1000);
    renew.unref?.();
    try {
      const { inventory, etag } = await readInventory();
      const commit = async (next) => {
        if (renewError) throw Error('The lock on the site was lost; another writer may have changed it.');
        return writeInventory(next, { etag, leaseId });
      };
      return await work(inventory, commit);
    } finally {
      clearInterval(renew);
      await storage.releaseLease(INVENTORY, leaseId).catch(() => {});
    }
  }

  function owner(inventory, publication) {
    const collision = inventory.publications.find((p) => p.slug === publication.slug && p.id !== id(publication));
    if (collision) throw Error(`The route ${publication.slug} belongs to another app. Choose another slug.`);
    return inventory.publications.find((p) => p.id === id(publication)) ?? null;
  }
  const catalogOf = (inventory, publication) => inventory.catalogs.find((c) => c.publicationId === id(publication)) ?? { publicationId: id(publication), releases: [], requested: null };
  const withCatalog = (inventory, catalog) => ({ ...inventory, catalogs: [...inventory.catalogs.filter((c) => c.publicationId !== catalog.publicationId), catalog].filter((c) => c.releases.length).sort((a, b) => a.publicationId.localeCompare(b.publicationId)) });
  const withRecord = (inventory, publicationId, record) => ({ ...inventory, publications: [...inventory.publications.filter((p) => p.id !== publicationId), ...(record ? [record] : [])].sort((a, b) => a.slug.localeCompare(b.slug)) });
  function assertRevision(inventory, publication, expectedRevision) {
    if (expectedRevision !== null && expectedRevision !== undefined && expectedRevision !== catalogRevision(inventory, id(publication)))
      throw Error('The release history changed since it was read. Nothing was changed; review it and try again.');
  }

  /** Uploads a build as a retained release and reads its sizes and digests back. An incomplete archive is removed. */
  async function uploadRelease(publication, build, version, log) {
    const releaseId = `${now().toString(36)}-${build.contentHash.slice(0, 12)}`;
    const base = archive(id(publication), releaseId);
    log(`Uploading ${build.files.length} files to ${base}`);
    try {
      for (const file of build.files) await storage.put(base + file.path, file.body, { contentType: contentType(file.path), cacheControl: cacheControl(file.path) });
      const listed = new Map((await storage.list(base)).map((blob) => [blob.name.slice(base.length), blob]));
      for (const file of build.files) {
        const blob = listed.get(file.path);
        if (!blob || blob.size !== file.body.length || (blob.md5 && blob.md5 !== md5(file.body))) throw Error(`${file.path} did not arrive intact.`);
      }
    } catch (error) {
      log('The upload failed; removing the incomplete archive. The live app was not touched.');
      for (const blob of await storage.list(base).catch(() => [])) await storage.delete(blob.name).catch(() => {});
      throw error;
    }
    return { releaseId, version, contentHash: build.contentHash, indexHash: build.indexHash, createdMs: now(), files: build.files.map((f) => ({ path: f.path, size: f.body.length, md5: md5(f.body) })) };
  }

  /** The retained archive still holds exactly the release's files. */
  async function assertIntact(publication, release) {
    const base = archive(id(publication), release.releaseId);
    const listed = new Map((await storage.list(base)).map((blob) => [blob.name.slice(base.length), blob]));
    for (const file of release.files) {
      const blob = listed.get(file.path);
      if (!blob || blob.size !== file.size || (blob.md5 && blob.md5 !== file.md5)) throw Error(`The retained release ${release.version ?? '(unversioned)'} is damaged (${file.path}). Nothing was changed.`);
    }
  }

  /** Copies a retained release to the route: every file but the entry document first, the entry document last. */
  async function materialize(publication, release, slug) {
    const from = archive(id(publication), release.releaseId), to = route(slug);
    for (const file of release.files.filter((f) => f.path !== 'index.html')) await storage.copy(from + file.path, to + file.path);
    await storage.copy(from + 'index.html', to + 'index.html');
  }
  async function removeRoute(slug, keep = new Set()) {
    const base = route(slug);
    // Entry document first, so a half-removed route never serves an app with missing files.
    const blobs = (await storage.list(base)).map((b) => b.name.slice(base.length)).filter((name) => !keep.has(name));
    for (const name of [...blobs.filter((n) => n === 'index.html'), ...blobs.filter((n) => n !== 'index.html')]) await storage.delete(base + name);
  }

  async function served(slug, indexHash) {
    try {
      const response = await fetchImpl(`${url(slug)}?xrb-verify=${now().toString(36)}`, { cache: 'no-store', redirect: 'manual' });
      if (indexHash === null) return response.status === 404;
      return response.status === 200 && sha256(Buffer.from(await response.arrayBuffer())) === indexHash;
    } catch { return false; }
  }
  async function waitServed(slug, indexHash, log) {
    const deadline = now() + verifyTimeoutMs;
    log(indexHash ? `Checking that ${url(slug)} serves the new app` : `Checking that ${url(slug)} is gone`);
    for (;;) {
      if (await served(slug, indexHash)) return;
      if (now() >= deadline) throw Error(indexHash
        ? `${url(slug)} did not serve the new app within ${Math.round(verifyTimeoutMs / 1000)} s. A cache in front of the site may still hold the old one.`
        : `${url(slug)} still answers after ${Math.round(verifyTimeoutMs / 1000)} s. A cache in front of the site may still hold it.`);
      await sleep(Math.min(5000, Math.max(1, deadline - now())));
    }
  }

  /**
   * Makes `release` live at the publication's route, verifies it, commits the inventory and only then removes files
   * the release lacks. A failure after the route changed restores the previous live release (or removes the route).
   */
  async function deploy(inventory, commit, publication, catalog, release, card, log) {
    const previous = inventory.publications.find((p) => p.id === id(publication)) ?? null;
    // The previous release is looked up in the catalog as stored: an unversioned update drops it from the new one.
    const previousRelease = previous && catalogOf(inventory, publication).releases.find((r) => r.releaseId === previous.releaseId);
    if (previous?.slug !== publication.slug && (await storage.list(route(publication.slug))).length)
      throw Object.assign(Error(`The route ${publication.slug} holds files that no app owns. Nothing was changed; remove them or choose another slug.`), { uncommitted: true });
    /** Puts the previous app back at the route (or removes the route when there was none) and rethrows. */
    async function restore(error) {
      log('Publishing failed; restoring the previous app.');
      try {
        if (previousRelease && previous.slug === publication.slug) {
          await materialize(publication, previousRelease, publication.slug);
          await removeRoute(publication.slug, new Set(previousRelease.files.map((f) => f.path)));
          await waitServed(publication.slug, previousRelease.indexHash, log);
        } else await removeRoute(publication.slug);
      } catch (restoreError) {
        throw Object.assign(Error(`${error.message} Restoring the previous app also failed: ${restoreError.message}`), { uncommitted: error.uncommitted });
      }
      throw error;
    }
    log(`Copying ${release.version ?? 'the app'} to ${route(publication.slug)}`);
    try {
      await materialize(publication, release, publication.slug);
      await waitServed(publication.slug, release.indexHash, log);
    } catch (error) {
      // Nothing was committed: the caller may remove the new release's archive.
      error.uncommitted = true;
      await restore(error);
    }
    const record = { id: id(publication), slug: publication.slug, releaseId: release.releaseId, publishedMs: now(), ...cardRecord(card) };
    // A failed commit leaves the inventory naming the previous release, so the route must serve it again. Whether the
    // write reached storage is unknown, so the new archive is kept (unlisted bytes, never a listed broken release).
    try { await commit(withRecord(withCatalog(inventory, catalog), id(publication), record)); }
    catch (error) { await restore(error); }
    // Committed: the new release is live and retained. Cleanup that fails only leaves extra files, so it is a warning.
    try {
      if (previous && previous.slug !== publication.slug) await removeRoute(previous.slug);
      else await removeRoute(publication.slug, new Set(release.files.map((f) => f.path)));
    } catch (error) { log(`Warning: the new app is live, but removing old files failed: ${error.message}`); }
    return record;
  }

  async function releasePublish({ app, publication, version, expectedRevision, card, log }, legacy = false) {
    if (!legacy && !stableVersion(version)) throw Error('The version must be a stable three-part version such as 1.2.0.');
    const build = await buildFiles(app);
    return locked(log, async (inventory, commit) => {
      owner(inventory, publication);
      assertRevision(inventory, publication, expectedRevision);
      let catalog = catalogOf(inventory, publication);
      const existing = legacy ? null : catalog.releases.find((r) => r.version === version) ?? null;
      if (legacy && catalog.releases.some((r) => r.version !== null)) throw Error('This app has versioned releases here; publish a new version instead of an unversioned update.');
      if (existing && existing.contentHash !== build.contentHash) throw Error(`Version ${version} is already retained with different output; choose a new version.`);
      const top = catalog.releases.map((r) => r.version).filter(stableVersion).sort(compareVersions).at(-1);
      if (!legacy && !existing && top && compareVersions(version, top) <= 0) throw Error(`Version ${version} is not above the highest retained version ${top}.`);
      let release = existing;
      if (release) { await assertIntact(publication, release); log(`Version ${version} is already retained with identical output; deploying it.`); }
      else {
        release = await uploadRelease(publication, build, legacy ? null : version, log);
        catalog = { ...catalog, releases: [...catalog.releases, release] };
      }
      // An unversioned update replaces the previous unversioned release once the new one is live.
      const replaced = legacy ? catalog.releases.filter((r) => r.version === null && r.releaseId !== release.releaseId) : [];
      catalog = { ...catalog, releases: catalog.releases.filter((r) => !replaced.includes(r)), requested: legacy ? null : { releaseId: release.releaseId, at: now() } };
      try { await deploy(inventory, commit, publication, catalog, release, card, log); }
      catch (error) {
        // Only a failure before the commit may remove the new archive; afterwards it may be live.
        if (!existing && error.uncommitted) for (const blob of await storage.list(archive(id(publication), release.releaseId)).catch(() => [])) await storage.delete(blob.name).catch(() => {});
        throw error;
      }
      try { for (const old of replaced) for (const blob of await storage.list(archive(id(publication), old.releaseId))) await storage.delete(blob.name); }
      catch (error) { log(`Warning: the new app is live, but removing the replaced release failed: ${error.message}`); }
      log(`Published ${url(publication.slug)}${legacy ? '' : ` as ${version}`}`);
      return { url: url(publication.slug), link: url(publication.slug), releaseId: release.releaseId, version: release.version };
    });
  }

  return {
    name: 'azure',
    label: 'Azure',
    origin,
    routePrefix: prefix,
    validate(publication) {
      const errors = [];
      if (!UUID.test(publication.id ?? '')) errors.push({ field: 'id', message: 'publication ID is invalid' });
      if (!publication.slug) errors.push({ field: 'slug', message: 'Azure publishes each app at its own route; enter a slug' });
      else if (!SLUG.test(publication.slug)) errors.push({ field: 'slug', message: 'slug must use lower-case words separated by single hyphens' });
      return errors;
    },
    async status(publication) {
      try {
        const { inventory } = await readInventory();
        const record = inventory.publications.find((p) => p.id === id(publication));
        const collision = inventory.publications.find((p) => p.slug === publication.slug && p.id !== id(publication));
        if (!record) return { state: collision ? 'failed' : 'unpublished', selectedUrl: url(publication.slug), ...(collision ? { error: `The route ${publication.slug} belongs to another app.` } : {}) };
        const release = catalogOf(inventory, publication).releases.find((r) => r.releaseId === record.releaseId);
        const base = { selectedUrl: url(publication.slug), deployedUrl: url(record.slug), deployedSlug: record.slug, publishedMs: record.publishedMs, link: url(record.slug) };
        return await served(record.slug, release.indexHash) ? { state: 'published', ...base }
          : { state: 'failed', ...base, error: `${url(record.slug)} does not serve the last published app.` };
      } catch (error) {
        return { state: 'unavailable', selectedUrl: url(publication.slug), error: error.message };
      }
    },
    publish(options) { return serialized(() => releasePublish({ ...options, version: null, expectedRevision: null }, true)); },
    unpublish({ publication, log }) {
      return serialized(() => locked(log, async (inventory, commit) => {
        const record = inventory.publications.find((p) => p.id === id(publication));
        if (!record) return {};
        await removeRoute(record.slug);
        // Retained releases stay; only the live route and the deployment decision go.
        const catalog = catalogOf(inventory, publication);
        try { await commit(withRecord(withCatalog(inventory, { ...catalog, requested: null }), id(publication), null)); }
        catch (error) {
          // The inventory still names the live release: serve it again so route and inventory agree.
          log('Saving the site inventory failed; putting the app back.');
          const live = catalog.releases.find((r) => r.releaseId === record.releaseId);
          try { await materialize(publication, live, record.slug); }
          catch (restoreError) { throw Error(`${error.message} Putting the app back also failed: ${restoreError.message}`); }
          throw error;
        }
        await waitServed(record.slug, null, log);
        log(`Unpublished ${url(record.slug)}`);
        return {};
      }));
    },
    releases: {
      async catalog(publication) {
        const { inventory } = await readInventory();
        const catalog = catalogOf(inventory, publication);
        const record = inventory.publications.find((p) => p.id === id(publication));
        const live = record ? catalog.releases.find((r) => r.releaseId === record.releaseId) : null;
        const verified = live ? await served(record.slug, live.indexHash) : false;
        return {
          revision: catalogRevision(inventory, id(publication)),
          releases: catalog.releases.map((r) => ({ releaseId: r.releaseId, version: r.version, digest: r.contentHash, createdMs: r.createdMs, url: archiveUrl(id(publication), r.releaseId) })),
          requestedReleaseId: catalog.requested?.releaseId ?? null,
          liveReleaseId: verified ? live.releaseId : null,
          legacyLive: false,
        };
      },
      publish(options) { return serialized(() => releasePublish(options)); },
      activate({ publication, releaseId, expectedRevision, card, log }) {
        return serialized(() => locked(log, async (inventory, commit) => {
          owner(inventory, publication);
          assertRevision(inventory, publication, expectedRevision);
          const catalog = catalogOf(inventory, publication);
          const release = catalog.releases.find((r) => r.releaseId === releaseId);
          if (!release) throw Error('That release is not retained for this app.');
          await assertIntact(publication, release);
          await deploy(inventory, commit, publication, { ...catalog, requested: { releaseId, at: now() } }, release, card, log);
          log(`${release.version ?? 'The unversioned release'} is live at ${url(publication.slug)}`);
          return { url: url(publication.slug), link: url(publication.slug), releaseId, version: release.version };
        }));
      },
      delete({ publication, releaseId, expectedRevision, log }) {
        return serialized(() => locked(log, async (inventory, commit) => {
          assertRevision(inventory, publication, expectedRevision);
          const catalog = catalogOf(inventory, publication);
          const release = catalog.releases.find((r) => r.releaseId === releaseId);
          if (!release) throw Error('That release is not retained for this app.');
          const label = release.version ?? 'The unversioned release';
          if (inventory.publications.some((p) => p.id === id(publication) && p.releaseId === releaseId)) throw Error(`${label} is live; activate another release or unpublish before deleting it.`);
          if (catalog.requested?.releaseId === releaseId) throw Error(`${label} is the requested deployment; activate another release before deleting it.`);
          // The catalog forgets it first, so an interrupted removal leaves unlisted bytes, never a listed broken release.
          await commit(withCatalog(inventory, { ...catalog, releases: catalog.releases.filter((r) => r.releaseId !== releaseId) }));
          for (const blob of await storage.list(archive(id(publication), releaseId))) await storage.delete(blob.name);
          log(`${label} deleted; the live app is unchanged.`);
          return {};
        }));
      },
    },
  };
}
