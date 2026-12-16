import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { stageVendored } from '@xr-build/vendored/stage';
import { assertWritablePath } from './project-access.ts';

const fontDirectory = 'assets/fonts/helvetiker';
const legacyFont = 'helvetiker_bold.typeface.json';
const entry = (file: string) => fs.lstat(file).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });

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
  assertWritablePath(core, owner, destination);
  const staged = `${destination}.${randomUUID().slice(0, 8)}.tmp`;
  assertWritablePath(core, owner, staged);
  try {
    const files = await stageVendored('fonts', staged, { repo: core });
    const missing: string[] = [];
    for (const { path: file, size, sha256 } of files) {
      const target = path.join(destination, file);
      const current = await entry(target);
      if (!current) missing.push(file);
      else if (!current.isFile() || current.size !== size || createHash('sha256').update(await fs.readFile(target)).digest('hex') !== sha256)
        throw new Error(`Cannot supply the legacy starter font without overwriting ${target}`);
    }
    if (!missing.length) return false;
    await fs.mkdir(destination, { recursive: true });
    // Publish complete staged files, notices first. Unlike rename(), link() fails if
    // the destination appears concurrently. A retry can verify any already-published file.
    const publish = [...missing.filter(file => file !== legacyFont), ...missing.filter(file => file === legacyFont)];
    for (const file of publish) {
      const target = path.join(destination, file), temporary = path.join(staged, file);
      assertWritablePath(core, owner, target);
      try { await fs.link(temporary, target); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
        throw new Error(`Cannot supply the legacy starter font without overwriting ${target}`, { cause: error });
      }
      await fs.unlink(temporary);
    }
    return true;
  } finally { await fs.rm(staged, { recursive: true, force: true }); }
}
