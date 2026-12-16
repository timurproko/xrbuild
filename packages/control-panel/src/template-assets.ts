import { constants } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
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
  const font = path.join(destination, legacyFont);
  assertWritablePath(core, owner, font);
  const present = await entry(font);
  if (present?.isFile()) return false;
  if (present) throw new Error(`The legacy starter font path must be a file: ${font}`);
  const staged = `${destination}.${randomUUID().slice(0, 8)}.tmp`;
  assertWritablePath(core, owner, staged);
  try {
    const files = await stageVendored('fonts', staged, { repo: core });
    const missing: string[] = [];
    for (const { path: file } of files) {
      const target = path.join(destination, file);
      assertWritablePath(core, owner, target);
      const current = await entry(target);
      if (!current) missing.push(file);
      else if (!current.isFile() || !(await fs.readFile(target)).equals(await fs.readFile(path.join(staged, file))))
        throw new Error(`Cannot supply the legacy starter font without overwriting ${target}`);
    }
    await fs.mkdir(destination, { recursive: true });
    // Install the font last: if a copy fails, a retry still checks the notices before advancing the pins.
    for (const file of [...missing.filter(file => file !== legacyFont), legacyFont])
      await fs.copyFile(path.join(staged, file), path.join(destination, file), constants.COPYFILE_EXCL);
  } finally { await fs.rm(staged, { recursive: true, force: true }); }
  return true;
}
