// Delivery orchestration. Targets get only resolved, staged inputs, never the caller's source options.
import path from 'node:path';
import type { DeliveryTarget, PackagerBuildOptions, PackagerBuildResult, TargetBuildOptions } from './packagers.ts';
import { resolvePackagerInputs, stageResolvedInputs } from './package-staging.ts';
import { stagedContentFingerprint } from './package-content.ts';
import { verifyDelivery } from './delivery-gates.ts';
import { withTargetAccess } from './target-access.ts';

export async function prepareDelivery(options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildOptions> {
  for (const output of [options.out, options.workDir]) {
    const a = path.relative(path.resolve(folder), path.resolve(output)), b = path.relative(path.resolve(output), path.resolve(folder));
    const nested = (relative: string) => !relative || relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
    if (nested(a) || nested(b)) throw new Error('Package target working/output folders must not overlap the verified tree');
  }
  options.log('pipeline: resolve');
  const closure = await resolvePackagerInputs(options, staticProjectRoot);
  options.log('pipeline: stage');
  const staged = await stageResolvedInputs(closure, folder);
  options.log('pipeline: verify');
  await verifyDelivery(folder, staged.stagedTree!.files, options.log);
  const fingerprint = await stagedContentFingerprint(folder);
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
  if (target.needs?.source) throw new Error(`Target ${target.name} requires a staged source tree`);
  const staged = await prepareDelivery(options, folder, staticProjectRoot);
  options.log(`pipeline: target ${target.name}`);
  let result: PackagerBuildResult;
  if (target.needs) {
    const input: TargetBuildOptions = Object.freeze({ built: staged.stagedTree!, out: staged.out, log: staged.log,
      project: immutable(structuredClone({ projectName: staged.projectName, identity: staged.identity,
        selection: staged.selection, config: staged.config, launchUrl: staged.launchUrl, iconColor: staged.iconColor })) });
    result = await withTargetAccess(target.name, folder, [staged.out], () => target.build(input));
  } else {
    options.log(`warning: Target ${target.name} uses the previous packager contract; migrate to needs.built before the next release`);
    result = await withTargetAccess(target.name, folder, [staged.out, staged.workDir], () => target.build(staged));
  }
  if (await stagedContentFingerprint(folder) !== staged.stagedTree!.fingerprint) throw new Error(`Target ${target.name} changed the verified tree`);
  return result;
}

