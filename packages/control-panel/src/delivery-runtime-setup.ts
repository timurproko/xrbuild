// Before Build: a runtime generation the package needs but nobody prepared yet is prepared by the plugin that declares it.
// Resolution itself stays data only (delivery-prerequisites.ts); this step runs first, in the Build job, and only for
// a missing or outdated generation of a plugin that exports a preparation. Everything else stays blocked as before.
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { exclusion, readDeliveryDeclaration, type DeliveryNode, type DeliveryOwner, type DeliveryUse } from './delivery-prerequisites.ts';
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
  owner: string; sourceRoot: string; dependencyRoot: string; userRoot: string; core: string; workspace: string;
  log(line: string): void; signal?: AbortSignal;
}
interface PreparationModule { prepare(options: DeliveryRuntimePreparation): Promise<unknown> }

/** One preparation per generation at a time: a second Build waits for the first one's result. */
const running = new Map<string, Promise<void>>();

export async function prepareDeliveryRuntimes(owners: DeliveryOwner[], use: DeliveryUse, context: { core: string; workspace: string; log(line: string): void; signal?: AbortSignal }) {
  const grouped = new Map<string, { owner: DeliveryOwner; settings: Record<string, unknown>[] }>();
  for (const owner of owners) {
    const prior = grouped.get(owner.key);
    if (prior) prior.settings.push(owner.settings); else grouped.set(owner.key, { owner, settings: [owner.settings] });
  }
  let catalog: PluginCatalog | undefined;
  for (const { owner, settings } of grouped.values()) {
    context.signal?.throwIfAborted();
    const parsed = await readDeliveryDeclaration(owner);
    if (!parsed) continue;
    for (const node of parsed.declaration.nodes) {
      if (node.kind !== 'runtime' || exclusion(node, settings, use)) continue;
      const userRoot = owner.userRoot ?? meshUserRoot();
      const runtimeOwner = { owner: owner.key, sourceRoot: owner.sourceRoot, declaration: deliveryRuntimeDeclaration(node) };
      const ready = (): Promise<true | Error> => resolveMeshRuntime(runtimeOwner, { verify: true, userRoot, signal: context.signal }).then(() => true as const, (error: Error) => { context.signal?.throwIfAborted(); return error; });
      if (await ready() === true) continue;
      catalog ??= await resolvePluginCatalog(context.workspace, context.core, true);
      const plugin = catalog.selected.find(candidate => candidate.key === owner.key);
      const declaration = plugin?.meta.exports?.[DELIVERY_RUNTIME_SETUP_EXPORT];
      // Without a preparation the resolution reports this prerequisite as blocked, as it always did.
      if (!plugin || !declaration) continue;
      const key = `${userRoot}\0${node.runtime!.id}\0${node.runtime!.generation}`.toLowerCase();
      const pending = running.get(key) ?? (async () => {
        context.log(`preparing ${node.label} (${node.runtime!.id}/${node.runtime!.generation}) from files on this machine`);
        const resolved = await resolvePluginModule(plugin, plugin.sourceRoot, declaration, context.workspace, context.core, catalog);
        const stat = await fs.stat(resolved.file);
        const module = await import(`${pathToFileURL(resolved.file).href}?delivery-runtime-setup=${stat.mtimeMs}-${stat.size}`) as Partial<PreparationModule>;
        if (typeof module.prepare !== 'function') throw new Error(`${node.label}: the plugin's runtime preparation has no prepare function`);
        await module.prepare({ node: preparedNode(node), settings: structuredClone(settings), owner: owner.key, sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, userRoot,
          core: context.core, workspace: context.workspace, log: context.log, signal: context.signal });
      })().finally(() => running.delete(key));
      running.set(key, pending);
      await pending;
      const after = await ready();
      if (after !== true) throw new Error(`${node.label}: prepared, but the result does not check: ${after.message}`);
      context.log(`prepared ${node.label} (${node.runtime!.id}/${node.runtime!.generation})`);
    }
  }
}

const preparedNode = (node: DeliveryNode) => ({ id: node.id, label: node.label, runtime: { ...node.runtime! } });
