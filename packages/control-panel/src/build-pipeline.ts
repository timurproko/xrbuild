// Delivery orchestration. Targets get only resolved, staged inputs, never the caller's source options.
import path from 'node:path';
import fs from 'node:fs/promises';
import { PrerequisiteError } from './delivery-prerequisites.ts';
import { logDeliveryDecisions } from './delivery-report.ts';
import type { DeliveryTarget, PackagerBuildOptions, PackagerBuildResult, StagedTree, TargetBuildOptions } from './packagers.ts';
import { packagerHandUse, resolvePackagerInputs, stageResolvedInputs } from './package-staging.ts';
import { assertPackageDestination, plainPath, stagedContentFingerprint, digest } from './package-content.ts';
import { artifactInventory, reconcileArtifact, publishArtifact, installedPath } from './hosted-artifact.ts';
import { HOST_IMAGE, verifyDelivery } from './delivery-gates.ts';
import { progressReport } from './progress-report.ts';
import { bindTargetTools, withTargetAccess } from './target-access.ts';
import { prepareSourceDelivery } from './source-staging.ts';
import { createVendorReviewContext, type VendorReviewBinding } from './vendor-path-reviews.ts';
import { REPO } from './env.ts';
import { bindTargetMachinePaths } from './target-machine-paths.ts';
import { bindPrerequisiteResources } from './prerequisite-resources.ts';
import { assertPrerequisiteTarget } from './prerequisite-support.ts';
import { meshChoice } from './hand-mesh-state.ts';
import { archivedMeshFiles } from './mesh-archive.ts';

export async function prepareDelivery(options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildOptions> {
  return (await prepareDeliveryWithReviews(options, folder, staticProjectRoot)).staged;
}

/** Internal producer bridge. Original resolver proofs never enter target options or portable metadata. */
export async function prepareDeliveryWithReviews(options: PackagerBuildOptions, folder: string, staticProjectRoot = false) {
  packagerHandUse(options);
  if (options.embed === false || options.content === 'published') {
    if (!options.launchUrl) throw new Error('Publish the app first');
    const url = new URL(options.launchUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Published app requires an HTTPS address');
  }
  for (const output of [options.out, options.workDir]) {
    const a = path.relative(path.resolve(folder), path.resolve(output)), b = path.relative(path.resolve(output), path.resolve(folder));
    const nested = (relative: string) => !relative || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    if (nested(a) || nested(b)) throw new Error('Package target working/output folders must not overlap the verified tree');
  }
  options.log('pipeline: resolve');
  let started = performance.now();
  const closure = await resolvePackagerInputs(options, staticProjectRoot, folder).catch(error => {
    if (error instanceof PrerequisiteError) logDeliveryDecisions(error.decisions, options.log);
    throw error;
  });
  options.log(`measurement: resolve completed in ${Math.round(performance.now() - started)} ms`);
  options.log('pipeline: stage'); started = performance.now();
  const staged = await stageResolvedInputs(closure, folder);
  options.log(`measurement: stage completed in ${Math.round(performance.now() - started)} ms`);
  options.log('pipeline: verify'); started = performance.now();
  const bindings: VendorReviewBinding[] = closure.plugins.map(plugin => ({ content: plugin.content,
    destinations: Object.fromEntries(plugin.content.files.map(file => [file.relative, `plugins/${plugin.name}/${file.relative}`])) }));
  if (closure.mesh) bindings.push({ content: closure.mesh.content,
    destinations: Object.fromEntries(closure.mesh.content.files.map(file => [file.relative, `runtime/hand-mesh/${file.relative}`])) });
  const roots = [REPO, options.app, path.dirname(options.app), ...(options.runtimeDir ? [options.runtimeDir] : []),
    ...Object.values(options.pluginPayloads ?? {}).flatMap(owner => [owner.sourceRoot, owner.dependencyRoot,
      ...(path.dirname(owner.dependencyRoot) !== path.parse(owner.dependencyRoot).root ? [path.dirname(owner.dependencyRoot)] : [])]),
    ...(options.source ? [options.source.sourceDir, options.source.dependencyRoot] : []),
    ...(closure.mesh ? [closure.mesh.sourceRoot, closure.mesh.content.root] : []), ...(options.mesh?.userRoot ? [options.mesh.userRoot] : [])].map(root => path.resolve(root));
  const archived = await archivedMeshFiles(folder, staged.stagedTree!.files, options.signal) ?? undefined;
  const context = await createVendorReviewContext(folder, staged.stagedTree!.files, bindings, roots, options.signal, archived);
  const resources = closure.mesh?.resources ? await bindPrerequisiteResources(closure.mesh.resources, folder, staged.stagedTree!.files) : undefined;
  const targetContext = await bindTargetMachinePaths(folder, staged.stagedTree!.files, closure.targetMachinePaths);
  // The pass goes over the staged tree, whose files the staged inventory lists before it starts. The gate's fingerprint
  // is built from the declared inventory it proved, so no second pass re-reads the tree.
  const files = Object.keys(staged.stagedTree!.files).length;
  const scanning = progressReport({ log: options.log, phase: 'verify', activity: 'scanning', files });
  const fingerprint = await verifyDelivery(folder, staged.stagedTree!.files, options.log, 'package', options.signal, context, resources, targetContext, scanning);
  scanning.finish();
  options.log(`measurement: verify completed in ${Math.round(performance.now() - started)} ms`);
  return { staged: { ...staged, stagedTree: Object.freeze({ ...staged.stagedTree!, fingerprint }) }, reviews: { bindings, roots }, targetMachinePaths: closure.targetMachinePaths };
}

/** Copy and freeze metadata as well as inventories; a target must not mutate the caller's project. */
function immutable<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}

/** Explain stale adapter filenames without inventing aliases or weakening the verified inventory. */
async function artifactPlan(target: DeliveryTarget, input: TargetBuildOptions, trees: StagedTree[]) {
  const missing = new Map<string, { root: string; name: string; label: string }>();
  const trace = (tree: StagedTree, label: string): StagedTree => {
    const note = (key: PropertyKey) => {
      if (typeof key !== 'string' || key.length > 240 || ['then', 'toJSON'].includes(key) || Reflect.has(tree.files, key) || missing.size >= 8) return;
      try { installedPath(key); } catch { return; }
      missing.set(`${label}:${key}`, { root: tree.root, name: key, label });
    };
    return Object.freeze({ ...tree, files: new Proxy(tree.files, {
      get(files, key, receiver) { note(key); return Reflect.get(files, key, receiver); },
      has(files, key) { note(key); return Reflect.has(files, key); },
      getOwnPropertyDescriptor(files, key) { note(key); return Reflect.getOwnPropertyDescriptor(files, key); },
    }) });
  };
  const traced = Object.freeze({ ...input, built: trace(input.built, 'built'), ...(input.source ? { source: trace(input.source, 'source') } : {}) });
  try {
    return await withTargetAccess(target.name, trees.map(tree => tree.root), [], () => Promise.resolve(target.artifact!.plan(traced)));
  } catch (error) {
    if (!missing.size) throw error;
    const details = [...missing.values()].map(({ root, name, label }) =>
      `Unlisted ${label} input lookup ${JSON.stringify(name)}: missing from the verified inventory; looked for ${path.join(root, name)}.`);
    const available = [HOST_IMAGE, 'config.json'].filter(name => Object.hasOwn(input.built.files, name));
    if (available.length) details.push(`Available verified built inputs at ${input.built.root}: ${available.join(', ')}.`);
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${reason}\nTarget ${target.name} artifact planning failed.\n${details.join('\n')}`, { cause: error });
  }
}

/** The archived mesh contract a target declares; absent means loose files. Another version refuses before staging. */
export function meshArchiveTarget(target: DeliveryTarget): boolean {
  const declared = (target as { meshArchive?: unknown }).meshArchive;
  if (declared === undefined) return false;
  if (!declared || typeof declared !== 'object' || Array.isArray(declared) || (declared as { version?: unknown }).version !== 1 || Object.keys(declared).some(key => key !== 'version'))
    throw new Error(`Target ${target.name}: unsupported meshArchive contract; this core supports { version: 1 }. Update the packager or core.`);
  if (!target.needs?.built || !target.artifact) throw new Error(`Target ${target.name}: meshArchive needs the built-tree contract and a final artifact adapter`);
  return true;
}

export async function buildDelivery(target: DeliveryTarget, input: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildResult> {
  const options = meshArchiveTarget(target) ? { ...input, meshArchive: true } : input;
  const selected = meshChoice(options.mesh?.choice).selected;
  if (packagerHandUse(options).mesh && selected && options.mesh?.catalog.selected.some(owner => owner.key === selected.owner && owner.meta.handMesh?.id === selected.id && owner.meta.handMesh.packagePolicy?.prerequisite)) assertPrerequisiteTarget(target);
  if (target.needs?.source && !options.source) throw new Error(`Target ${target.name} requires a staged source tree`);
  if (target.needs?.source) await assertPackageDestination(`${folder}-source`, [options.app, options.runtimeDir,
    ...Object.values(options.pluginDirs ?? {}), ...Object.values(options.pluginPayloads ?? {}).flatMap(payload => [payload.sourceRoot, payload.dependencyRoot]),
    ...(options.icon ? [options.icon] : []), ...(options.debug ? [options.debug.cardsDir, options.debug.chartsDir] : [])].filter(Boolean));
  const source = target.needs?.source ? await prepareSourceDelivery({ ...options.source!,
    outputFolders: [...options.source!.outputFolders ?? [], folder, options.out, options.workDir], log: options.log }, `${folder}-source`) : undefined;
  const staged = await prepareDelivery(options, folder, staticProjectRoot);
  const trees = [staged.stagedTree!, ...(source ? [source] : [])];
  const hand = packagerHandUse(options).hand;
  if (hand && !target.artifact && 'identityFields' in target) throw new Error(`Target ${target.name}: update the Hand packager with a final artifact reconstruction adapter`);
  const finalOut = staged.out;
  // Format callbacks are also used for staging-only materialization. Real Hand artifacts
  // always remain quarantined until their format has proved the complete installed tree.
  const quarantine = target.artifact || hand ? await (async () => {
    await plainPath(finalOut, true); await fs.mkdir(finalOut, { recursive: true });
    return fs.mkdtemp(path.join(finalOut, '.delivery-'));
  })() : undefined;
  if (quarantine) { staged.out = quarantine; staged.workDir = path.join(quarantine, 'work'); }
  try {
  const input: TargetBuildOptions = Object.freeze({ built: staged.stagedTree!, ...(source ? { source } : {}), out: staged.out, log: staged.log, ...(options.signal ? { signal: options.signal } : {}),
    project: immutable(structuredClone({ projectName: staged.projectName, identity: staged.identity,
      selection: staged.selection, config: staged.config, ...(staged.content === 'published' ? {} : { embed: staged.embed !== false }), launchUrl: staged.launchUrl, iconColor: staged.iconColor })) });
  const expected = target.artifact ? artifactInventory(input, await artifactPlan(target, input, trees)) : undefined;
  const checkTrees = async (phase: string) => {
    const findings = await Promise.all(trees.map(async tree => {
      const checking = progressReport({ log: options.log, phase: 'target', activity: 'checking the staged tree', files: Object.keys(tree.files).length });
      try { if (await stagedContentFingerprint(tree.root, undefined, checking) === tree.fingerprint) return ''; } catch { /* missing or unreadable is changed too */ }
      finally { checking.finish(); }
      return `Target ${target.name} ${phase}changed the verified ${tree === source ? 'source' : 'built'} tree`;
    }));
    if (findings.some(Boolean)) throw new Error(findings.filter(Boolean).join('\n'));
  };
  options.signal?.throwIfAborted();
  options.log(`pipeline: target ${target.name}`);
  const started = performance.now();
  let result: PackagerBuildResult;
  try {
    if (target.needs) {
      const tools = target.prepare ? bindTargetTools(target.name, await target.prepare(input)) : undefined;
      await checkTrees('preparation ');
      result = await withTargetAccess(target.name, trees.map(tree => tree.root), [staged.out], () => target.build(tools ? Object.freeze({ ...input, tools }) : input), tools);
    } else {
      options.log(`warning: Target ${target.name} uses the previous packager contract; migrate to needs.built before the next release`);
      result = await withTargetAccess(target.name, folder, [staged.out, staged.workDir], () => target.build(staged));
    }
  } finally {
    await checkTrees('');
  }
  options.log(`measurement: target completed in ${Math.round(performance.now() - started)} ms`);
  if (target.artifact && expected && quarantine) {
    const relative = path.relative(quarantine, path.resolve(result.file)).replaceAll(path.sep, '/');
    installedPath(relative);
    const before = await digest(await plainPath(result.file), options.signal);
    const measured = await withTargetAccess(target.name, trees.map(tree => tree.root), [staged.out], () => reconcileArtifact(result.file, expected, target.artifact!.inspect.bind(target.artifact), options.signal));
    await checkTrees('reconciliation ');
    if (await digest(result.file, options.signal) !== before) throw new Error('Artifact changed during inspection');
    result = { ...result, file: await publishArtifact(result.file, finalOut, relative, before, options.signal) };
    await fs.rm(quarantine, { recursive: true, force: true });
    options.log(`installed payload: ${measured.files} files, ${measured.bytes} measured bytes; archive reconciled with closure SHA-256`);
    staged.out = finalOut;
  } else if (hand) {
    // No-file callbacks are staging-only APIs, never accepted package publication.
    const stat = await fs.stat(result.file).catch(() => null);
    if (stat?.isFile()) throw new Error(`Target ${target.name}: update the Hand packager with a final artifact reconstruction adapter`);
  }
  const relative = path.relative(path.resolve(staged.out), path.resolve(result.file));
  let measured: number | null = null;
  if (relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
    const stat = await plainPath(result.file).then(file => fs.stat(file)).catch(() => null);
    if (stat?.isFile()) measured = stat.size;
  }
  options.log(measured === null ? 'target archive bytes: unavailable (no regular artifact measured)' : `target archive bytes: ${measured} measured bytes; installed and peak disk measurements unavailable`);
  return measured === null ? result : { ...result, sizeBytes: measured };
  } finally { if (quarantine) await fs.rm(quarantine, { recursive: true, force: true }); }
}

