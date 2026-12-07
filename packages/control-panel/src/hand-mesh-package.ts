// Resolve-only bridge from a committed preset to a portable, immutable mesh closure.
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolvePluginCatalog, type PluginCatalog } from './extension-catalog.ts';
import { meshChoice, meshKey } from './hand-mesh-state.ts';
import { meshPackageReason } from './hand-package-support.ts';
import { readDeliveryDeclaration, readDeliveryJson, resolvePrerequisites, type DeliveryOwner, type DeliveryUse } from './delivery-prerequisites.ts';
import { handMeshSettings } from './hand-mesh-contract.ts';
import { resolveMeshPackageArguments } from './mesh-package-launch.ts';
import { userPrerequisite, resolvePrerequisiteLaunch } from './user-prerequisite.ts';
import { buildPrerequisiteResources } from './prerequisite-resources.ts';
import { resolveMeshRuntime, meshSourceFingerprint, type MeshRuntimeOptions } from './hand-mesh-runtime.ts';
import { resolveDeclaredRuntime } from './delivery-runtime.ts';
import { readPluginPayload } from './plugin-payload.ts';
import { digest, plainPath, type ContentPlan } from './package-content.ts';
import { timedCheck, type ProgressSink } from './progress-report.ts';

export interface MeshPackageInput { catalog: PluginCatalog; choice: unknown; userRoot?: string }
export async function meshPackageInput(core: string, workspace: string, choice: unknown): Promise<MeshPackageInput | undefined> {
  const selected = meshChoice(choice);
  return selected.selected && selected.enabled !== false ? { catalog: await resolvePluginCatalog(workspace, core), choice: selected } : undefined;
}
/**
 * The selected mesh layer as a delivery owner, without resolving its runtime, so Build can prepare what its payload
 * needs before resolution; undefined when no mesh is selected or its plugin is unavailable. `bin` defaults to its source.
 */
export function meshDeliveryOwner(input: MeshPackageInput, bin?: string): DeliveryOwner | undefined {
  const choice = meshChoice(input.choice);
  if (!choice.selected || choice.enabled === false) return undefined;
  const owner = input.catalog.selected.find(plugin => plugin.key === choice.selected!.owner);
  const declaration = owner?.meta.handMesh;
  if (!owner || !declaration || declaration.id !== choice.selected.id) return undefined;
  const saved = choice.settings[meshKey(choice.selected)];
  return { key: owner.key, sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot, bin: bin ?? owner.sourceRoot,
    settings: handMeshSettings(declaration, saved?.values ?? {}), consumer: `mesh:${declaration.id}`, ...(input.userRoot ? { userRoot: input.userRoot } : {}) };
}
export async function resolveMeshPackage(input: MeshPackageInput, runtimeDir: string, delivery?: { owners: DeliveryOwner[]; use: DeliveryUse; signal?: AbortSignal; log?: (line: string) => void; payloads?: ProgressSink }) {
  const choice = meshChoice(input.choice);
  if (!choice.selected || choice.enabled === false) return null;
  const owner = input.catalog.selected.find(plugin => plugin.key === choice.selected!.owner);
  const declaration = owner?.meta.handMesh;
  if (!owner || input.catalog.prefs?.disabled.some(id => id === owner.id || id === owner.key) || !declaration || declaration.id !== choice.selected.id) throw new Error('Selected package mesh layer is unavailable');
  const saved = choice.settings[meshKey(choice.selected)];
  if (saved && saved.version !== declaration.settingsVersion) throw new Error('Package mesh settings need schema review');
  const settings = handMeshSettings(declaration, saved?.values ?? {});
  const unsupported = meshPackageReason(declaration, settings, saved?.version);
  if (unsupported) throw new Error(unsupported);
  const log = delivery?.log;
  const options: MeshRuntimeOptions = { userRoot: input.userRoot, verify: true, signal: delivery?.signal, ...(log ? { progress: { log, phase: 'resolve' as const } } : {}) };
  const inputs = await meshSourceFingerprint(owner.sourceRoot, delivery?.signal);
  const launch = await resolveMeshRuntime({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, options);
  const root = declaration.runtime ? launch.cwd : owner.sourceRoot;
  // A mesh layer is packaged only from the files its plugin declares it may ship; without that list it cannot go in a package.
  const declared = path.join(owner.sourceRoot, 'xrb-mesh-payload.json');
  if (!await fs.lstat(declared).then(() => true, () => false))
    throw new Error(`${owner.meta.title ?? owner.id} cannot be packaged: its plugin declares no package files (xrb-mesh-payload.json). Package with a Hands preset without a mesh, or add that file to the plugin.`);
  const file = await plainPath(declared);
  if ((await fs.stat(file)).size > 65536) throw new Error('Oversized mesh payload manifest');
  const payload = JSON.parse(await fs.readFile(file, 'utf8'));
  if (payload?.version !== 2) throw new Error('Mesh package needs a version 2 payload manifest');
  if (!Array.isArray(payload.files) || payload.files.some((entry: any) => entry?.redistributable !== true)) throw new Error('Mesh payload is not approved for redistribution; every entry must explicitly allow it');
  const context = { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot };
  const { userRoot: _userRoot, ...graphOwner } = meshDeliveryOwner(input, delivery?.owners.find(p => p.key === owner.key)?.bin ?? root)!;
  const graph = await readDeliveryDeclaration(graphOwner);
  const prerequisites = graph ? await resolvePrerequisites([...(delivery?.owners ?? []), graphOwner], delivery?.use ?? { hand: true, mesh: true, context: 'embedded', settings: {} }, async (nodeOwner, node, dependencies, counted) => {
    if (nodeOwner.key !== owner.key) return resolveDeclaredRuntime(nodeOwner, node, dependencies, delivery?.signal, counted);
    if (!declaration.runtime || node.runtime?.id !== declaration.runtime.id || node.runtime.generation !== declaration.runtime.generation || node.runtime.program !== declaration.program) throw new Error('prepared generation does not match the declared CPU runtime');
    const value = await readDeliveryJson(path.join(nodeOwner.sourceRoot, node.payload!));
    const notices = node.notices.map(id => dependencies.get(id.includes('/') ? id : `${nodeOwner.key}/${id}`)!.content);
    return { content: await readPluginPayload(root, value.value, context, root, { assetsOnly: true, signal: delivery?.signal, verifiedRuntime: launch.verification, notices, progress: counted }), generation: declaration.runtime.generation };
  }, delivery?.signal, delivery?.payloads) : null;
  const content = prerequisites ? prerequisites.plans.get(owner.key) : await readPluginPayload(root, payload, context, root, { verifiedRuntime: launch.verification, signal: delivery?.signal, progress: delivery?.payloads });
  if (!content) throw new Error('Mesh prerequisites omit their CPU payload');
  const packageLaunch = declaration.packagePolicy?.launch;
  const program = content.files.find(item => packageLaunch ? item.relative === packageLaunch.program : path.resolve(item.source!) === path.resolve(launch.program));
  if (!program) throw new Error('Mesh payload omits its launch program');
  if (content.files.some(item => item.relative.toLowerCase() === 'mesh.json')) throw new Error('Reserved mesh manifest destination');
  const cwd = packageLaunch?.cwd ?? (declaration.runtime ? '.' : path.posix.dirname(program.relative));
  // Validate explicit paths against the final destination inventory, including legacy launch arguments.
  const args = resolveMeshPackageArguments(packageLaunch?.args ?? declaration.args, cwd, content.files.map(item => item.relative));
  const prerequisite = declaration.packagePolicy?.prerequisite === undefined ? undefined : userPrerequisite(declaration.packagePolicy.prerequisite);
  if (prerequisite && delivery?.use.context === 'desktop-export') throw new Error('User-supplied prerequisites require an updated native export consumer: genuinely neutral host artifacts and complete destination provenance are not yet supported');
  if (prerequisite) {
    prerequisite.check = resolvePrerequisiteLaunch(prerequisite.check, content.files.map(f => f.relative));
    prerequisite.install = resolvePrerequisiteLaunch(prerequisite.install, content.files.map(f => f.relative));
  }
  const resources = prerequisite ? await buildPrerequisiteResources(delivery?.signal) : undefined;
  const supervisor = await plainPath(path.join(runtimeDir, 'mesh-supervisor.exe'));
  const supervisorContent: ContentPlan = { root: runtimeDir, files: [{ relative: 'mesh-supervisor.exe', hash: await digest(supervisor) }] };
  const manifest = JSON.stringify({ version: 1, owner: owner.key, id: declaration.id, protocolVersion: declaration.version,
    program: program.relative, cwd, args,
    settingsVersion: declaration.settingsVersion, settings, supervisorSha256: supervisorContent.files[0].hash, capabilities: declaration.capabilities ?? [], preparationTimeoutMs: declaration.preparationTimeoutMs ?? 10000,
    files: content.files.map(item => ({ file: item.relative, sha256: item.hash })),
    ...(prerequisite ? { prerequisite: { ...prerequisite, resources: { view: 'prerequisites/index.html', module: 'prerequisites/setup.mjs', files: resources!.hashes } } } : {}) }, null, 2) + '\n';
  if (await meshSourceFingerprint(owner.sourceRoot, delivery?.signal) !== inputs) throw new Error('Mesh source changed during package resolution');
  return { content, supervisor: supervisorContent, manifest, prerequisite, resources, sourceRoot: owner.sourceRoot, inputs, prerequisites, signal: delivery?.signal, generation: declaration.runtime?.generation,
    async verifyRuntime() { await resolveMeshRuntime({ owner: owner.key, sourceRoot: owner.sourceRoot, declaration }, { ...options, ...(log ? { progress: { log, phase: 'stage' as const } } : {}) }); } };
}

/**
 * `verified` is a prerequisite graph the caller has already re-checked after every copy of this staging: the mesh shares
 * the package's graph, so checking it again here would re-read every payload file for no further guarantee.
 */
export async function verifyMeshPackage(mesh: NonNullable<Awaited<ReturnType<typeof resolveMeshPackage>>>, log: (line: string) => void = () => {}, verified?: object) {
  if (await meshSourceFingerprint(mesh.sourceRoot, mesh.signal) !== mesh.inputs) throw new Error('Mesh source changed during staging');
  await mesh.verifyRuntime();
  const prerequisites = mesh.prerequisites, resources = mesh.resources;
  if (prerequisites && prerequisites !== verified) await timedCheck(log, 'mesh prerequisites', () => prerequisites.verify());
  if (resources) await timedCheck(log, 'mesh prerequisite resources', () => resources.verify());
}
