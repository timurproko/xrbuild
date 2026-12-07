import fs from 'node:fs/promises';
import path from 'node:path';
import { dependencyProjection, dependencyMember, type DependencyProjection } from './dependency-payload.ts';
import { MESH_RUNTIME_RECEIPT, verifiedMeshGeneration } from './hand-mesh-runtime.ts';
import { loadVendorPathExceptions, resolveVendorPathReviews } from './vendor-path-reviews.ts';
import { digest, inPool, plainPath, portableFile, runtimePortableFile, withPathPass, type ContentFile, type ContentPlan, type PluginPayloadContext } from './package-content.ts';
import type { ProgressSink } from './progress-report.ts';

const runtimeFiles = new WeakMap<object, { source: string; hash: string; relative: string }>();
export function assertRuntimePayloadFile(file: ContentFile) {
  if (!file.runtimeProof) return;
  const proof = runtimeFiles.get(file.runtimeProof);
  if (!proof || file.source !== proof.source || file.hash !== proof.hash || file.relative !== proof.relative && !file.relative.endsWith(`/${proof.relative}`)) throw new Error('Runtime payload provenance does not match these bytes or destination');
  runtimePortableFile(file.relative);
}
export interface PayloadOptions { assetsOnly?: boolean; signal?: AbortSignal; verifiedRuntime?: object; notices?: ContentPlan[];
  /** Hears of each payload file once it is hashed, with its size; display only. */
  progress?: ProgressSink }
function relative(value: unknown, dot = false): asserts value is string {
  if (dot && value === '.') return;
  if (typeof value !== 'string' || !value || value.includes('\\') || value.includes(':') || value.split('/').some(p => !p || p === '.' || p === '..' || !/^[\w .@+-]+$/.test(p))) throw new Error('payload paths must be relative and contained');
}
function glob(pattern: string): RegExp {
  relative(pattern.replaceAll('**', 'wildcard').replaceAll('*', 'wildcard').replaceAll('?', 'wildcard'));
  return new RegExp('^' + pattern.split('/').map(p => p === '**' ? '(?:[^/]+/)*' : p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '[^/]*').replaceAll('?', '[^/]')).join('/').replaceAll('(?:[^/]+/)*/', '(?:[^/]+/)*') + '$');
}
async function inventory(root: string, prefix = '', signal?: AbortSignal, budget = { count: 0 }): Promise<string[]> {
  signal?.throwIfAborted();
  await plainPath(path.join(root, prefix));
  const files: string[] = [];
  for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
    signal?.throwIfAborted();
    if (++budget.count > 65536) throw new Error('oversized payload inventory');
    const file = prefix ? `${prefix}/${entry.name}` : entry.name;
    await plainPath(path.join(root, file));
    if (entry.isDirectory()) files.push(...await inventory(root, file, signal, budget)); else files.push(file);
  }
  return files.sort();
}

/** No environment variables, external paths, implicit dependency discovery or executable CMake. */
async function readPluginPayloadPass(bin: string, value: any, context?: PluginPayloadContext, meshRuntime?: string, options: PayloadOptions = {}): Promise<ContentPlan> {
  const label = path.basename(context?.sourceRoot ?? path.dirname(bin));
  try {
    if (Object.keys(value).some(k => !['version', 'files', 'notices', 'vendorPathExceptions'].includes(k)) || !Array.isArray(value.files) || !value.files.length || value.files.length > 1024) throw new Error('invalid version 2 payload manifest');
    const reviews = await loadVendorPathExceptions(value.vendorPathExceptions, context, options.signal);
    const dependencyEntries = new Map<string, string>(), preparedEntries = new Set<string>();
    const proof = verifiedMeshGeneration(options.verifiedRuntime);
    // Verified roots are canonical; Windows temp paths can use 8.3 or drive-case aliases.
    // Reject links before comparing physical roots, just as for the owning source directory.
    if (options.verifiedRuntime && (!proof || !meshRuntime || await fs.realpath(await plainPath(meshRuntime)) !== path.resolve(proof.root) || !context || await fs.realpath(await plainPath(context.sourceRoot)) !== proof.sourceRoot)) throw new Error('Invalid verified runtime provenance');
    const receiptFiles = new Map(proof?.files.map(file => [file.file, file]));
    const noticePaths = value.notices ?? [];
    if (!Array.isArray(noticePaths) || noticePaths.length > 64 || new Set(noticePaths).size !== noticePaths.length) throw new Error('invalid payload notices');
    const noticeName = (file: string) => /(?:^|[-_])(?:licen[cs]es?|notices?|copying|copyright)(?:[._-]|$)/i.test(path.posix.basename(file));
    for (const notice of noticePaths) { portableFile(notice); if (!noticeName(notice)) throw new Error('invalid notice filename'); }
    let externalNotice = false;
    for (const plan of options.notices ?? []) {
      for (const file of plan.files) {
        options.signal?.throwIfAborted(); portableFile(file.relative);
        if (!noticeName(file.relative) || await digest(file.source ?? path.join(plan.root, file.relative)) !== file.hash) throw new Error('Required runtime notice is missing or changed');
        externalNotice = true;
      }
    }
    const files: ContentPlan['files'] = [];
    const seen = new Set<string>();
    for (const [index, entry] of value.files.entries()) {
      options.signal?.throwIfAborted();
      try {
        if (!entry || typeof entry !== 'object' || Object.keys(entry).some(k => !['from', 'include', 'to', 'redistributable'].includes(k)) || !Array.isArray(entry.include) || !entry.include.length || entry.include.length > 1024) throw new Error('invalid payload entry');
        if (entry.redistributable !== undefined && entry.redistributable !== true) throw new Error('runtime payload is not approved for redistribution');
        relative(entry.to ?? '.', true);
        let root: string, pins: Record<string, string> | undefined, dependency: DependencyProjection | undefined;
        if (entry.from === 'runtime' && meshRuntime) {
          root = meshRuntime;
        } else if (typeof entry.from === 'string' && entry.from.startsWith('dependency:')) {
          if (!context) throw new Error('dependency payload needs its resolved plugin owner');
          const id = entry.from.slice(11);
          const declaration = JSON.parse(await fs.readFile(await plainPath(path.join(context.sourceRoot, 'deps.json')), 'utf8'));
          const sources = Array.isArray(declaration) ? declaration : declaration.sources;
          dependency = dependencyProjection(sources, id, context.dependencyRoot);
          const source = dependency.dependency;
          relative(source.dest);
          root = dependency.root;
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
        // A file dependency projects a singleton, never its parent directory's inventory.
        if (dependency?.file !== undefined) {
          const stat = await fs.lstat(await plainPath(path.join(root, dependency.file)));
          if (!stat.isFile()) throw new Error('File dependency must be a regular unlinked file');
        }
        const available = (dependency?.file !== undefined ? [dependency.file] : await inventory(root, '', options.signal)).filter(file => !meshRuntime || file !== MESH_RUNTIME_RECEIPT);
        // Destination checks depend on earlier files, so they run in order first, stopping at the first refusal. Then the
        // files before it are hashed in a bounded pool; a hashing refusal there comes first, as it would one file at a time.
        const candidates: { file: string; destination: string; privileged: boolean; source: string }[] = [];
        let refusal: unknown;
        try {
          for (const pattern of entry.include) {
            if (typeof pattern !== 'string') throw new Error('include must contain relative patterns');
            const matcher = glob(pattern), matches = available.filter(file => matcher.test(file));
            if (!matches.length) throw new Error(`missing declared payload ${pattern}`);
            for (const file of matches) {
              const destination = entry.to && entry.to !== '.' ? `${entry.to}/${file}` : file;
              const privileged = entry.from === 'runtime' && !!proof;
              if (privileged) {
                if (entry.redistributable !== true || !externalNotice && !noticePaths.length) throw new Error('Verified runtime needs explicit redistribution approval and notice coverage');
                runtimePortableFile(file); runtimePortableFile(destination);
              } else portableFile(destination);
              if (seen.has(destination.toLowerCase())) throw new Error(`duplicate payload destination ${destination}`);
              seen.add(destination.toLowerCase()); candidates.push({ file, destination, privileged, source: path.join(root, file) });
              if (files.length + candidates.length > 32768) throw new Error('oversized payload');
            }
          }
        } catch (error) { refusal = error; }
        const hashes = await inPool(candidates, async ({ file, privileged, source }) => {
          const hash = await digest(source, options.signal);
          if (privileged && receiptFiles.get(file)?.sha256 !== hash) throw new Error('Runtime file lacks matching receipt-verified provenance');
          if (pins && dependency && dependency.dependency.kind !== 'archive') {
            const { key } = dependencyMember(dependency, file);
            if (!Object.hasOwn(pins, key) || pins[key] !== hash) throw new Error(`dependency file is missing a matching pin: ${file}`);
          }
          return { hash, size: options.progress ? (await fs.stat(source)).size : 0 };
        }, options.signal, ({ size }, at) => options.progress?.add(size, candidates[at].destination));
        candidates.forEach(({ destination, privileged, source }, at) => {
          const hash = hashes[at].hash, item: ContentFile = { relative: destination, hash, source };
          if (privileged) { item.runtimeProof = Object.freeze({}); runtimeFiles.set(item.runtimeProof, { source, hash, relative: destination }); preparedEntries.add(destination); }
          if (typeof entry.from === 'string' && entry.from.startsWith('dependency:')) dependencyEntries.set(destination, entry.from.slice(11));
          files.push(item);
        });
        if (refusal) throw refusal;
      } catch (error) { throw new Error(`entry ${index}: ${(error as Error).message}`); }
    }
    for (const notice of noticePaths) if (!files.some(f => f.relative === notice)) throw new Error(`Missing declared runtime notice ${notice}`);
    if (!meshRuntime && !options.assetsOnly && !files.some(f => /\.dll$/i.test(f.relative))) throw new Error('no declared plugin DLL');
    const plan = { root: bin, files: files.sort((a, b) => a.relative.localeCompare(b.relative)) };
    await resolveVendorPathReviews(plan, reviews.declaration, context, dependencyEntries, options.signal, preparedEntries, meshRuntime, reviews.input);
    return plan;
  } catch (error) { throw new Error(`Plugin ${label}: ${(error as Error).message}`); }
}
export function readPluginPayload(...args: Parameters<typeof readPluginPayloadPass>) { return withPathPass(() => readPluginPayloadPass(...args)); }
