// Delivery orchestration. Targets get only resolved, staged inputs, never the caller's source options.
import path from 'node:path';
import fs from 'node:fs/promises';
import { PrerequisiteError } from './delivery-prerequisites.ts';
import { logDeliveryDecisions } from './delivery-report.ts';
import type { DeliveryTarget, PackagerBuildOptions, PackagerBuildResult, TargetBuildOptions } from './packagers.ts';
import { packagerHandUse, resolvePackagerInputs, stageResolvedInputs } from './package-staging.ts';
import { assertPackageDestination, plainPath, stagedContentFingerprint } from './package-content.ts';
import { verifyDelivery } from './delivery-gates.ts';
import { bindTargetTools, withTargetAccess } from './target-access.ts';
import { prepareSourceDelivery } from './source-staging.ts';

export async function prepareDelivery(options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildOptions> {
  packagerHandUse(options);
  if (options.embed === false) {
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
  const closure = await resolvePackagerInputs(options, staticProjectRoot).catch(error => {
    if (error instanceof PrerequisiteError) logDeliveryDecisions(error.decisions, options.log);
    throw error;
  });
  options.log(`measurement: resolve completed in ${Math.round(performance.now() - started)} ms`);
  options.log('pipeline: stage'); started = performance.now();
  const staged = await stageResolvedInputs(closure, folder);
  options.log(`measurement: stage completed in ${Math.round(performance.now() - started)} ms`);
  options.log('pipeline: verify'); started = performance.now();
  await verifyDelivery(folder, staged.stagedTree!.files, options.log, 'package', options.signal);
  const fingerprint = await stagedContentFingerprint(folder, options.signal);
  options.log(`measurement: verify completed in ${Math.round(performance.now() - started)} ms`);
  return { ...staged, stagedTree: Object.freeze({ ...staged.stagedTree!, fingerprint }) };
}

/** Copy and freeze metadata as well as inventories; a target must not mutate the caller's project. */
function immutable<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}

export async function buildDelivery(target: DeliveryTarget, options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildResult> {
  if (target.needs?.source && !options.source) throw new Error(`Target ${target.name} requires a staged source tree`);
  if (target.needs?.source) await assertPackageDestination(`${folder}-source`, [options.app, options.runtimeDir,
    ...Object.values(options.pluginDirs ?? {}), ...Object.values(options.pluginPayloads ?? {}).flatMap(payload => [payload.sourceRoot, payload.dependencyRoot]),
    ...(options.icon ? [options.icon] : []), ...(options.debug ? [options.debug.cardsDir, options.debug.chartsDir] : [])].filter(Boolean));
  const source = target.needs?.source ? await prepareSourceDelivery({ ...options.source!,
    outputFolders: [...options.source!.outputFolders ?? [], folder, options.out, options.workDir], log: options.log }, `${folder}-source`) : undefined;
  const staged = await prepareDelivery(options, folder, staticProjectRoot);
  const trees = [staged.stagedTree!, ...(source ? [source] : [])];
  const checkTrees = async (phase: string) => {
    const findings = await Promise.all(trees.map(async tree => {
      try { if (await stagedContentFingerprint(tree.root) === tree.fingerprint) return ''; } catch { /* missing or unreadable is changed too */ }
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
      const input: TargetBuildOptions = Object.freeze({ built: staged.stagedTree!, ...(source ? { source } : {}), out: staged.out, log: staged.log,
        project: immutable(structuredClone({ projectName: staged.projectName, identity: staged.identity,
          selection: staged.selection, config: staged.config, embed: staged.embed !== false, launchUrl: staged.launchUrl, iconColor: staged.iconColor })) });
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
  const relative = path.relative(path.resolve(staged.out), path.resolve(result.file));
  let measured: number | null = null;
  if (relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
    const stat = await plainPath(result.file).then(file => fs.stat(file)).catch(() => null);
    if (stat?.isFile()) measured = stat.size;
  }
  options.log(measured === null ? 'target archive bytes: unavailable (no regular artifact measured)' : `target archive bytes: ${measured} measured bytes; installed and peak disk measurements unavailable`);
  return measured === null ? result : { ...result, sizeBytes: measured };
}

