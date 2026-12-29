// Before Build: every declared dependency that a used plugin's payload projects must be present and match its pins.
// Resolution (plugin-payload.ts) only reads them; this step runs first, in the Build job: the declaring plugin prepares a
// missing one through its export, and without that export Build names it instead of failing mid-resolution.
import fs from 'node:fs/promises';
import { pluginApiPath } from './plugin-api-location.ts';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { exclusion, readDeliveryPlan, readDeliveryJson, selectedDeliveryNodes, type DeliveryOwner, type DeliveryUse } from './delivery-prerequisites.ts';
import { dependencyMember, dependencyProjection, type PayloadDependency } from './dependency-payload.ts';
import { digest, plainPath, RUNTIME_MANIFEST, type PluginPayloadContext } from './package-content.ts';
import { meshUserRoot } from './hand-mesh-runtime.ts';
import { resolvePluginCatalog, type PluginCatalog } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';
import { loadVendorPathExceptions } from './vendor-path-reviews.ts';

/** A plugin exports its dependency preparation under this name (xrb-plugin.json `exports`). */
export const DELIVERY_DEPENDENCY_SETUP_EXPORT = 'delivery-dependency-setup';

/**
 * What the plugin's `prepare` receives. It writes `dependencyRoot/<dependency.dest>` so that every pinned file in
 * `deps.lock.json` matches, logging download size and source before it fetches anything; the panel checks the pins
 * afterwards. A preparation may download, unlike a runtime preparation, which uses only files on this machine.
 */
export interface DeliveryDependencyPreparation {
  dependency: PayloadDependency;
  owner: string; sourceRoot: string; dependencyRoot: string; userRoot: string; core: string; workspace: string; pluginApi: string;
  log(line: string): void; signal?: AbortSignal;
}
interface DependencyPreparationModule { prepare(options: DeliveryDependencyPreparation): Promise<unknown> }

/** The result of checking one declared dependency: ready, or needed with the reason. */
export type DependencyCheck = { ready: true } | { ready: false; reason: string };

/** A declared dependency an owner's used payload projects. */
export interface UsedDependency { owner: DeliveryOwner; dependency: PayloadDependency }

const MESH_PAYLOAD = 'xrb-mesh-payload.json';
const missing = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
async function readJson(file: string) {
  return JSON.parse(await fs.readFile(await plainPath(file), 'utf8'));
}
function sources(declaration: unknown) {
  return Array.isArray(declaration) ? declaration : (declaration as { sources?: unknown } | null)?.sources;
}

// Messages from this step name the plugin and the dependency, never an absolute path: a filesystem error names its
// file, so it is replaced by what was being read. A drive letter inside a URL scheme (`https://`) is not a path, a POSIX
// path needs two segments (`/home/user`, not `/api`), and a spawn error's program name (`tar`) is not absolute.
const absolutePath = /(?<![a-z0-9+.-])[a-z]:[\\/]|\\\\|(?:^|[\s'"(=])\/[^\s/'")]+\/[^\s/'")]/i;
function portable(error: unknown, unreadable: string) {
  const message = (error as Error)?.message ?? String(error), file = (error as NodeJS.ErrnoException)?.path;
  return (typeof file === 'string' && (path.win32.isAbsolute(file) || path.posix.isAbsolute(file))) || absolutePath.test(message) ? unreadable : message;
}
function failure(owner: DeliveryOwner, id: string, error: unknown, unreadable: string, signal?: AbortSignal, step = ''): Error {
  signal?.throwIfAborted();
  return new Error(`${owner.key}: dependency ${id}: ${step}${portable(error, unreadable)}`, { cause: error });
}

/**
 * Checks one declared dependency of a plugin (`deps.json` id) against its pins in `deps.lock.json`: an archive by its
 * `.fetched-sha256` stamp, a file or directory by every pinned member's bytes. Extra files are not read; the payload
 * never ships an unpinned file anyway. A broken declaration throws; a missing or different dependency is `needed`.
 */
export async function checkPluginDependency(owner: PluginPayloadContext, id: string, signal?: AbortSignal): Promise<DependencyCheck> {
  const projection = dependencyProjection(sources(await readJson(path.join(owner.sourceRoot, 'deps.json'))), id, owner.dependencyRoot);
  const pins: Record<string, unknown> = await readJson(path.join(owner.sourceRoot, 'deps.lock.json'));
  const { dependency } = projection;
  try {
    if (dependency.kind === 'archive') {
      const pin = pins[`archive:${id}`];
      if (typeof pin !== 'string' || !/^[a-f0-9]{64}$/.test(pin)) throw new Error(`dependency ${id} has no archive pin in deps.lock.json`);
      const stamp = (await fs.readFile(await plainPath(path.join(projection.root, '.fetched-sha256')), 'utf8')).trim();
      return stamp === pin ? { ready: true } : { ready: false, reason: `${dependency.dest} is a different archive than its pin` };
    }
    const members = projection.file !== undefined ? [projection.file]
      : Object.keys(pins).filter(key => key.startsWith(`${dependency.dest}/`)).map(key => key.slice(dependency.dest.length + 1)).sort();
    if (!members.length) throw new Error(`dependency ${id} has no pinned files in deps.lock.json`);
    for (const member of members) {
      signal?.throwIfAborted();
      const { source, key } = dependencyMember(projection, member);
      if (typeof pins[key] !== 'string') throw new Error(`dependency ${id} has no pin for ${key}`);
      const hash = await digest(source, signal).catch(error => { if (missing(error)) return null; throw error; });
      if (hash === null) return { ready: false, reason: `${key} is missing` };
      if (hash !== pins[key]) return { ready: false, reason: `${key} differs from its pin` };
    }
    return { ready: true };
  } catch (error) {
    signal?.throwIfAborted();
    if (missing(error)) return { ready: false, reason: `${dependency.dest} is missing` };
    if (/regular and unlinked|regular unlinked file/.test((error as Error).message)) return { ready: false, reason: `${dependency.dest} holds a link or a non-file where a pinned file belongs` };
    throw error;
  }
}

/**
 * The payload manifests Build reads for this owner and app use: its included delivery nodes, or else its version 2 bin
 * inventory and, for a selected mesh layer, its `xrb-mesh-payload.json`. A declaration or payload that cannot be read
 * projects nothing here: resolution reads it next and blocks Build with its own message, which names the prerequisite
 * and keeps absolute paths out.
 */
async function usedPayloads(owner: DeliveryOwner, settings: Record<string, unknown>[], use: DeliveryUse, mesh: boolean, signal?: AbortSignal): Promise<unknown[]> {
  const unread = () => { signal?.throwIfAborted(); return null; };
  const plan = await readDeliveryPlan(owner).catch(() => { signal?.throwIfAborted(); return null; });
  if (!plan) return [];
  if (plan.graph) {
    const payloads: unknown[] = [];
    for (const node of selectedDeliveryNodes(owner, plan, settings, use)) {
      if (node.kind === 'external' || !node.payload || exclusion(node, settings, use)) continue;
      const payload = await readDeliveryJson(path.join(owner.sourceRoot, node.payload)).then(read => read.value, unread);
      if (payload !== null) payloads.push(payload);
    }
    return payloads;
  }
  const read = (file: string) => readDeliveryJson(file).then(read => read.value, unread);
  const values = [await read(path.join(owner.bin, RUNTIME_MANIFEST)), mesh ? await read(path.join(owner.sourceRoot, MESH_PAYLOAD)) : null];
  return values.filter(value => (value as { version?: unknown } | null)?.version === 2);
}

/** Lists the declared dependencies projected by the payloads of the plugins an app uses, once per owner and id. */
export async function usedPluginDependencies(owners: DeliveryOwner[], use: DeliveryUse, signal?: AbortSignal): Promise<UsedDependency[]> {
  const grouped = new Map<string, { owner: DeliveryOwner; settings: Record<string, unknown>[]; mesh: boolean }>();
  for (const owner of owners) {
    const prior = grouped.get(owner.key), mesh = !!owner.consumer?.startsWith('mesh:');
    if (prior) { prior.settings.push(owner.settings); prior.mesh ||= mesh; } else grouped.set(owner.key, { owner, settings: [owner.settings], mesh });
  }
  const used: UsedDependency[] = [];
  for (const { owner, settings, mesh } of grouped.values()) {
    signal?.throwIfAborted();
    const ids = new Set<string>();
    for (const payload of await usedPayloads(owner, settings, use, mesh, signal)) {
      const files = (payload as { files?: unknown } | null)?.files;
      if (Array.isArray(files))
        for (const entry of files) if (typeof entry?.from === 'string' && entry.from.startsWith('dependency:')) ids.add(entry.from.slice(11));
      // Resolution also reads the pinned dependency file behind every reviewed vendor path, so its dependency is used too.
      const reviews = (payload as { vendorPathExceptions?: unknown } | null)?.vendorPathExceptions;
      // Unreadable reviews project nothing here, like an unreadable payload: resolution blocks Build with its own message.
      const declaration = reviews === undefined ? undefined : await loadVendorPathExceptions(reviews, owner, signal).then(loaded => loaded.declaration, () => { signal?.throwIfAborted(); return undefined; });
      for (const review of declaration?.files ?? []) ids.add(review.dependency);
    }
    if (!ids.size) continue;
    const [first] = ids;
    const declared = sources(await readJson(path.join(owner.sourceRoot, 'deps.json'))
      .catch(error => { throw failure(owner, first, error, 'deps.json is missing or unreadable', signal); }));
    for (const id of ids) {
      try { used.push({ owner, dependency: dependencyProjection(declared, id, owner.dependencyRoot).dependency }); }
      catch (error) { throw failure(owner, id, error, 'its deps.json declaration is unreadable', signal); }
    }
  }
  return used;
}

/** Checks a used dependency like `checkPluginDependency`; an error names its plugin and dependency, never an absolute path. */
export async function checkUsedDependency({ owner, dependency }: UsedDependency, signal?: AbortSignal): Promise<DependencyCheck> {
  return checkPluginDependency(owner, dependency.id, signal)
    .catch(error => { throw failure(owner, dependency.id, error, 'deps.json, deps.lock.json or a pinned file is unreadable', signal); });
}

/** One preparation per dependency destination at a time: a second Build waits for the first one's result. */
const running = new Map<string, Promise<void>>();

/**
 * Checks every declared dependency of the plugins the app uses. A missing or different one is prepared by the plugin
 * that declares it, through its `delivery-dependency-setup` export, and checked again; without that export Build
 * stops here, before resolution, naming the dependency, its plugin and the next step.
 */
export async function prepareDeliveryDependencies(owners: DeliveryOwner[], use: DeliveryUse, context: { core: string; workspace: string; log(line: string): void; signal?: AbortSignal }) {
  let catalog: PluginCatalog | undefined;
  for (const used of await usedPluginDependencies(owners, use, context.signal)) {
    const { owner, dependency } = used;
    context.signal?.throwIfAborted();
    const check = await checkUsedDependency(used, context.signal);
    if (check.ready) continue;
    catalog ??= await resolvePluginCatalog(context.workspace, context.core, true);
    const plugin = catalog.selected.find(candidate => candidate.key === owner.key);
    const declaration = plugin?.meta.exports?.[DELIVERY_DEPENDENCY_SETUP_EXPORT];
    if (!plugin || !declaration) throw new Error(`${owner.key}: dependency ${dependency.id} is not prepared (${check.reason}); prepare it with the plugin's documented step, then Build again`);
    const key = `${path.resolve(owner.dependencyRoot)}\0${dependency.dest}`.toLowerCase();
    const pending = running.get(key) ?? (async () => {
      context.log(`preparing dependency ${dependency.id} of ${owner.key} (${check.reason})`);
      const resolved = await resolvePluginModule(plugin, plugin.sourceRoot, declaration, context.workspace, context.core, catalog);
      const stat = await fs.stat(resolved.file);
      const module = await import(`${pathToFileURL(resolved.file).href}?delivery-dependency-setup=${stat.mtimeMs}-${stat.size}`) as Partial<DependencyPreparationModule>;
      if (typeof module.prepare !== 'function') throw new Error(`the plugin's dependency preparation has no prepare function`);
      await module.prepare({ dependency: { ...dependency }, owner: owner.key, sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, userRoot: owner.userRoot ?? meshUserRoot(),
        core: context.core, pluginApi: pluginApiPath(context.core), workspace: context.workspace, log: context.log, signal: context.signal });
    })().finally(() => running.delete(key));
    running.set(key, pending);
    await pending.catch(error => { throw failure(owner, dependency.id, error, 'a file could not be read or written', context.signal, 'preparation failed: '); });
    const after = await checkUsedDependency(used, context.signal);
    if (!after.ready) throw new Error(`${owner.key}: dependency ${dependency.id} was prepared, but it does not match its pins: ${after.reason}`);
    context.log(`prepared dependency ${dependency.id} of ${owner.key}`);
  }
}
