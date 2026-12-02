// Resolve-only bridge from a committed preset to a portable, immutable mesh closure.
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolvePluginCatalog, type PluginCatalog } from './extension-catalog.ts';
import { meshChoice, meshKey } from './hand-mesh-state.ts';
import { handMeshSettings } from './hand-mesh-contract.ts';
import { resolveMeshRuntime, meshSourceFingerprint, type MeshRuntimeOptions } from './hand-mesh-runtime.ts';
import { readPluginPayload } from './plugin-payload.ts';
import { digest, plainPath, type ContentPlan } from './package-content.ts';

export interface MeshPackageInput { catalog: PluginCatalog; choice: unknown; userRoot?: string }
export async function meshPackageInput(core: string, workspace: string, choice: unknown): Promise<MeshPackageInput | undefined> {
  const selected = meshChoice(choice);
  return selected.selected && selected.enabled !== false ? { catalog: await resolvePluginCatalog(workspace, core), choice: selected } : undefined;
}
export async function resolveMeshPackage(input: MeshPackageInput, runtimeDir: string) {
  const choice = meshChoice(input.choice);
  if (!choice.selected || choice.enabled === false) return null;
  const owner = input.catalog.selected.find(plugin => plugin.key === choice.selected!.owner);
  const declaration = owner?.meta.handMesh;
  if (!owner || input.catalog.prefs?.disabled.some(id => id === owner.id || id === owner.key) || !declaration || declaration.id !== choice.selected.id) throw new Error('Selected package mesh layer is unavailable');
  const saved = choice.settings[meshKey(choice.selected)];
  if (saved && saved.version !== declaration.settingsVersion) throw new Error('Package mesh settings need schema review');
  const settings = handMeshSettings(declaration, saved?.values ?? {});
  const options: MeshRuntimeOptions = { userRoot: input.userRoot, verify: true };
  const inputs = await meshSourceFingerprint(owner.sourceRoot);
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
  const content = await readPluginPayload(root, payload, { sourceRoot: owner.sourceRoot, dependencyRoot: owner.dependencyRoot }, root);
  const program = content.files.find(item => path.resolve(item.source!) === path.resolve(launch.program));
  if (!program) throw new Error('Mesh payload omits its launch program');
  if (content.files.some(item => item.relative.toLowerCase() === 'mesh.json')) throw new Error('Reserved mesh manifest destination');
  // Program arguments are portable data, not author paths or ambient executable searches.
  if (declaration.args.some(arg => /(?:[a-z]:[\\/]|^[/\\]|file:)/i.test(arg))) throw new Error('Mesh arguments contain machine-local paths');
  const supervisor = await plainPath(path.join(runtimeDir, 'mesh-supervisor.exe'));
  const supervisorContent: ContentPlan = { root: runtimeDir, files: [{ relative: 'mesh-supervisor.exe', hash: await digest(supervisor) }] };
  const manifest = JSON.stringify({ version: 1, owner: owner.key, id: declaration.id, protocolVersion: declaration.version,
    program: program.relative, cwd: declaration.runtime ? '.' : path.posix.dirname(program.relative), args: declaration.args,
    settingsVersion: declaration.settingsVersion, settings, supervisorSha256: supervisorContent.files[0].hash, capabilities: declaration.capabilities ?? [], preparationTimeoutMs: declaration.preparationTimeoutMs ?? 10000,
    files: content.files.map(item => ({ file: item.relative, sha256: item.hash })) }, null, 2) + '\n';
  if (await meshSourceFingerprint(owner.sourceRoot) !== inputs) throw new Error('Mesh source changed during package resolution');
  return { content, supervisor: supervisorContent, manifest, sourceRoot: owner.sourceRoot, inputs };
}

export async function verifyMeshPackage(mesh: NonNullable<Awaited<ReturnType<typeof resolveMeshPackage>>>) {
  if (await meshSourceFingerprint(mesh.sourceRoot) !== mesh.inputs) throw new Error('Mesh source changed during staging');
}
