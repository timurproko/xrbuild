import fs from 'node:fs/promises';
import path from 'node:path';
import { digest, plainPath, portableFile, type ContentPlan, type PluginPayloadContext } from './package-content.ts';

function relative(value: unknown, dot = false): asserts value is string {
  if (dot && value === '.') return;
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes(':') || value.split('/').some(p => !p || p === '.' || p === '..' || !/^[\w .@+-]+$/.test(p))) throw new Error('payload paths must be relative and contained');
}
function glob(pattern: string): RegExp {
  relative(pattern.replaceAll('**', 'wildcard').replaceAll('*', 'wildcard').replaceAll('?', 'wildcard'));
  return new RegExp('^' + pattern.split('/').map(p => p === '**' ? '(?:[^/]+/)*' : p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*').replaceAll('?', '[^/]')).join('/').replaceAll('(?:[^/]+/)*/', '(?:[^/]+/)*') + '$');
}
async function inventory(root: string, prefix = ''): Promise<string[]> {
  await plainPath(path.join(root, prefix));
  const files: string[] = [];
  for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
    const file = prefix ? `${prefix}/${entry.name}` : entry.name;
    await plainPath(path.join(root, file));
    if (entry.isDirectory()) files.push(...await inventory(root, file)); else files.push(file);
  }
  return files.sort();
}

/** No environment variables, external paths, implicit dependency discovery or executable CMake. */
export async function readPluginPayload(bin: string, value: any, context?: PluginPayloadContext, meshRuntime?: string, options: { assetsOnly?: boolean; signal?: AbortSignal } = {}): Promise<ContentPlan> {
  const label = path.basename(context?.sourceRoot ?? path.dirname(bin));
  try {
    if (Object.keys(value).some(k => !['version', 'files'].includes(k)) || !Array.isArray(value.files) || !value.files.length || value.files.length > 1024) throw new Error('invalid version 2 payload manifest');
    const files: ContentPlan['files'] = [];
    const seen = new Set<string>();
    for (const [index, entry] of value.files.entries()) {
      options.signal?.throwIfAborted();
      try {
        if (!entry || typeof entry !== 'object' || Object.keys(entry).some(k => !['from', 'include', 'to', 'redistributable'].includes(k)) || !Array.isArray(entry.include) || !entry.include.length || entry.include.length > 1024) throw new Error('invalid payload entry');
        if (entry.redistributable !== undefined && entry.redistributable !== true) throw new Error('runtime payload is not approved for redistribution');
        relative(entry.to ?? '.', true);
        let root: string, pins: Record<string, string> | undefined, prefix = '';
        if (entry.from === 'runtime' && meshRuntime) {
          root = meshRuntime;
        } else if (typeof entry.from === 'string' && entry.from.startsWith('dependency:')) {
          if (!context) throw new Error('dependency payload needs its resolved plugin owner');
          const id = entry.from.slice(11); relative(id);
          const declaration = JSON.parse(await fs.readFile(await plainPath(path.join(context.sourceRoot, 'deps.json')), 'utf8'));
          const sources = Array.isArray(declaration) ? declaration : declaration.sources;
          const source = sources?.find((s: any) => s.id === id);
          if (!source || !['dir', 'archive'].includes(source.kind)) throw new Error(`unknown directory dependency ${id}`);
          relative(source.dest); prefix = source.dest;
          root = path.join(context.dependencyRoot, source.dest);
          pins = JSON.parse(await fs.readFile(await plainPath(path.join(context.sourceRoot, 'deps.lock.json')), 'utf8'));
          if (source.kind === 'archive') {
            const pin = pins![`archive:${id}`];
            if (!/^[a-f0-9]{64}$/.test(pin ?? '') || (await fs.readFile(await plainPath(path.join(root, '.fetched-sha256')), 'utf8')).trim() !== pin) throw new Error(`dependency ${id} is not pinned/prepared`);
          }
        } else {
          relative(entry.from, true);
          if (!context && entry.from !== 'bin') throw new Error('plugin-relative payload needs its resolved owner');
          root = entry.from === 'bin' ? bin : path.join(context!.sourceRoot, entry.from);
        }
        const available = (await inventory(root)).filter(file => !meshRuntime || file !== '.xrb-hand-mesh-runtime.json');
        for (const pattern of entry.include) {
          if (typeof pattern !== 'string') throw new Error('include must contain relative patterns');
          const matcher = glob(pattern), matches = available.filter(file => matcher.test(file));
          if (!matches.length) throw new Error(`missing declared payload ${pattern}`);
          for (const file of matches) {
            const destination = entry.to && entry.to !== '.' ? `${entry.to}/${file}` : file;
            portableFile(destination);
            if (seen.has(destination.toLowerCase())) throw new Error(`duplicate payload destination ${destination}`);
            const source = path.join(root, file), hash = await digest(source);
            if (pins && pins[`archive:${entry.from.slice(11)}`] === undefined && pins[`${prefix}/${file}`] !== hash) throw new Error(`dependency file is missing a matching pin: ${file}`);
            seen.add(destination.toLowerCase()); files.push({ relative: destination, hash, source });
            if (files.length > 32768) throw new Error('oversized payload');
          }
        }
      } catch (error) { throw new Error(`entry ${index}: ${(error as Error).message}`); }
    }
    if (!meshRuntime && !options.assetsOnly && !files.some(f => /\.dll$/i.test(f.relative))) throw new Error('no declared plugin DLL');
    return { root: bin, files: files.sort((a, b) => a.relative.localeCompare(b.relative)) };
  } catch (error) { throw new Error(`Plugin ${label}: ${(error as Error).message}`); }
}
