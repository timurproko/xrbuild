import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { stageVendored } from '@xr-build/vendored/stage';
import { assertWritablePath } from './project-access.ts';
import { isCoreCopyBackup } from './core-copy-backup.ts';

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

const generated = 'src/scene.tsx';
const ignored = new Set(['node_modules', 'assets', 'dist', 'build', 'out', 'coverage', 'runtime']);
async function* legacyImportFiles(dir: string, parent = ''): AsyncGenerator<{ file: string; text: string }> {
  const entries = await fs.readdir(path.join(dir, parent), { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || ignored.has(entry.name.toLowerCase()) || isCoreCopyBackup(entry.name)) continue;
    const file = parent ? `${parent}/${entry.name}` : entry.name;
    if (entry.isDirectory()) yield* legacyImportFiles(dir, file);
    else if (entry.isFile() && /\.(?:[cm]?[jt]sx?|vue|svelte|html)$/i.test(file)) {
      const text = await fs.readFile(path.join(dir, file), 'utf8');
      if (text.includes(oldImport)) yield { file, text };
    }
  }
}
const manualMigration = (file: string): string => {
  const relative = path.posix.relative(path.posix.dirname(file), `${fontDirectory}/${font}`);
  const localImport = relative.startsWith('.') ? relative : `./${relative}`;
  return `The old starter font import in ${file} could not be migrated safely. Copy ${font} and LICENSE from the checked starter font into ${fontDirectory}, replace ${oldImport} with ${localImport} in ${file}, and Rebuild again.`;
};

/** Replace only the original template's import; refuse moved or ambiguous uses before advancing pins. */
export async function migrateTemplateFont(core: string, owner: string, dir: string, log: (line: string) => void): Promise<void> {
  let original: string | undefined;
  for await (const { file, text } of legacyImportFiles(dir)) {
    if (file !== generated) throw new Error(manualMigration(file));
    original = text;
  }
  if (original === undefined) return;
  const source = path.join(dir, generated), text = original;
  assertWritablePath(core, owner, source);
  const importLine = /^(\s*import\s+fontData\s+from\s+['"])three\/examples\/fonts\/helvetiker_bold\.typeface\.json(?=['"]\s*;)/m;
  const migrated = text.replace(importLine, `$1${newImport}`);
  const destination = path.join(dir, fontDirectory);
  const guidance = manualMigration(generated);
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
