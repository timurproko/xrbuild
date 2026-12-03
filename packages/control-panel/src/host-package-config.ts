// The staged config, not the role-selection summary, is the portable host authority.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { PackagerBuildOptions, StagedTree } from './packagers.ts';

export type PortableHostConfig = NonNullable<PackagerBuildOptions['config']>;

export function frozenHostConfig(config: PortableHostConfig): PortableHostConfig {
  const freeze = (value: any): any => {
    if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  };
  // Match JSON bytes exactly (including -0 and optional undefined fields), not JS-only representations.
  return freeze(JSON.parse(JSON.stringify(config)));
}

/** Read exact inventoried bytes; targets may map the filename, never rebuild config from roles. */
export async function stagedHostConfig(tree: StagedTree, expected: PortableHostConfig) {
  const bytes = await fs.readFile(path.join(tree.root, 'config.json'));
  if (createHash('sha256').update(bytes).digest('hex') !== tree.files['config.json']) throw new Error('Portable host configuration changed');
  const config = JSON.parse(bytes.toString('utf8')) as PortableHostConfig;
  if (!isDeepStrictEqual(config, expected)) throw new Error('Portable host configuration disagrees with frozen metadata');
  return { bytes, config: frozenHostConfig(config) };
}
