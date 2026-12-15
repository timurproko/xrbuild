import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { stageVendored } from '@xr-build/vendored/stage';
import { assertWritablePath } from './project-access.ts';

const fontDirectory = 'assets/fonts/helvetiker';
const font = 'helvetiker_bold.typeface.json';
const oldImport = `three/examples/fonts/${font}`;
const newImport = `../${fontDirectory}/${font}`;

/** Checked upstream assets that accompany writable, independently buildable template copies. */
export async function stageTemplateAssets(core: string, owner: string, dir: string): Promise<string[]> {
  const destination = path.join(dir, fontDirectory);
  assertWritablePath(core, owner, destination);
  const files = await stageVendored('fonts', destination, { repo: core });
  return files.map(({ path: file }) => `${fontDirectory}/${file}`);
}

/** Replace only the old template's import, before advancing its dependency pins. */
export async function migrateTemplateFont(core: string, owner: string, dir: string, log: (line: string) => void): Promise<void> {
  const source = path.join(dir, 'src/scene.tsx');
  const stat = await fs.lstat(source).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (!stat?.isFile()) return;
  const text = await fs.readFile(source, 'utf8');
  if (!text.includes(oldImport)) return;
  assertWritablePath(core, owner, source);
  const importLine = /^(\s*import\s+fontData\s+from\s+['"])three\/examples\/fonts\/helvetiker_bold\.typeface\.json(?=['"]\s*;)/m;
  const migrated = text.replace(importLine, `$1${newImport}`);
  const destination = path.join(dir, fontDirectory);
  const guidance = `The old starter font import in src/scene.tsx could not be migrated safely. Copy ${font} and LICENSE from the checked starter font into ${fontDirectory}, replace ${oldImport} with ${newImport}, and Rebuild again.`;
  if (migrated.includes(oldImport)) throw new Error(guidance);
  assertWritablePath(core, owner, destination);
  const stamp = randomUUID().slice(0, 8), staged = `${destination}.${stamp}.tmp`, edited = `${source}.${stamp}.tmp`;
  assertWritablePath(core, owner, staged); assertWritablePath(core, owner, edited);
  try {
    const files = await stageVendored('fonts', staged, { repo: core });
    const exists = await fs.lstat(destination).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; });
    if (!exists) await fs.rename(staged, destination);
    else for (const file of files) {
      const existing = path.join(destination, file.path);
      assertWritablePath(core, owner, existing);
      const bytes = await fs.readFile(existing).catch(() => null);
      if (!bytes || bytes.length !== file.size || createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw new Error(guidance);
    }
    await fs.writeFile(edited, migrated, { flag: 'wx' });
    if (await fs.readFile(source, 'utf8') !== text) throw new Error('src/scene.tsx changed while preparing the starter font; Rebuild again.');
    await fs.rename(edited, source);
    log(`Migrated the starter font in src/scene.tsx to the checked asset in ${fontDirectory}; all other scene code was kept.`);
  } finally {
    await fs.rm(staged, { recursive: true, force: true });
    await fs.rm(edited, { force: true });
  }
}
