// Read-only exception for pnpm's installed file-package mirrors, never arbitrary source links.
import fs from 'node:fs/promises';
import path from 'node:path';
import { plainPath } from './package-content.ts';
import { buildInventory } from './embedded-inputs.ts';

export function assertSourceEntries(pkg: Record<string, any>, files: string[]) {
  const entries: string[] = [];
  const visit = (value: unknown) => {
    if (typeof value === 'string') entries.push(value);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(pkg.exports);
  for (const field of ['main', 'module', 'types', 'typings']) if (typeof pkg[field] === 'string') entries.push(pkg[field]);
  if (typeof pkg.browser === 'string') entries.push(pkg.browser);
  else if (pkg.browser && typeof pkg.browser === 'object') for (const value of Object.values(pkg.browser)) if (typeof value === 'string' && value.startsWith('.')) entries.push(value);
  for (const entry of entries) {
    const relative = entry.replace(/^\.\//, '');
    if (!relative || relative.split('/').some(part => part === '..' || part.startsWith('.')) || path.isAbsolute(relative) || relative.includes('\\')) throw new Error(`${pkg.name}: unsupported local package entry ${entry}`);
    const pattern = new RegExp(`^${relative.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
    if (!files.some(file => pattern.test(file))) throw new Error(`${pkg.name}: local package entry ${entry} is missing from source payload; compiled dependencies must expose portable source entries before export`);
  }
}

export function sourceInputs(source: string, owner: string) {
  const packages = new Map<string, string[]>();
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
    if (stat.nlink === 1n) return;
    let matched = false;
    for (const [root, mirrors] of packages) {
      const relative = path.relative(root, file);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) continue;
      const names = new Set([canonical(await fs.realpath(file))]);
      for (const mirror of mirrors) {
        const candidate = path.join(mirror, relative);
        const copy = await fs.lstat(candidate, { bigint: true }).catch(missing);
        if (!copy) continue;
        await plainPath(path.dirname(candidate));
        if (copy.isSymbolicLink() || !copy.isFile()) throw new Error('Installed source package mirror contains a symbolic link');
        if (copy.ino === stat.ino && copy.dev === stat.dev) names.add(canonical(await fs.realpath(candidate)));
      }
      // The OS link count proves there are no additional, unaccounted-for aliases (inside or outside owner).
      if (BigInt(names.size) === stat.nlink) matched = true;
    }
    if (!matched) throw new Error(`${file}: source hard link is not fully accounted for by installed pnpm file-package mirrors`);
  };
  const readJson = async (file: string) => {
    await validateLinkedFile(file);
    const before = await fs.lstat(file, { bigint: true }), handle = await fs.open(file, 'r');
    try {
      const opened = await handle.stat({ bigint: true });
      if (opened.ino !== before.ino || opened.dev !== before.dev || opened.nlink !== before.nlink) throw new Error('Source metadata changed while opening');
      const text = await handle.readFile('utf8'), after = await handle.stat({ bigint: true });
      await validateLinkedFile(file);
      if (after.ino !== before.ino || after.dev !== before.dev || after.nlink !== before.nlink || after.size !== before.size || after.mtimeNs !== before.mtimeNs) throw new Error('Source metadata changed while reading');
      return JSON.parse(text);
    } finally { await handle.close(); }
  };
  return { registerPackage, readJson, inventory: (root: string, excluded: string[]) => buildInventory(root, true, excluded, validateLinkedFile) };
}
