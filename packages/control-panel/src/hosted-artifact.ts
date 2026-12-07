// Format adapters are trusted installed code, not target-build success receipts.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { TargetBuildOptions } from './packagers.ts';
import { plainPath, digest } from './package-content.ts';

export interface HostedArtifactPlan {
  version: 1;
  /** Every required built-tree member maps once. Hashes always come from built.files. */
  paths: Readonly<Record<string, string>>;
  /** Deterministic format-owned metadata, never a replacement for a closure member. */
  generated?: Readonly<Record<string, string | Uint8Array>>;
}
export type ArtifactVisitor = (name: string, bytes: AsyncIterable<Uint8Array>) => Promise<void>;
export interface HostedArtifactAdapter {
  plan(input: TargetBuildOptions): HostedArtifactPlan | Promise<HostedArtifactPlan>;
  inspect(file: string, visit: ArtifactVisitor, signal?: AbortSignal): Promise<void>;
}
export const MAX_INSTALLED_BYTES = 32 * 1024 ** 3, MAX_INSTALLED_FILES = 131072;
export function installedPath(name: string): string {
  if (!name || name.length > 1024 || /[\\:\x00-\x1f\x7f]/.test(name) || name.split('/').some(s => !s || s === '.' || s === '..' || /[. ]$/.test(s) || /[<>"|?*]/.test(s) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(s))) throw new Error(`Unsafe installed path: ${name}`);
  return name;
}
const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export function artifactInventory(input: TargetBuildOptions, plan: HostedArtifactPlan): Readonly<Record<string, string>> {
  if (plan.version !== 1) throw new Error('Unsupported hosted artifact plan');
  const expected: Record<string, string> = Object.create(null), names = new Set<string>();
  const add = (name: string, hash: string) => {
    installedPath(name);
    if (!/^[a-f0-9]{64}$/.test(hash) || names.has(name.toLowerCase())) throw new Error(`Conflicting installed path: ${name}`);
    names.add(name.toLowerCase()); expected[name] = hash;
  };
  if (input.project.config?.handMesh?.prerequisite) {
    const host = plan.paths['runtime/app-host.exe'];
    if (!host) throw new Error('Prerequisite artifact drops its host');
    const base = path.posix.dirname(installedPath(host));
    for (const source of Object.keys(input.built.files).filter(p => /^runtime\/(?:hand-mesh\/|prerequisites\/|mesh-supervisor\.exe$)/.test(p))) {
      const relative = source.slice('runtime/'.length), expectedPath = base === '.' ? relative : `${base}/${relative}`;
      if (plan.paths[source] !== expectedPath) throw new Error(`Prerequisite artifact changes a host-relative path: ${source}`);
    }
  }
  for (const [source, hash] of Object.entries(input.built.files)) {
    if (input.project.embed === false && source.startsWith('app/')) {
      if (Object.hasOwn(plan.paths, source)) throw new Error(`Online package must omit local app content: ${source}`);
      continue;
    }
    if (!Object.hasOwn(plan.paths, source)) throw new Error(`Artifact plan drops required closure file: ${source}`);
    add(plan.paths[source], hash);
  }
  for (const source of Object.keys(plan.paths)) if (!Object.hasOwn(input.built.files, source)) throw new Error(`Artifact plan names an undeclared source: ${source}`);
  for (const [name, bytes] of Object.entries(plan.generated ?? {})) {
    if (!(typeof bytes === 'string' || bytes instanceof Uint8Array) || Buffer.byteLength(bytes) > 1024 * 1024) throw new Error('Invalid generated artifact metadata');
    add(name, sha(bytes));
  }
  if (Object.keys(expected).length > MAX_INSTALLED_FILES) throw new Error('Installed inventory exceeds file limit');
  for (const name of Object.keys(expected)) {
    const parts = name.split('/'); parts.pop();
    while (parts.length) { if (names.has(parts.join('/').toLowerCase())) throw new Error(`Installed file/directory collision: ${name}`); parts.pop(); }
  }
  return Object.freeze(expected);
}

export async function reconcileArtifact(file: string, expected: Readonly<Record<string, string>>, inspect: HostedArtifactAdapter['inspect'], signal?: AbortSignal) {
  const seen = new Set<string>(); let bytes = 0, files = 0;
  const directories = new Set<string>();
  for (const name of Object.keys(expected)) { const parts = name.split('/'); parts.pop(); while (parts.length) { directories.add(parts.join('/')); parts.pop(); } }
  await inspect(file, async (name, content) => {
    signal?.throwIfAborted();
    const directory = name.endsWith('/'), canonical = installedPath(directory ? name.slice(0, -1) : name);
    const key = canonical.toLowerCase();
    if (seen.has(key)) throw new Error(`Duplicate installed path: ${name}`);
    seen.add(key);
    if (directory ? !directories.has(canonical) : !Object.hasOwn(expected, name)) throw new Error(`Unexpected installed path: ${name}`);
    const hash = createHash('sha256'); let length = 0;
    for await (const chunk of content) {
      signal?.throwIfAborted(); length += chunk.byteLength; bytes += chunk.byteLength;
      if (!Number.isSafeInteger(bytes) || bytes > MAX_INSTALLED_BYTES || directory && length) throw new Error('Installed payload exceeds bounded size');
      hash.update(chunk);
    }
    if (!directory) {
      if (++files > MAX_INSTALLED_FILES || hash.digest('hex') !== expected[name]) throw new Error(`Installed SHA-256 mismatch: ${name}`);
    }
  }, signal);
  for (const name of Object.keys(expected)) if (!seen.has(name.toLowerCase())) throw new Error(`Missing installed path: ${name}`);
  return { files, bytes };
}

/** Folder adapter is useful for materialization and fixtures; it never prunes runtime paths. */
export const inspectInstalledFolder: HostedArtifactAdapter['inspect'] = async (root, visit, signal) => {
  let count = 0;
  const walk = async (relative: string) => {
    signal?.throwIfAborted();
    for (const entry of await fs.readdir(await plainPath(path.join(root, relative)), { withFileTypes: true })) {
      if (++count > MAX_INSTALLED_FILES * 4) throw new Error('Installed tree exceeds entry limit');
      const name = relative ? `${relative}/${entry.name}` : entry.name, full = await plainPath(path.join(root, name));
      if (entry.isDirectory()) { await visit(`${name}/`, (async function* () {})()); await walk(name); }
      else {
        const handle = await fs.open(full, 'r');
        try { await visit(name, handle.createReadStream({ autoClose: false, highWaterMark: 65536 })); } finally { await handle.close(); }
      }
    }
  };
  await walk('');
};

/** Copy to a new owned file and hash while copying, so a changed inspected source cannot publish. */
export async function publishArtifact(source: string, out: string, relative: string, expectedHash: string, signal?: AbortSignal) {
  installedPath(relative); await plainPath(source); await plainPath(out, true); await fs.mkdir(out, { recursive: true });
  const destination = path.join(out, relative); await plainPath(destination, true); await fs.mkdir(path.dirname(destination), { recursive: true });
  const generation = await fs.mkdtemp(path.join(out, '.verified-')), temporary = path.join(generation, 'artifact');
  try {
    const input = await fs.open(source, 'r'), output = await fs.open(temporary, 'wx');
    const hash = createHash('sha256');
    try {
      for await (const chunk of input.createReadStream({ autoClose: false, highWaterMark: 65536 })) {
        signal?.throwIfAborted(); hash.update(chunk); await output.writeFile(chunk);
      }
    } finally { await input.close(); await output.close(); }
    if (hash.digest('hex') !== expectedHash || await digest(temporary, signal) !== expectedHash) throw new Error('Artifact changed after inspection');
    signal?.throwIfAborted();
    // Exclusive publication; never overwrite an old version. A packager that names its file without the version
    // (Desktop and Station use the title alone) meets an earlier build of this version here: say which file stops it instead of EEXIST.
    try { await fs.link(temporary, destination); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      throw new Error(`A package named "${relative}" already exists in ${out}; it was kept, so this build was not published. Delete or move that package, then build again.`, { cause: error });
    }
    return destination;
  } finally { await fs.rm(generation, { recursive: true, force: true }); }
}
