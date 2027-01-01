// While an embedded app runs with its dev server, mirror edits to the core runtime package into that run's
// working-generation copy, so the dev server reloads UI kit and SDK changes without a rebuild. Only the vendoring
// boundary is mirrored, so the copy stays byte-equal to what a fresh generation holds and its integrity check passes.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { appRuntimeBytes, isRuntimeFile, RUNTIME_PACKAGE } from './app-runtime.ts';
import { retryHeldRename } from './held-rename.ts';

export interface RuntimeMirror { stop(): void; settled(): Promise<void> }
export interface RuntimeMirrorOptions { source: string; target: string; log?: (line: string) => void; debounceMs?: number }

const posix = (rel: string) => rel.split(path.sep).join('/');

async function readOrNull(file: string): Promise<Buffer | null> {
  try { return await fsp.readFile(file); } catch { return null; }
}
/** Files under root/rel, as paths relative to root (rel included). */
async function listFiles(root: string, rel = ''): Promise<string[]> {
  const entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...await listFiles(root, child)); else if (entry.isFile()) out.push(child);
  }
  return out;
}

/** Bring one runtime file of the target in line with the source: copy when different, remove when gone. */
async function syncFile(source: string, target: string, rel: string): Promise<'copied' | 'removed' | null> {
  if (!isRuntimeFile(rel)) return null;
  const to = path.resolve(target, rel);
  if (path.relative(target, to).startsWith('..') || path.isAbsolute(path.relative(target, to))) return null;
  const from = path.join(source, rel);
  const stat = await fsp.stat(from).catch(() => null);
  if (stat?.isDirectory()) return null;
  const original = stat ? await readOrNull(from) : null;
  const next = original === null ? null : appRuntimeBytes(rel, original);
  if (next === null) {
    if (await readOrNull(to) === null) return null;
    await fsp.rm(to, { force: true });
    return 'removed';
  }
  const current = await readOrNull(to);
  if (current && Buffer.compare(current, next) === 0) return null;
  await fsp.mkdir(path.dirname(to), { recursive: true });
  // Readers (including the dev server) must see the old or the complete new file,
  // never writeFile's truncated/intermediate bytes. Keep the generation folder open.
  const temporary = `${to}.mirror-${randomUUID()}.tmp`;
  const staged = await fsp.open(temporary, 'wx');
  try {
    try { await staged.writeFile(next); } finally { await staged.close(); }
    await retryHeldRename(temporary, to, (from, to) => fsp.rename(from, to));
  } finally { await fsp.rm(temporary, { force: true }); }
  return 'copied';
}

/**
 * Starts mirroring `source` (the core's packages/runtime) into `target` (a generation's runtime copy): one full
 * reconciliation now, then each changed path. Files are staged and atomically replaced; the folder itself is never replaced, because a
 * running dev server holds it open.
 */
export function mirrorRuntime(o: RuntimeMirrorOptions): RuntimeMirror {
  const pending = new Set<string>();
  let timer: NodeJS.Timeout | null = null, stopped = false, work: Promise<void> = Promise.resolve();
  const run = (rels: () => Promise<string[]>) => {
    work = work.then(async () => {
      if (stopped) return;
      for (const rel of await rels()) {
        const done = await syncFile(o.source, o.target, rel).catch(e => {
          pending.add(rel);
          o.log?.(`[panel] runtime: ${rel} not mirrored: ${(e as Error).message}`);
          return null;
        });
        if (done) o.log?.(`[panel] runtime: ${done === 'copied' ? 'mirrored' : 'removed'} ${rel}`);
      }
    });
  };
  const flush = (also: string[] = []) => {
    const rels = [...pending]; pending.clear();
    // A directory event (a renamed or new folder) stands for every file under it, in source and target alike.
    run(async () => {
      const out = new Set(also);
      for (const rel of rels) {
        const under = [...await listFiles(o.source, rel), ...await listFiles(o.target, rel)];
        if (under.length) for (const file of under) out.add(file); else out.add(rel);
      }
      return [...out];
    });
  };
  // Only the vendoring boundary is walked: the copy's node_modules is never read.
  const metadata = ['package.json', 'README.md'];
  const boundary = async (root: string) => [...metadata, ...await listFiles(root, 'src')];
  run(async () => [...new Set([...await boundary(o.source), ...await boundary(o.target)])]);
  const watcher = fs.watch(o.source, { recursive: true }, (_event, name) => {
    if (stopped || !name) return;
    pending.add(posix(name.toString()));
    timer ??= setTimeout(() => { timer = null; flush(); }, o.debounceMs ?? 100);
  });
  watcher.on('error', e => o.log?.(`[panel] runtime: watching stopped: ${e.message}`));
  // Recursive watching can miss root metadata edits or give no further event for a failed replacement.
  // This fallback only rechecks metadata and pending paths; it does not rescan the source tree.
  let metadataTimer: NodeJS.Timeout | undefined;
  const checkMetadata = () => {
    if (stopped) return;
    metadataTimer = setTimeout(() => {
      if (timer) run(async () => metadata); else flush(metadata);
      void work.then(checkMetadata);
    }, 1000).unref();
  };
  void work.then(checkMetadata);
  return {
    stop() { if (stopped) return; stopped = true; if (timer) clearTimeout(timer); timer = null; clearTimeout(metadataTimer); watcher.close(); },
    settled: () => work,
  };
}

/**
 * The live runtime link of a project's dev server: an embedded working generation (workingRoot) that vendors the
 * runtime as RUNTIME_PACKAGE follows the core's packages/runtime. A custom project (no working generation, its own
 * runtime/ copy) or a generation without a vendored runtime gets none.
 */
export async function liveRuntimeFor(core: string, workingRoot: string | undefined): Promise<{ source: string; target: string } | undefined> {
  if (!workingRoot) return undefined;
  const target = path.join(workingRoot, RUNTIME_PACKAGE);
  return (await fsp.stat(target).catch(() => null))?.isDirectory() ? { source: path.join(core, 'packages', 'runtime'), target } : undefined;
}
