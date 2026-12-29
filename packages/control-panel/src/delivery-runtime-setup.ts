// Before Build: a runtime generation the package needs but nobody prepared yet is prepared by the plugin that declares it.
// Resolution itself stays data only (delivery-prerequisites.ts); this step runs first, in the Build job, and only for
// a missing or outdated generation of a plugin that exports a preparation. Everything else stays blocked as before.
import fs from 'node:fs/promises';
import { pluginApiPath } from './plugin-api-location.ts';
import { pathToFileURL } from 'node:url';
import { exclusion, readDeliveryPlan, selectedDeliveryNodes, type DeliveryNode, type DeliveryOwner, type DeliveryUse } from './delivery-prerequisites.ts';
import { deliveryRuntimeDeclaration } from './delivery-runtime.ts';
import { meshUserRoot, resolveMeshRuntime } from './hand-mesh-runtime.ts';
import { resolvePluginCatalog, type PluginCatalog } from './extension-catalog.ts';
import { resolvePluginModule } from './component-resolver.ts';

/** A plugin exports its runtime preparation under this name (xrb-plugin.json `exports`). */
export const DELIVERY_RUNTIME_SETUP_EXPORT = 'delivery-runtime-setup';

/**
 * What the plugin's `prepare` receives. It writes the generation `runtime.id/runtime.generation` under `userRoot`,
 * with its receipt, from files on this machine; the panel checks the receipt afterwards.
 */
export interface DeliveryRuntimePreparation {
  node: { id: string; label: string; runtime: { id: string; generation: string; program: string } };
  /** The plugin's settings for each app role that selected this runtime. */
  settings: Record<string, unknown>[];
  owner: string; sourceRoot: string; dependencyRoot: string; userRoot: string; core: string; workspace: string; pluginApi: string;
  log(line: string): void; signal?: AbortSignal;
}
interface PreparationModule { prepare(options: DeliveryRuntimePreparation): Promise<unknown> }

/** One preparation per generation at a time: a second Build waits for the first one's result. */
const running = new Map<string, Promise<void>>();

interface RuntimeContext { core: string; workspace: string; signal?: AbortSignal }
interface PendingRuntime { owner: DeliveryOwner; settings: Record<string, unknown>[]; node: DeliveryNode; userRoot: string; ready(): Promise<true | Error>; reason: Error }

/** Each runtime generation the package needs that is missing or does not check, with the plugin's settings for it. */
async function* runtimeGaps(owners: DeliveryOwner[], use: DeliveryUse, context: RuntimeContext): AsyncGenerator<PendingRuntime> {
  const grouped = new Map<string, { owner: DeliveryOwner; settings: Record<string, unknown>[] }>();
  for (const owner of owners) {
    const prior = grouped.get(owner.key);
    if (prior) prior.settings.push(owner.settings); else grouped.set(owner.key, { owner, settings: [owner.settings] });
  }
  for (const { owner, settings } of grouped.values()) {
    context.signal?.throwIfAborted();
    const plan = await readDeliveryPlan(owner);
    for (const node of selectedDeliveryNodes(owner, plan, settings, use)) {
      if (node.kind !== 'runtime' || exclusion(node, settings, use)) continue;
      const userRoot = owner.userRoot ?? meshUserRoot();
      const runtimeOwner = { owner: owner.key, sourceRoot: owner.sourceRoot, declaration: deliveryRuntimeDeclaration(node) };
      const ready = (): Promise<true | Error> => resolveMeshRuntime(runtimeOwner, { verify: true, userRoot, signal: context.signal }).then(() => true as const, (error: Error) => { context.signal?.throwIfAborted(); return error; });
      const state = await ready();
      if (state !== true) yield { owner, settings, node, userRoot, ready, reason: state };
    }
  }
}

/** The plugin's preparation for a runtime it declares; without one the resolution reports the prerequisite as blocked. */
async function runtimePreparation(gap: PendingRuntime, context: RuntimeContext, catalog: { value?: PluginCatalog }) {
  catalog.value ??= await resolvePluginCatalog(context.workspace, context.core, true);
  const plugin = catalog.value.selected.find(candidate => candidate.key === gap.owner.key);
  const declaration = plugin?.meta.exports?.[DELIVERY_RUNTIME_SETUP_EXPORT];
  return plugin && declaration ? { plugin, declaration, catalog: catalog.value } : null;
}

/** Labels of the runtimes the package needs that a plugin can prepare now: the Build check of the preparation list. */
export async function pendingDeliveryRuntimes(owners: DeliveryOwner[], use: DeliveryUse, context: RuntimeContext): Promise<string[]> {
  const labels: string[] = [], catalog: { value?: PluginCatalog } = {};
  for await (const gap of runtimeGaps(owners, use, context))
    if (await runtimePreparation(gap, context, catalog)) labels.push(`${gap.node.label} (${gap.node.runtime!.id}/${gap.node.runtime!.generation})`);
  return labels;
}

export async function prepareDeliveryRuntimes(owners: DeliveryOwner[], use: DeliveryUse, context: RuntimeContext & { log(line: string): void }) {
  const catalog: { value?: PluginCatalog } = {};
  for await (const gap of runtimeGaps(owners, use, context)) {
    const { owner, settings, node, userRoot } = gap;
    const found = await runtimePreparation(gap, context, catalog);
    if (!found) continue;
    const { plugin, declaration } = found;
    const key = `${userRoot}\0${node.runtime!.id}\0${node.runtime!.generation}`.toLowerCase();
    const pending = running.get(key) ?? (async () => {
      context.log(`preparing ${node.label} (${node.runtime!.id}/${node.runtime!.generation}) from files on this machine`);
      const resolved = await resolvePluginModule(plugin, plugin.sourceRoot, declaration, context.workspace, context.core, found.catalog);
      const stat = await fs.stat(resolved.file);
      const module = await import(`${pathToFileURL(resolved.file).href}?delivery-runtime-setup=${stat.mtimeMs}-${stat.size}`) as Partial<PreparationModule>;
      if (typeof module.prepare !== 'function') throw new Error(`${node.label}: the plugin's runtime preparation has no prepare function`);
      await module.prepare({ node: preparedNode(node), settings: structuredClone(settings), owner: owner.key, sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, userRoot,
        core: context.core, pluginApi: pluginApiPath(context.core), workspace: context.workspace, log: context.log, signal: context.signal });
    })().finally(() => running.delete(key));
    running.set(key, pending);
    await pending;
    const after = await gap.ready();
    if (after !== true) throw new Error(`${node.label}: prepared, but the result does not check: ${after.message}`);
    context.log(`prepared ${node.label} (${node.runtime!.id}/${node.runtime!.generation})`);
  }
}

const preparedNode = (node: DeliveryNode) => ({ id: node.id, label: node.label, runtime: { ...node.runtime! } });
