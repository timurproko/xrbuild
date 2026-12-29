import { installedCatalog } from './service-artifacts.ts';
import { declarationKey, type DeclarationOutcome } from './plugin-reload.ts';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { effectiveSettings, type SettingValue } from './plugin-manager.ts';
import { containedModule, containedPath, pluginDeclarationDir, pluginPackageDirs, pluginPreferenceValues, resolvePluginCatalog, type PluginCatalog, type ResolvedPlugin } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { pluginServiceContext, type PluginServiceContext } from './plugin-service.ts';
import { loadedFrom, type LoadedFrom } from './plugin-reload.ts';

export interface PublicationIdentity { id: string; slug: string }
/**
 * How a launcher presents an app: one contract for the panel's preview list and for every publisher's inventory,
 * so a card looks the same in Develop, on a local destination and on production without rebuilding the app.
 */
export interface PublicationCard {
  name: string;
  description: string;
  icon: {
    /** true: the generated default icon (the panel's sphere in `color`/`shape`); false: the project's own image */
    default: boolean;
    color: string;
    shape: string;
    /** whether the build ships a 3D icon (`icon.js`) a launcher can render */
    model: boolean;
  };
}
const CARD_TOKEN = /^[a-z][a-z0-9-]{0,31}$/;
/** A card as stored by a publisher, validated so a malformed inventory never reaches a launcher as truth. */
export function cardProblem(value: unknown): string | null {
  const card = value as Partial<PublicationCard> | null;
  if (!card || typeof card !== 'object') return 'card must be an object';
  if (typeof card.name !== 'string' || !card.name.trim() || card.name.length > 120) return 'card.name must be a short non-empty string';
  if (typeof card.description !== 'string' || card.description.length > 400) return 'card.description must be a string of at most 400 characters';
  const icon = card.icon as Partial<PublicationCard['icon']> | undefined;
  if (!icon || typeof icon !== 'object' || typeof icon.default !== 'boolean' || typeof icon.model !== 'boolean'
    || typeof icon.color !== 'string' || !CARD_TOKEN.test(icon.color) || typeof icon.shape !== 'string' || !CARD_TOKEN.test(icon.shape)) return 'card.icon must name default, model, color and shape';
  return null;
}
export interface PublisherError { field: string; message: string }
export interface PublisherStatus {
  /** `checking`: set by the panel while a publisher's first status is still being read */
  state: 'unpublished' | 'pending' | 'published' | 'failed' | 'unavailable' | 'checking';
  selectedUrl: string;
  deployedUrl?: string;
  deployedSlug?: string;
  publishedMs?: number;
  operation?: string;
  error?: string;
  link?: string;
  associations?: number;
}
export interface PublisherResult { url?: string; link?: string }
/** One immutable retained release of a publication at a publisher. */
export interface PublisherRelease {
  /** Publisher-issued opaque ID: never a path or a URL for the caller. */
  releaseId: string;
  /** Stable three-part semantic version; null for a captured legacy (unversioned) deployment. */
  version: string | null;
  /** Content digest of the retained output. */
  digest: string;
  createdMs: number;
  /** Public HTTPS URL where the retained output can be previewed without deploying it, when the publisher serves archives. */
  url?: string;
}
export interface PublisherReleaseCatalog {
  /** Precondition token for this identity's release decision; changes whenever the catalog or its decision changes. */
  revision: string;
  releases: PublisherRelease[];
  /** The release the latest decision asked to deploy, or null without a versioned decision. */
  requestedReleaseId: string | null;
  /** The release verified live at the canonical route, or null (unpublished, unverified or legacy). */
  liveReleaseId: string | null;
  /** True when a verified deployment exists at the route that no retained release describes (legacy, unversioned). */
  legacyLive: boolean;
}
export interface PublisherReleaseResult extends PublisherResult { releaseId: string; version: string | null }
/** Optional complete versioned-release capability of a publisher. */
export interface PublisherReleases {
  /** Read-only: never migrates or writes remote state. */
  catalog(publication: PublicationIdentity): Promise<PublisherReleaseCatalog>;
  /** Version-aware publish of a verified build at the canonical route, retaining previous releases. */
  publish(o: { app: string; publication: PublicationIdentity; version: string; expectedRevision: string | null; card?: PublicationCard; log(message: string): void }): Promise<PublisherReleaseResult>;
  /** Deploys the exact retained bytes of an owned release at the canonical route; never rebuilds. The card is the current manifest's. */
  activate(o: { publication: PublicationIdentity; releaseId: string; expectedRevision: string | null; card?: PublicationCard; log(message: string): void }): Promise<PublisherReleaseResult>;
  /** Removes an owned retained release that is neither live nor requested, with its archive; never touches the live route. */
  delete(o: { publication: PublicationIdentity; releaseId: string; expectedRevision: string | null; log(message: string): void }): Promise<PublisherResult>;
}
/** A publisher account as the panel shows it; never a credential. */
export interface PublisherAccountStatus {
  state: 'signedIn' | 'signedOut' | 'unavailable';
  /** Display name of the signed-in account. */
  name?: string;
  /** One short line under the name, for example the directory. */
  detail?: string;
  /** Why the account is unavailable or what to do, in plain words. */
  problem?: string;
}
/** Optional sign-in of a publisher that publishes as the person using the panel. The panel stores no credential. */
export interface PublisherAccount {
  /** Read-only and fast: never opens a browser or a login. */
  status(): Promise<PublisherAccountStatus>;
  /** Interactive sign-in; runs as a panel job and honours the signal (Cancel). */
  signIn(o: { log(message: string): void; signal: AbortSignal }): Promise<void>;
  signOut(o: { log(message: string): void }): Promise<void>;
}
/** Readiness of a publisher's own prerequisite, the same shape as packager setup. */
export interface PublisherSetupStatus {
  state: 'ready' | 'setup-required' | 'blocked';
  reason?: string;
  /** Label of the action that makes it ready when that is not installing a tool, for example "Enable website hosting". */
  action?: string;
}
export interface Publisher {
  /** Stable manifest identifier. */
  name: string;
  /** Optional user-facing name. */
  label?: string;
  origin: string;
  routePrefix?: string;
  /** False while a destination still needs explicit user configuration; its origin is then not a real destination. */
  configured?: boolean;
  /** Bounded user-facing reason shown while `configured` is false. */
  configurationProblem?: string;
  validate(publication: PublicationIdentity): PublisherError[];
  status(publication: PublicationIdentity): Promise<PublisherStatus>;
  /** Optional, read-only: the identity and route of every app already published at this destination. */
  identities?(): Promise<PublicationIdentity[]>;
  publish(o: { app: string; publication: PublicationIdentity; card?: PublicationCard; log(message: string): void }): Promise<PublisherResult>;
  unpublish(o: { publication: PublicationIdentity; log(message: string): void }): Promise<PublisherResult>;
  /** Complete versioned-release capability; a legacy publisher omits it and keeps Publish/Unpublish only. */
  releases?: PublisherReleases;
  /** Optional sign-in (status, sign in, sign out); a publisher without it has no account controls. */
  account?: PublisherAccount;
  /** Optional prerequisite check, declared together with `setup`: read-only and fast, never installs. */
  setupStatus?(): Promise<PublisherSetupStatus>;
  /** Installs the prerequisite when the person chooses Install; runs as a panel job and honours the signal. */
  setup?(o: { log(message: string): void; signal: AbortSignal }): Promise<void>;
}
/** Why a declared account capability is incomplete, or null when absent or complete. */
export function accountCapabilityProblem(value: unknown): string | null {
  const account = (value as { account?: unknown } | null)?.account;
  if (account === undefined) return null;
  if (!account || typeof account !== 'object') return 'account must be an object with status, signIn and signOut';
  const missing = ['status', 'signIn', 'signOut'].filter((key) => typeof (account as Record<string, unknown>)[key] !== 'function');
  return missing.length ? `account capability is incomplete: missing ${missing.join(', ')}` : null;
}
/** Why declared setup hooks are incomplete (both or neither), or null. */
export function setupCapabilityProblem(value: unknown): string | null {
  const p = value as { setup?: unknown; setupStatus?: unknown } | null;
  if (p?.setup === undefined && p?.setupStatus === undefined) return null;
  return typeof p?.setup === 'function' && typeof p?.setupStatus === 'function' ? null : 'setup needs both setupStatus and setup';
}
/** Bounded single-line text from a plugin, or undefined. */
const plainText = (value: unknown, max: number): string | undefined =>
  typeof value === 'string' && value.trim() && value.length <= max && !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : undefined;
/** An account status as the publisher returned it, reduced to the documented bounded fields. */
export function normalizeAccountStatus(value: unknown): PublisherAccountStatus {
  const v = value as Partial<PublisherAccountStatus> | null;
  if (!v || typeof v !== 'object' || !['signedIn', 'signedOut', 'unavailable'].includes(v.state as string))
    return { state: 'unavailable', problem: 'The publisher returned an invalid account status.' };
  const name = plainText(v.name, 200), detail = plainText(v.detail, 200), problem = plainText(v.problem, 300);
  if (v.state === 'signedIn' && !name) return { state: 'unavailable', problem: 'The publisher returned an invalid account status.' };
  return { state: v.state as PublisherAccountStatus['state'], ...(name ? { name } : {}), ...(detail ? { detail } : {}), ...(problem ? { problem } : {}) };
}
/** A setup status as the publisher returned it, reduced to the documented bounded fields. */
export function normalizeSetupStatus(value: unknown): PublisherSetupStatus {
  const v = value as Partial<PublisherSetupStatus> | null;
  if (!v || typeof v !== 'object' || !['ready', 'setup-required', 'blocked'].includes(v.state as string))
    return { state: 'blocked', reason: 'The publisher returned an invalid prerequisite status.' };
  const reason = plainText(v.reason, 300), action = plainText(v.action, 40);
  return { state: v.state as PublisherSetupStatus['state'], ...(reason ? { reason } : {}), ...(action && v.state === 'setup-required' ? { action } : {}) };
}
/** Settles a plugin's promise within `ms`, so one slow plugin cannot hold discovery. */
async function within<T>(work: () => Promise<T>, ms: number, fallback: (error: Error) => T): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([Promise.resolve().then(work), new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), ms); timer.unref?.(); })]);
  } catch (error) { return fallback(error as Error); } finally { clearTimeout(timer); }
}
export async function readSetupStatus(publisher: Publisher): Promise<PublisherSetupStatus | undefined> {
  if (!publisher.setupStatus) return undefined;
  return within(async () => normalizeSetupStatus(await publisher.setupStatus!()), STATUS_TIMEOUT_MS, () => ({ state: 'blocked', reason: 'Could not check the prerequisite. Try again later.' }));
}
export async function readAccountStatus(publisher: Publisher): Promise<PublisherAccountStatus | undefined> {
  if (!publisher.account) return undefined;
  return within(async () => normalizeAccountStatus(await publisher.account!.status()), STATUS_TIMEOUT_MS, () => ({ state: 'unavailable', problem: 'Could not read the sign-in. Try again later.' }));
}
const STATUS_TIMEOUT_MS = 20000;
/**
 * The publisher as the panel uses it: one that cannot publish yet (prerequisite missing, signed out or account
 * unavailable) reports itself not configured, so the Publish tab shows its usual block and Configure link.
 */
function withReadiness(publisher: Publisher, setup: PublisherSetupStatus | undefined, account: PublisherAccountStatus | undefined): Publisher {
  const name = publisher.label ?? publisher.name;
  const reason = setup && setup.state !== 'ready' ? setup.reason ?? `Install the prerequisite of ${name} in Settings to publish here.`
    : account && account.state !== 'signedIn' ? account.state === 'signedOut' ? `Sign in to ${name} in Settings to publish here.` : account.problem ?? `The ${name} sign-in is unavailable.`
    : null;
  if (!reason || publisher.configured === false) return publisher;
  // Methods keep running on the plugin's own object (the prototype); only the two readiness fields are shadowed.
  return Object.create(publisher, { configured: { value: false, enumerable: true }, configurationProblem: { value: reason, enumerable: true } }) as Publisher;
}
/** Why a declared release capability is incomplete, or null when absent or complete. */
export function releaseCapabilityProblem(value: unknown): string | null {
  const releases = (value as { releases?: unknown } | null)?.releases;
  if (releases === undefined) return null;
  if (!releases || typeof releases !== 'object') return 'releases must be an object with catalog, publish, activate and delete';
  const missing = ['catalog', 'publish', 'activate', 'delete'].filter((key) => typeof (releases as Record<string, unknown>)[key] !== 'function');
  return missing.length ? `releases capability is incomplete: missing ${missing.join(', ')}` : null;
}
const RELEASE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
export const releaseIdProblem = (value: unknown): string | null => typeof value === 'string' && RELEASE_ID.test(value) ? null : 'release ID must be a publisher-issued identifier';
/**
 * An address a published app can be served from: https, or http on this computer's loopback (127.0.0.1, localhost,
 * [::1]), which browsers treat as a secure context, so WebXR works there without a certificate.
 */
export function secureAppAddress(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    if (url.username || url.password) return false;
    return url.protocol === 'https:' || url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  } catch { return false; }
}
/** A catalog as the publisher returned it, validated so a malformed provider answer never reaches the UI as truth. */
export function normalizeReleaseCatalog(value: unknown): PublisherReleaseCatalog {
  const c = value as Partial<PublisherReleaseCatalog> | null;
  if (!c || typeof c !== 'object' || typeof c.revision !== 'string' || !c.revision || !Array.isArray(c.releases)) throw new Error('release catalog is malformed');
  const releases = c.releases.map((item) => {
    const r = item as Partial<PublisherRelease>;
    if (!r || releaseIdProblem(r.releaseId) || (r.version !== null && r.version !== undefined && (typeof r.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(r.version)))
      || typeof r.digest !== 'string' || !/^[0-9a-f]{16,128}$/.test(r.digest) || !Number.isFinite(r.createdMs)
      || (r.url !== undefined && !secureAppAddress(r.url))) throw new Error('release catalog entry is malformed');
    return { releaseId: r.releaseId!, version: r.version ?? null, digest: r.digest, createdMs: r.createdMs!, ...(r.url ? { url: r.url } : {}) };
  });
  const ids = new Set(releases.map((r) => r.releaseId));
  if (ids.size !== releases.length) throw new Error('release catalog has duplicate release IDs');
  const ref = (id: unknown, what: string) => {
    if (id === null || id === undefined) return null;
    if (typeof id !== 'string' || !ids.has(id)) throw new Error(`release catalog ${what} names an unknown release`);
    return id;
  };
  return { revision: c.revision, releases, requestedReleaseId: ref(c.requestedReleaseId, 'request'), liveReleaseId: ref(c.liveReleaseId, 'live release'), legacyLive: c.legacyLive === true };
}
/** `setting` is the plugin runtime setting that enables this publisher, when its declaration names one. */
export interface PublisherDiscovery {
  /** What became of each declaration the plugins made, so a swap tells a failed load from a removed or disabled declaration. */
  declarations?: DeclarationOutcome[];
  found: Array<{ publisher: Publisher; dir: string; plugin?: ResolvedPlugin; setting?: string; declaration?: string;
    /** Where it was loaded from: the plugin folder inside an application component generation, or null from source. */
    loaded?: LoadedFrom;
    /** Prerequisite and sign-in as read at discovery; the panel discovers again after Install, Sign in or Sign out. */
    setup?: PublisherSetupStatus; account?: PublisherAccountStatus;
    /** Options of the plugin's `choice` config fields, from its service module's `configChoices`. */
    configChoices?: (key: string, values: Record<string, SettingValue>) => Promise<unknown> }>;
  problems: string[];
}
function isPublisherDeclaration(value: unknown): value is { module: string; setting?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as Record<string, unknown>;
  return typeof item.module === 'string' && (item.setting === undefined || typeof item.setting === 'string' && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(item.setting));
}
function isPublisher(value: unknown): value is Publisher {
  const p = value as Partial<Publisher> | null;
  if (!p || typeof p.name !== 'string' || !/^[a-z0-9-]+$/.test(p.name) || (p.label !== undefined && (typeof p.label !== 'string' || !p.label.trim())) || typeof p.origin !== 'string') return false;
  if (p.configured !== undefined && typeof p.configured !== 'boolean') return false;
  if (p.configurationProblem !== undefined && (typeof p.configurationProblem !== 'string' || !p.configurationProblem.trim() || p.configurationProblem.length > 300 || /[\x00-\x1f\x7f]/.test(p.configurationProblem))) return false;
  try {
    const origin = new URL(p.origin);
    if (!secureAppAddress(p.origin) || (p.routePrefix !== undefined && !/^[a-z0-9-]+$/.test(p.routePrefix))) return false;
  } catch { return false; }
  return typeof p.validate === 'function' && typeof p.status === 'function' && typeof p.publish === 'function' && typeof p.unpublish === 'function';
}
export async function discoverPublishers(workspace: string, core?: string): Promise<PublisherDiscovery> {
  return discoverPublishersWithCatalog(workspace, core);
}

export async function discoverPublishersWithCatalog(workspace: string, core: string | undefined, prepared?: PluginCatalog): Promise<PublisherDiscovery> {
  const catalog = prepared ?? await installedCatalog(workspace, core);
  const found: PublisherDiscovery['found'] = [], problems = [...catalog.problems], prefs = catalog.prefs;
  const candidates = (await Promise.all(catalog.selected.map(async plugin => (await pluginPackageDirs(plugin)).map(dir => ({ plugin, dir }))))).flat();
  const conflicts = new Set<string>(), declarations: DeclarationOutcome[] = [];
  for (const { plugin, dir } of candidates) {
    let config: { publisher?: unknown; publishers?: unknown; reload?: unknown };
    try { config = (JSON.parse(await fs.readFile(await containedPath(pluginDeclarationDir(plugin, dir), 'package.json'), 'utf8')) as { xrBuild?: { publisher?: unknown; publishers?: unknown } }).xrBuild ?? {}; }
    catch { continue; }
    if (config.publisher === undefined && config.publishers === undefined) continue;
    const where = `${plugin.origin}:${path.relative(plugin.workspaceRoot, dir)}`;
    // A declaration that cannot be read as a list of modules cannot be told apart from its services: it fails for the whole folder.
    const invalid = () => declarations.push({ key: declarationKey(plugin, dir), outcome: 'failed' });
    if (config.publisher !== undefined && config.publishers !== undefined) { invalid(); problems.push(`${where}: declare publisher or publishers, not both`); continue; }
    let modules: Array<{ module: string; setting?: string }>;
    if (config.publisher !== undefined) {
      if (typeof config.publisher !== 'string') { invalid(); problems.push(`${where}: xrBuild.publisher must be a module path`); continue; }
      modules = [{ module: config.publisher }];
    } else if (!Array.isArray(config.publishers) || !config.publishers.length || config.publishers.length > 8 || !config.publishers.every(isPublisherDeclaration)) {
      invalid(); problems.push(`${where}: xrBuild.publishers must contain 1–8 {module, setting?} entries`); continue;
    } else modules = config.publishers;
    const settings = effectiveSettings(plugin.meta.settings ?? [], pluginPreferenceValues(plugin, prefs));
    for (const declaration of modules) {
      const key = declarationKey(plugin, dir, declaration.module);
      if (declaration.setting && settings[declaration.setting] === false) { declarations.push({ key, outcome: 'disabled' }); continue; }
      try {
        const resolved = await resolvePluginModule(plugin, dir, declaration.module, workspace, core, catalog), file = resolved.file;
        const mod = await import(pathToFileURL(file).href) as { publisher?: unknown; default?: unknown; createPublisher?: (context: PluginServiceContext) => unknown; configChoices?: (context: PluginServiceContext, key: string, values: Record<string, SettingValue>) => unknown };
        if (plugin.meta.config !== undefined && typeof mod.createPublisher !== 'function') throw new Error('a publisher with user config must export createPublisher(context)');
        const legacy = mod.publisher ?? mod.default;
        const useFactory = plugin.meta.config !== undefined || legacy === undefined;
        const publisher = useFactory && typeof mod.createPublisher === 'function' ? await mod.createPublisher(await pluginServiceContext(plugin, workspace, core, resolved.runtimeRoot)) : legacy;
        if (!isPublisher(publisher)) throw new Error('the module does not export a publisher (name, HTTPS or loopback origin, validate, status, publish, unpublish)');
        const capability = releaseCapabilityProblem(publisher) ?? accountCapabilityProblem(publisher) ?? setupCapabilityProblem(publisher);
        if (capability) throw new Error(`${publisher.name}: ${capability}`);
        if (found.some((item) => item.publisher.name === publisher.name) || conflicts.has(publisher.name)) {
          conflicts.add(publisher.name);
          throw new Error(`conflicting publishers named "${publisher.name}": all implementations are unavailable`);
        }
        // Both are read: a prerequisite may be a step after sign-in (the publisher reports its account unavailable while
        // the tool it signs in with is missing).
        const setup = await readSetupStatus(publisher);
        const account = await readAccountStatus(publisher);
        const choices = typeof mod.configChoices === 'function' ? mod.configChoices : null;
        found.push({ publisher: withReadiness(publisher, setup, account), dir, plugin, declaration: key, ...(declaration.setting ? { setting: declaration.setting } : {}),
          loaded: loadedFrom(plugin, dir, resolved.runtimeRoot, config),
          ...(setup ? { setup } : {}), ...(account ? { account } : {}),
          ...(choices ? { configChoices: async (key: string, values: Record<string, SettingValue>) => choices(await pluginServiceContext(plugin, workspace, core, resolved.runtimeRoot), key, values) } : {}) });
      } catch (error) { problems.push(`${where}: ${(error as Error).message}`); declarations.push({ key, outcome: 'failed' }); }
    }
  }
  const kept = found.filter(item => !conflicts.has(item.publisher.name));
  for (const item of found) declarations.push({ key: item.declaration!, outcome: kept.includes(item) ? 'loaded' : 'failed' });
  return { found: kept, declarations, problems };
}
/** A publisher that reports it still needs configuration; publishers omitting the field are configured. */
export const publisherUnconfigured = (publisher: Pick<Publisher, 'configured' | 'configurationProblem'>): string | null =>
  publisher.configured === false ? publisher.configurationProblem ?? 'This publisher is not configured' : null;
export const publisherFor = (discovery: PublisherDiscovery, name: string) => discovery.found.find((item) => item.publisher.name === name) ?? null;
export function publicationUrl(publisher: Pick<Publisher, 'origin' | 'routePrefix'>, slug: string): string {
  const prefix = `/${(publisher.routePrefix ?? 'apps').replace(/^\/+|\/+$/g, '')}/`;
  return new URL(`${prefix}${slug ? `${slug}/` : ''}`, publisher.origin.endsWith('/') ? publisher.origin : `${publisher.origin}/`).href;
}
