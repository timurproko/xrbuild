// Headset publication freshness: a published-only platform (Headset) packages the app's live HTTPS page, so Build needs
// that page to be the app as it is now. A successful Publish records what it published (a receipt) in the selected
// workspace; status reads compare that record with the live release and the app's current inputs and never write.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildInventory } from './embedded-inputs.ts';
import { embeddedWorkspacePlan } from './embedded-workspace.ts';
import { assertWritablePath } from './project-access.ts';
import { defaultEntry, projectManifest, type Manifest, type Project } from './projects.ts';
import { isRuntimeFile } from './app-runtime.ts';
import type { XrInputs } from './hand-policy-document.ts';
import type { StampedControllerMapping } from './controller-mapping-document.ts';
import { normalizeReleaseCatalog, publicationUrl, publisherFor, publisherUnconfigured, type Publisher, type PublisherDiscovery, type PublisherStatus } from './publishers.ts';

export const RECEIPT_DIR = 'config/publication/headset';
const MAX_ENTRIES = 16;

/** The exact page texts; `label` is the platform's display name (Headset). */
export const publicationMessages = (label = 'Headset') => ({
  unpublished: `Publish this app before building for ${label}.`,
  changed: `App changed since publishing. Publish again before building for ${label}.`,
  pending: 'Checking the app\'s publication…',
});

export type LiveToken = { kind: 'release'; releaseId: string } | { kind: 'legacy'; publishedMs: number };
export interface ReceiptKey { project: string; publisher: string; publication: string; route: string }
export interface ReceiptEntry { token: LiveToken; inputs: string; app: string; recordedMs: number }
interface ReceiptFile { version: 1; key: ReceiptKey; entries: ReceiptEntry[] }

export type PublicationState =
  /** The live HTTPS page is the app as it is now, with these Run values and mappings. */
  | { state: 'current'; launchUrl: string; publication: { publisher: string; id: string }; token: LiveToken; inputs: string }
  /** Never published, or not live at the selected route. */
  | { state: 'unpublished'; reason: string }
  /** Live, but the app, its Headset Run values or its mappings differ from what was published, or nothing records it. */
  | { state: 'changed'; reason: string }
  /** A deployment is in progress or the status is not known yet. */
  | { state: 'pending'; reason: string }
  /** The status can't be read, the route is not usable HTTPS, or the record is unreadable. */
  | { state: 'unavailable'; reason: string };

/** Effective values a Headset package launches with, as stamped into the published page. */
export interface HeadsetEffective { headsetInputs?: XrInputs; controllerMapping?: StampedControllerMapping | null; handPolicy?: string; handProfile?: unknown }

// ----- Input identity ---------------------------------------------------------------------------------------------

/** Generated, dependency-install, editor and secret folders/files: never published app source. */
const OMIT = new Set(['.app-runtime', '.git', '.gitmodules', '.xrbuild', '.artifacts', '.xrb', 'node_modules', 'dist', 'build', 'builds', 'coverage', '.cache', '.vite', 'recordings', 'logs', '.vscode', '.idea']);
const omitted = (name: string) => OMIT.has(name.toLowerCase()) || /^\.xrb-manifest-.*\.tmp$/i.test(name) || /^\.env(?:\.|$)/i.test(name)
  || /\.(?:pem|key|pfx|p12|jks|keystore|log)$/i.test(name) || ['.npmrc', '.pnpmfile.cjs', 'pnpmfile.cjs', '.ds_store', 'thumbs.db'].includes(name.toLowerCase());
/**
 * Manifest members that never change the published page: package identity and options per platform (`plugins`, which
 * also held the obsolete Embed choice), the selected platform/target and per-platform Run memory, desktop-only run
 * settings, host arguments and the publication record itself (its route is part of the receipt key). Headset Run values
 * (`headset`), the mapping ID and the Input list and Hands preset are replaced by the effective values stamped into the
 * page (inputs, mapping bindings, hand policy and profile), so a saved default never reads as a change.
 */
const MANIFEST_EXCLUDED = new Set(['plugins', 'platform', 'target', 'platformSettings', 'publication', 'headset', 'controllerMapping', 'inputs', 'input', 'handPreset', 'display', 'monitor', 'fullscreen', 'flat', 'host', 'catalog']);
/** Core packages an app build resolves (runtime, SDK, UI kit, React bindings, icon): their package file and sources. */
const CORE_PACKAGES = ['runtime', 'sdk', 'ui-kit', 'react', 'app-icon'];

const sha = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
/** JSON with sorted object keys, so equal values always hash alike. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().filter(key => (value as Record<string, unknown>)[key] !== undefined).map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
const relativeOf = (root: string, file: string) => path.relative(root, file).split(path.sep).join('/');
async function fileDigest(file: string): Promise<string> {
  return fs.readFile(file).then(sha, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return 'absent'; throw error; });
}

/** The app's own source (its package and lock files included), without its manifest, generated output or installs. */
async function sourceIdentity(core: string, p: Project, m: Manifest): Promise<string> {
  const root = p.workingRoot ?? p.dir;
  const entry = relativeOf(root, path.resolve(p.dir, m.entry ?? defaultEntry(m.kind)));
  const manifestFile = relativeOf(root, path.join(p.dir, projectManifest(p)));
  // An effective (embedded) working copy excludes what its own workspace plan generates.
  const planned = p.workingRoot && m.scripts?.build ? (await embeddedWorkspacePlan(core, p.workingRoot)).excluded : [];
  const excluded = [manifestFile, ...planned, ...(m.scripts?.build && entry ? [entry] : [])];
  const include = (relative: string) => !omitted(path.posix.basename(relative)) && !excluded.some(value => value && (relative === value || relative.startsWith(`${value}/`)));
  const source = (await buildInventory(root, true, [], undefined, include)).fingerprint;
  // A static app (no build script) publishes its output folder as authored: those bytes are source.
  const output = !m.scripts?.build && entry && !entry.startsWith('..') ? (await buildInventory(path.join(root, entry), true, [], undefined, relative => !omitted(path.posix.basename(relative)))).fingerprint : '';
  return sha(`${p.workingRoot ? 'effective' : 'ordinary'}\0${source}\0${output}`);
}

/** Lock and package files of the shared dependency root an ordinary app installs from (no checkout path). */
async function dependencyIdentity(dependencyRoot: string): Promise<string> {
  const files = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package-lock.json'];
  return sha((await Promise.all(files.map(async name => `${name}\0${await fileDigest(path.join(dependencyRoot, name))}`))).join('\n'));
}

/** The runtime and core packages' bytes, by package-relative name: a moved checkout with the same bytes is the same. */
async function coreIdentity(core: string): Promise<string> {
  const parts: string[] = [];
  for (const name of CORE_PACKAGES) {
    const root = path.join(core, 'packages', name);
    const present = await fs.lstat(root).then(stat => stat.isDirectory(), () => false);
    if (!present) { parts.push(`${name}\0absent`); continue; }
    const tree = await buildInventory(root, true, ['test'], undefined, relative => !omitted(path.posix.basename(relative)) && relative !== 'test' && !relative.startsWith('test/'));
    const files = name === 'runtime' ? tree.files.filter(isRuntimeFile) : tree.files.filter(file => file === 'package.json' || file.startsWith('src/'));
    parts.push(`${name}\0${sha(files.map(file => `${file}\0${tree.hashes[file]}`).join('\n'))}`);
  }
  return sha(parts.join('\n'));
}

/** Publication-relevant manifest metadata (name, description, icon, inputs, cursor, components…), canonical. */
export function manifestIdentity(m: Manifest): string {
  return sha(canonical(Object.fromEntries(Object.entries(m).filter(([key]) => !MANIFEST_EXCLUDED.has(key)))));
}

/** Effective Headset Run values, resolved mapping bindings (with their revision) and hand policy; never IDs or preset names. */
export function effectiveIdentity(effective: HeadsetEffective): string {
  return sha(canonical({ headsetInputs: effective.headsetInputs ?? null, controllerMapping: effective.controllerMapping ?? null, handPolicy: effective.handPolicy ?? null, handProfile: effective.handProfile ?? null }));
}

/**
 * Everything that decides the published page's bytes, as one identity: app source and dependency locks, the core
 * runtime bytes, publication-relevant metadata, and the effective Headset values and mappings stamped into the page.
 * Package-only identity (ID, title, version), the obsolete Embed choice, generated output and caches are excluded.
 */
export async function headsetInputIdentity(core: string, dependencyRoot: string, p: Project, m: Manifest, effective: HeadsetEffective): Promise<string> {
  const [source, dependencies, runtime] = await Promise.all([sourceIdentity(core, p, m), p.workingRoot ? Promise.resolve('working-copy') : dependencyIdentity(dependencyRoot), coreIdentity(core)]);
  return sha(canonical({ version: 1, source, dependencies, runtime, manifest: manifestIdentity(m), effective: effectiveIdentity(effective) }));
}

/** The project's stable catalog key (`workspace:<id>` or `bundled:<id>`), whichever way the project was read. */
export const publicationProjectKey = (p: Pick<Project, 'key' | 'id' | 'origin'>) => p.key ?? (p.origin === 'bundled' ? p.id : `workspace:${p.id}`);

// ----- Receipts ---------------------------------------------------------------------------------------------------

export class ReceiptError extends Error {}
const receiptFile = (workspace: string, key: ReceiptKey) => path.join(workspace, RECEIPT_DIR, `${sha(canonical(key)).slice(0, 40)}.json`);
const sameToken = (a: LiveToken, b: LiveToken) => a.kind === b.kind && (a.kind === 'release' ? a.releaseId === (b as typeof a).releaseId : a.publishedMs === (b as typeof a).publishedMs);
function validToken(value: unknown): value is LiveToken {
  const t = value as Partial<{ kind: string; releaseId: unknown; publishedMs: unknown }> | null;
  return !!t && (t.kind === 'release' && typeof t.releaseId === 'string' && t.releaseId.length > 0 && t.releaseId.length <= 200
    || t.kind === 'legacy' && typeof t.publishedMs === 'number' && Number.isFinite(t.publishedMs));
}
function validReceipt(value: unknown, key: ReceiptKey): value is ReceiptFile {
  const r = value as Partial<ReceiptFile> | null;
  return !!r && r.version === 1 && canonical(r.key) === canonical(key) && Array.isArray(r.entries) && r.entries.length <= MAX_ENTRIES
    && r.entries.every(e => !!e && validToken(e.token) && typeof e.inputs === 'string' && /^[a-f0-9]{64}$/.test(e.inputs) && typeof e.app === 'string' && /^[a-f0-9]{64}$/.test(e.app) && typeof e.recordedMs === 'number');
}

/** Read-only. Missing: null. Unreadable or foreign: ReceiptError (the file is kept for the person to inspect). */
export async function readReceipt(core: string, workspace: string, key: ReceiptKey): Promise<ReceiptFile | null> {
  const file = receiptFile(workspace, key);
  assertWritablePath(core, workspace, file);
  let text: string;
  try { text = await fs.readFile(file, 'utf8'); } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null; throw error; }
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  if (!validReceipt(parsed, key)) throw new ReceiptError(`The Headset publication record ${path.relative(workspace, file)} is unreadable. Move it aside to keep it, then publish again.`);
  return parsed;
}

/** After a successful Publish only: add the live token's entry (newest first, bounded), atomically under a lock. */
export async function recordReceipt(core: string, workspace: string, key: ReceiptKey, entry: ReceiptEntry): Promise<void> {
  const file = receiptFile(workspace, key), lock = `${file}.lock`, temp = `${file}.${randomUUID()}.tmp`;
  assertWritablePath(core, workspace, file); await fs.mkdir(path.dirname(file), { recursive: true });
  const lease = await fs.open(lock, 'wx', 0o600).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'EEXIST') throw new ReceiptError(`The Headset publication record is locked (${path.relative(workspace, lock)}); verify its writer stopped before removing the lock`);
    throw error;
  });
  try {
    const current = await readReceipt(core, workspace, key);
    const entries = [entry, ...(current?.entries ?? []).filter(e => !sameToken(e.token, entry.token))].slice(0, MAX_ENTRIES);
    assertWritablePath(core, workspace, temp);
    await fs.writeFile(temp, JSON.stringify({ version: 1, key, entries } satisfies ReceiptFile, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    await fs.rename(temp, file);
  } finally { await fs.rm(temp, { force: true }); await lease.close(); await fs.unlink(lock); }
}

// ----- Live publication -------------------------------------------------------------------------------------------

export interface LivePublication { publisher: Publisher; key: ReceiptKey; launchUrl: string; identity: { id: string; slug: string }; publication: { publisher: string; id: string }; status: PublisherStatus }
export type LiveResult = { live: LivePublication } | { state: Exclude<PublicationState, { state: 'current' }> };

const cleanHttps = (value: string) => { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash; } catch { return false; } };

/** The selected publisher's live HTTPS route for the app, never a caller-supplied address. */
export async function livePublication(projectKey: string, m: Manifest, publishers: PublisherDiscovery, label = 'Headset'): Promise<LiveResult> {
  const text = publicationMessages(label), publication = m.publication;
  const found = publication && publisherFor(publishers, publication.publisher);
  if (!publication || !found) return { state: { state: 'unpublished', reason: text.unpublished } };
  const unconfigured = publisherUnconfigured(found.publisher);
  if (unconfigured) return { state: { state: 'unpublished', reason: `${text.unpublished} ${unconfigured}` } };
  let status: PublisherStatus;
  try { status = await found.publisher.status({ id: publication.id, slug: publication.slug }); }
  catch (error) { return { state: { state: 'unavailable', reason: `Publication status is unavailable: ${(error as Error).message}` } }; }
  if (status.state === 'pending' || status.state === 'checking') return { state: { state: 'pending', reason: text.pending } };
  if (status.state === 'failed' || status.state === 'unavailable') return { state: { state: 'unavailable', reason: `Publication status is ${status.state}${status.error ? `: ${status.error}` : ''}. Open Publish to check it.` } };
  if (status.state !== 'published' || (status.deployedSlug !== undefined && status.deployedSlug !== publication.slug)) return { state: { state: 'unpublished', reason: text.unpublished } };
  const launchUrl = publicationUrl(found.publisher, publication.slug);
  if (!cleanHttps(launchUrl)) return { state: { state: 'unavailable', reason: `${label} needs an HTTPS publication; this publisher serves ${new URL(launchUrl).origin}. Choose an HTTPS publisher in Publish.` } };
  return { live: { publisher: found.publisher, launchUrl, status, identity: { id: publication.id, slug: publication.slug }, publication: { publisher: publication.publisher, id: publication.id },
    key: { project: projectKey, publisher: publication.publisher, publication: publication.id, route: launchUrl } } };
}

/** The release (or legacy deployment) live now; 'pending' while a requested release is not live yet; null: unverifiable. */
export async function liveToken(live: LivePublication): Promise<LiveToken | 'pending' | null> {
  if (live.publisher.releases) {
    const catalog = normalizeReleaseCatalog(await live.publisher.releases.catalog(live.identity));
    if (catalog.liveReleaseId) return { kind: 'release', releaseId: catalog.liveReleaseId };
    if (catalog.requestedReleaseId) return 'pending';
    if (!catalog.legacyLive) return null;
  }
  return typeof live.status.publishedMs === 'number' && Number.isFinite(live.status.publishedMs) ? { kind: 'legacy', publishedMs: live.status.publishedMs } : null;
}

/**
 * The one check the page and Build admission share. Read-only: it never writes a receipt or the project, so a pending
 * release that becomes live is current on the next check without a second Publish.
 */
export async function headsetPublicationState(o: {
  core: string; workspace: string; projectKey: string; manifest: Manifest; publishers: PublisherDiscovery; label?: string;
  inputs: () => Promise<string>;
}): Promise<PublicationState> {
  const text = publicationMessages(o.label);
  const found = await livePublication(o.projectKey, o.manifest, o.publishers, o.label);
  if ('state' in found) return found.state;
  const { live } = found;
  let token: LiveToken | 'pending' | null;
  try { token = await liveToken(live); }
  catch (error) { return { state: 'unavailable', reason: `Release history is unavailable: ${(error as Error).message}` }; }
  if (token === 'pending') return { state: 'pending', reason: text.pending };
  if (!token) return { state: 'changed', reason: text.changed };
  let receipt: ReceiptFile | null;
  try { receipt = await readReceipt(o.core, o.workspace, live.key); }
  catch (error) { return { state: 'unavailable', reason: (error as Error).message }; }
  const entry = receipt?.entries.find(e => sameToken(e.token, token));
  if (!entry) return { state: 'changed', reason: text.changed };
  let inputs: string;
  try { inputs = await o.inputs(); }
  catch (error) { return { state: 'unavailable', reason: `The app's current inputs can't be read: ${(error as Error).message}` }; }
  if (inputs !== entry.inputs) return { state: 'changed', reason: text.changed };
  return { state: 'current', launchUrl: live.launchUrl, publication: live.publication, token, inputs };
}
