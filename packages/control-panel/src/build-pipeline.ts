// Delivery orchestration. Targets get only resolved, staged inputs, never the caller's source options.
import type { Packager, PackagerBuildOptions, PackagerBuildResult } from './packagers.ts';
import { resolvePackagerInputs, stageResolvedInputs } from './package-staging.ts';
import { stagedContentFingerprint } from './package-content.ts';
import { verifyDelivery } from './delivery-gates.ts';

export async function prepareDelivery(options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildOptions> {
  options.log('pipeline: resolve');
  const closure = await resolvePackagerInputs(options, staticProjectRoot);
  options.log('pipeline: stage');
  const staged = await stageResolvedInputs(closure, folder);
  options.log('pipeline: verify');
  await verifyDelivery(folder, staged.stagedTree!.files);
  const fingerprint = await stagedContentFingerprint(folder);
  return { ...staged, stagedTree: Object.freeze({ ...staged.stagedTree!, fingerprint }) };
}

export async function buildDelivery(target: Pick<Packager, 'name' | 'build'>, options: PackagerBuildOptions, folder: string, staticProjectRoot = false): Promise<PackagerBuildResult> {
  const staged = await prepareDelivery(options, folder, staticProjectRoot);
  options.log(`pipeline: target ${target.name}`);
  const result = await target.build(staged);
  if (await stagedContentFingerprint(folder) !== staged.stagedTree!.fingerprint) throw new Error(`Target ${target.name} changed the verified tree`);
  return result;
}

