import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { stageVendored } from '@xr-build/vendored/stage';
import { assertWritablePath } from './project-access.ts';

const fontDirectory = 'assets/fonts/helvetiker';

/** Checked upstream assets that accompany writable, independently buildable template copies. */
export async function stageTemplateAssets(core: string, owner: string, dir: string): Promise<string[]> {
  const destination = path.join(dir, fontDirectory);
  assertWritablePath(core, owner, destination);
  const files = await stageVendored('fonts', destination, { repo: core });
  return files.map(({ path: file }) => `${fontDirectory}/${file}`);
}

/** Supply the Vite compatibility alias before Rebuild advances old starter dependency pins. No source scanning or edits. */
export async function supplyLegacyTemplateFont(core: string, owner: string, dir: string): Promise<boolean> {
  const destination = path.join(dir, fontDirectory);
  if (await fs.lstat(destination).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; })) return false;
  assertWritablePath(core, owner, destination);
  const staged = `${destination}.${randomUUID().slice(0, 8)}.tmp`;
  assertWritablePath(core, owner, staged);
  try {
    await stageVendored('fonts', staged, { repo: core });
    await fs.rename(staged, destination);
  } finally { await fs.rm(staged, { recursive: true, force: true }); }
  return true;
}
