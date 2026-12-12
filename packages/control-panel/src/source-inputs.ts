// Read-only exception for pnpm's installed file-package mirrors, never arbitrary source links.
import fs from 'node:fs/promises';
import path from 'node:path';
import { plainPath } from './package-content.ts';
import { buildInventory } from './embedded-inputs.ts';
import { sourcePayloadPath } from './source-payload.ts';
import { signingFileIndex, copyCheckedInput, type SigningFileIndex } from './private-signing-files.ts';

export { assertSourceEntries } from './source-entries.ts';

export function sourceInputs(source: string, owner: string) {
  const packages = new Map<string, string[]>();
  let signing: Promise<SigningFileIndex> | undefined;
  const privateInputs = () => signing ??= signingFileIndex([source, owner]);
  const canonical = (file: string) => process.platform === 'win32' ? file.toLowerCase() : file;
  const missing = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };
  const registerPackage = async (root: string, name: string, version?: string) => {
    if (!version?.startsWith('file:') || !/^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+$/i.test(name)) return;
    const mirrors = new Set<string>();
    for (let directory = source; ; directory = path.dirname(directory)) {
      const store = path.join(directory, 'node_modules', '.pnpm');
      if (await fs.lstat(store).catch(missing)) {
        await plainPath(store);
        // Enumerate only concrete local-package folders; never follow public node_modules links.
        const prefix = `${name.replace('/', '+')}@file+`;
        for (const entry of await fs.readdir(store, { withFileTypes: true })) if (entry.name.startsWith(prefix)) {
          if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('Installed source package mirror must be an unlinked directory');
          const mirror = path.join(store, entry.name, 'node_modules', name);
          if (await fs.lstat(mirror).catch(missing)) { await plainPath(mirror); mirrors.add(await fs.realpath(mirror)); }
        }
      }
      if (directory === owner || path.dirname(directory) === directory) break;
    }
    packages.set(root, [...mirrors]);
  };
  const validateLinkedFile = async (file: string) => {
    await plainPath(path.dirname(file));
    const stat = await fs.lstat(file, { bigint: true });
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${file}: source input must be a regular file`);
    (await privateInputs()).assertNotSigning(file, stat);
    if (stat.nlink === 1n) return;
    const names = new Set([canonical(await fs.realpath(file))]);
    for (const [root, mirrors] of packages) {
      const relative = path.relative(root, file);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
      for (const mirror of mirrors) {
        const candidate = path.join(mirror, relative);
        const copy = await fs.lstat(candidate, { bigint: true }).catch(missing);
        if (!copy) continue;
        await plainPath(path.dirname(candidate));
        if (copy.isSymbolicLink() || !copy.isFile()) throw new Error('Installed source package mirror contains a symbolic link');
        if (copy.ino === stat.ino && copy.dev === stat.dev) names.add(canonical(await fs.realpath(candidate)));
      }
    }
    // Count the union of mirrors for nested selected packages, never unknown aliases.
    if (BigInt(names.size) !== stat.nlink) throw new Error(`${file}: source hard link is not fully accounted for by installed pnpm file-package mirrors`);
  };
  const readJson = async (file: string) => {
    await validateLinkedFile(file);
    const before = await fs.lstat(file, { bigint: true }), handle = await fs.open(file, 'r');
    try {
      const opened = await handle.stat({ bigint: true });
      if (opened.ino !== before.ino || opened.dev !== before.dev || opened.nlink !== before.nlink) throw new Error('Source metadata changed while opening');
      (await privateInputs()).assertNotSigning(file, opened);
      const text = await handle.readFile('utf8'), after = await handle.stat({ bigint: true });
      await validateLinkedFile(file);
      if (after.ino !== before.ino || after.dev !== before.dev || after.nlink !== before.nlink || after.size !== before.size || after.mtimeNs !== before.mtimeNs) throw new Error('Source metadata changed while reading');
      return JSON.parse(text);
    } finally { await handle.close(); }
  };
  const copy = async (file: string, target: string, signal?: AbortSignal) => copyCheckedInput(file, target, async stat => {
    (await privateInputs()).assertNotSigning(file, stat); await validateLinkedFile(file);
  }, signal);
  return { registerPackage, readJson, copy, inventory: (root: string, excluded: string[]) => buildInventory(root, true, excluded, validateLinkedFile, sourcePayloadPath) };
}
