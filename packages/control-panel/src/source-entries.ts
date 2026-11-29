// Entry completeness is proved against original files, not just one match in a filtered inventory.
import fs from 'node:fs/promises';
import path from 'node:path';
import { plainPath } from './package-content.ts';

interface Entry { field: string; target: string; patterns: boolean }
export async function assertSourceEntries(pkg: Record<string, any>, files: string[], originalRoot: string): Promise<void> {
  const entries: Entry[] = [], retained = new Set(files), name = pkg.name ?? '(unnamed package)';
  const fail = (field: string, reason: string): never => { throw new Error(`${name}: ${field}: ${reason}`); };
  const add = (field: string, target: unknown, patterns = false) => {
    if (typeof target !== 'string' || !target) fail(field, 'cannot establish entry completeness for a non-string/empty target');
    entries.push({ field, target: target as string, patterns });
    if (entries.length > 1024) fail(field, 'cannot establish entry completeness: too many targets');
  };
  const visit = (field: string, value: unknown, depth = 0, patterns = false) => {
    if (depth > 32) fail(field, 'cannot establish entry completeness: nested target limit exceeded');
    if (value === null) return; // Explicitly unavailable exports/imports are not files.
    if (typeof value === 'string') {
      if ((field.startsWith('exports') || field.startsWith('imports')) && !value.startsWith('./')) fail(field, `cannot establish completeness of non-local target ${JSON.stringify(value)}`);
      add(field, value, patterns);
    } else if (Array.isArray(value)) value.forEach((item, index) => visit(`${field}[${index}]`, item, depth + 1, patterns));
    else if (value && typeof value === 'object') for (const [key, target] of Object.entries(value)) {
      const selector = key === '.' || key.startsWith('./') || key.startsWith('#');
      if (selector && key.split('*').length > 2) fail(`${field}[${JSON.stringify(key)}]`, 'cannot establish completeness of a repeated-pattern selector');
      visit(`${field}[${JSON.stringify(key)}]`, target, depth + 1, selector ? key.includes('*') : patterns);
    }
    else fail(field, 'cannot establish entry completeness for this target form');
  };
  for (const field of ['exports', 'imports']) if (pkg[field] !== undefined) visit(field, pkg[field]);
  if (pkg.typesVersions !== undefined) {
    if (!pkg.typesVersions || typeof pkg.typesVersions !== 'object' || Array.isArray(pkg.typesVersions)) fail('typesVersions', 'cannot establish completeness for this version map');
    for (const [version, mappings] of Object.entries(pkg.typesVersions)) {
      const field = `typesVersions[${JSON.stringify(version)}]`;
      if (!mappings || typeof mappings !== 'object' || Array.isArray(mappings)) fail(field, 'cannot establish completeness for this path map');
      for (const [selector, target] of Object.entries(mappings as object)) {
        if (selector.split('*').length > 2 || !Array.isArray(target)) fail(`${field}[${JSON.stringify(selector)}]`, 'cannot establish completeness for this path-pattern target');
        visit(`${field}[${JSON.stringify(selector)}]`, target, 0, selector.includes('*'));
      }
    }
  }
  for (const field of ['main', 'module', 'types', 'typings']) if (pkg[field] !== undefined) add(field, pkg[field]);
  if (typeof pkg.bin === 'string') add('bin', pkg.bin);
  else if (pkg.bin !== undefined) {
    if (!pkg.bin || typeof pkg.bin !== 'object' || Array.isArray(pkg.bin)) fail('bin', 'cannot establish completeness for this command map');
    for (const [command, target] of Object.entries(pkg.bin)) add(`bin[${JSON.stringify(command)}]`, target);
  }
  if (pkg.directories?.bin !== undefined) fail('directories.bin', 'cannot establish completeness of an implicit command directory; declare concrete bin entries');
  if (typeof pkg.browser === 'string') add('browser', pkg.browser);
  else if (pkg.browser !== undefined) {
    if (!pkg.browser || typeof pkg.browser !== 'object' || Array.isArray(pkg.browser)) fail('browser', 'cannot establish completeness for this alias map');
    for (const [key, target] of Object.entries(pkg.browser)) {
      if (target === false) continue;
      if (typeof target !== 'string' || !target.startsWith('./')) fail(`browser[${JSON.stringify(key)}]`, `cannot establish completeness of non-local alias target ${JSON.stringify(target)}`);
      add(`browser[${JSON.stringify(key)}]`, target);
    }
  }
  const cache = new Map<string, string[]>();
  for (const { field, target, patterns } of entries) {
    const relative = target.replace(/^\.\//, '');
    if (!relative || path.isAbsolute(relative) || /[\\:%?#]/.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..' || part.toLowerCase() === 'node_modules')) fail(field, `cannot establish completeness of unsupported target ${JSON.stringify(target)}`);
    if (target.length > 240 || relative.split('*').length > 2) fail(field, `cannot establish completeness of oversized/repeated pattern target ${JSON.stringify(target)}`);
    if (relative.includes('*') && !patterns) fail(field, `cannot establish completeness of unsupported pattern target ${JSON.stringify(target)}`);
    let matches = cache.get(relative);
    if (!matches) {
      matches = [];
      const pattern = new RegExp(`^${relative.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
      const wildcard = relative.indexOf('*');
      const prefix = wildcard < 0 ? relative : relative.slice(0, relative.lastIndexOf('/', wildcard) + 1).replace(/\/$/, '');
      let visited = 0;
      const inspect = async (file: string, depth = 0): Promise<void> => {
        if (++visited > 20000 || depth > 64) fail(field, `cannot establish completeness of ${JSON.stringify(target)}: original-target enumeration limit exceeded`);
        const absolute = path.join(originalRoot, file);
        let stat;
        try { await plainPath(path.dirname(absolute)); stat = await fs.lstat(absolute); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return; fail(field, `cannot establish completeness of ${JSON.stringify(target)}: unsafe original target ${file || '.'}`); }
        if (!stat || stat.isSymbolicLink() || !stat.isFile() && !stat.isDirectory()) return fail(field, `cannot establish completeness of ${JSON.stringify(target)}: linked/unsupported original target ${file || '.'}`);
        if (stat.isFile()) { if (pattern.test(file)) matches!.push(file); return; }
        if (wildcard < 0) fail(field, `cannot establish completeness of directory target ${JSON.stringify(target)}; declare concrete files`);
        let children: string[];
        try { children = await fs.readdir(absolute); }
        catch { return fail(field, `cannot establish completeness of ${JSON.stringify(target)}: unreadable original directory ${file || '.'}`); }
        for (const entry of children.sort()) {
          // Never silently prune a possibly matching subtree (including non-Node pattern forms).
          if (entry.toLowerCase() === 'node_modules') fail(field, `cannot establish completeness of ${JSON.stringify(target)}: pattern crosses an installed node_modules tree; declare a narrower source target`);
          await inspect(file ? `${file}/${entry}` : entry, depth + 1);
        }
      };
      await inspect(prefix);
      cache.set(relative, matches);
    }
    if (!matches.length) fail(field, `target ${JSON.stringify(target)} has no concrete original files; completeness cannot be established`);
    const missing = matches.find(file => !retained.has(file));
    if (missing) fail(field, `target ${JSON.stringify(target)} includes original file ${missing}, excluded from source payload; expose portable source entries before export`);
  }
}
