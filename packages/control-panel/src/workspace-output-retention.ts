// Automatic, bounded retention of proven regenerable generated output in the selected real workspace. Only the exact
// producer roots of the registry below are inspected, never build/, .xrb/ or third_party/ as a whole. Each pass keeps
// the required roots (current receipts, leased readers, KEEP, unknown or unique material) plus a small numeric
// rollback/diagnostic set; everything else that is proven owned and regenerable is quarantined by identity under its
// producer's lock and removed with the contained long-path-safe remover. Every inspected generation ends the pass as
// removed, kept with a named reason or failed with a named error, and kept/failed ones stay in the cleanup ledger.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { measureOwnedTree, removeOwnedTree } from '@xr-build/panel-bootstrap/owned-storage';
import { buildInventory, embeddedStateRoot, lockPackageStore, packageStoreLock, PACKAGE_STORE_NAME, workspacePackageStoreKey, writeBuildReceipt } from './embedded-inputs.ts';
import { EMBEDDED_LOCK, EMBEDDED_RECEIPT } from './embedded-workspace.ts';
import { PROJECT_BUILD_LOCK, PROJECT_BUILD_RECEIPT } from './project-build.ts';
import { installedFingerprint, serviceStateRoot, SERVICE_LOCK, SERVICE_RECEIPT } from './service-artifacts.ts';
import { hostCachePaths, HOST_LOCK, HOST_RECEIPT } from './host-artifacts.ts';
import { nativeDependencyPaths } from './native-dependencies.ts';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { withinRoot } from './extension-catalog.ts';
import { createLockFile, readOwnedLock, RETENTION_MAINTENANCE } from './owned-lock.ts';
import { adoptOutputLeases, readOutputLeases, type ProcessProbe } from './workspace-output-leases.ts';
import { recordCleanupOutcomes, sanitizeCleanupError, type CleanupOutcome } from './cleanup-pending.ts';

/** The cleanup ledger owner kind of every retention item (its retry executor is `workspaceOutputRetry`). */
export const WORKSPACE_OUTPUT_OWNER = 'workspace-output';
/** Approved counts (design "Exact retention policy"): beyond the current receipt's generation. */
export const RETENTION = { failedDiagnostics: 1, immutableRollbacks: 1, redundantSourceRollbacks: 1 } as const;
/** A startup pass removes at most this many generations; the rest is kept as deferred and taken up by the next pass. */
export const STARTUP_MAX_REMOVALS = 32;
export const RETENTION_JOURNAL = '.xrb-retention-journal.json';

export type ProducerId = 'embedded-working' | 'project-output' | 'embedded-source' | 'host-runtime' | 'native-dependencies';
export interface RetentionProducer {
  id: ProducerId;
  /** The exact root relative to its owner folder: `<workspace>/...` or, for embedded-source, `<projects>/...`. */
  root: string;
  receipts: Array<{ file: string; version: number }>;
  lock: string;
  generations: RegExp;
  policy: string;
}
/** Producer registry: exact roots, receipt versions, generation names and retention policies. */
export const RETENTION_PRODUCERS: readonly RetentionProducer[] = [
  { id: 'embedded-working', root: 'build/embedded/e-<20 hex of core>', receipts: [{ file: EMBEDDED_RECEIPT, version: 1 }, { file: `build/services/e-<20>/${SERVICE_RECEIPT}`, version: 1 }], lock: EMBEDDED_LOCK,
    generations: /^(?:w-[a-zA-Z0-9]{6}|store-[a-f0-9]{20})$/, policy: 'current w + at most 1 latest failed diagnostic; service runtime current + 1 verified prior; one package store per referenced lock/manager' },
  { id: 'project-output', root: 'build/projects/<24 hex>', receipts: [{ file: PROJECT_BUILD_RECEIPT, version: 1 }, { file: 'effective.json', version: 2 }], lock: PROJECT_BUILD_LOCK,
    generations: /^[wr]-[a-zA-Z0-9]{6}$/, policy: 'immutable r output current + 1 verified prior; current w + at most 1 latest failed diagnostic' },
  { id: 'embedded-source', root: '.xrb/embedded-projects/<24 hex>', receipts: [{ file: 'state.json', version: 2 }], lock: '.xrb/embedded-locks/<24 hex>.lock',
    generations: /^w-[a-zA-Z0-9]{6}$/, policy: 'current source + 1 verified redundant rollback; unique, legacy and unknown generations are user data' },
  { id: 'host-runtime', root: 'build/native/h-<20 hex of core>', receipts: [{ file: HOST_RECEIPT, version: 2 }], lock: HOST_LOCK,
    generations: /^r-[a-zA-Z0-9]{6}$/, policy: 'current runtime; other runtimes have no per-generation receipt and are kept' },
  { id: 'native-dependencies', root: 'build/native-deps/d-<20 hex of core>', receipts: [{ file: 'dependencies.json', version: 1 }], lock: '(none)',
    generations: /^n-[a-zA-Z0-9]{6}$/, policy: 'current install; other installs have no per-generation receipt and are kept' },
];

export interface RetentionTarget {
  producer: ProducerId;
  root: string;
  /** The owning core (canonical); for retries it is read from the root's own receipt and checked against the root's key. */
  core: string;
  /** `<workspace>` for build roots, `<projects>` for embedded-source roots: the selected owner boundary. */
  owner: string;
}
export interface OutputScope { core: string; workspace: string; projects?: string }

const W = /^w-[a-zA-Z0-9]{6}$/, R = /^r-[a-zA-Z0-9]{6}$/, N = /^n-[a-zA-Z0-9]{6}$/, Q = /^q-[0-9a-f-]{36}$/, KEY24 = /^[a-f0-9]{24}$/, SHA = /^[a-f0-9]{64}$/;
const canonical = (file: string) => { const value = canonicalFuturePath(file); return process.platform === 'win32' ? value.toLowerCase() : value; };
const same = (a: string, b: string) => canonical(a) === canonical(b);
const absent = (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; };
const io = (file: string) => path.toNamespacedPath(file);
const exists = async (file: string) => !!await fs.lstat(io(file)).catch(absent);

/** The exact producer roots of a selected scope that exist now. Nothing above them is ever a retention root. */
export async function retentionRoots(scope: OutputScope): Promise<RetentionTarget[]> {
  const core = canonicalFuturePath(scope.core), workspace = canonicalFuturePath(scope.workspace), targets: RetentionTarget[] = [];
  const add = async (producer: ProducerId, root: string, owner: string) => { if (await exists(root)) targets.push({ producer, root, core, owner }); };
  await add('embedded-working', embeddedStateRoot(core, workspace), workspace);
  for (const name of (await fs.readdir(path.join(workspace, 'build', 'projects')).catch(absent) ?? []).sort()) if (KEY24.test(name)) await add('project-output', path.join(workspace, 'build', 'projects', name), workspace);
  await add('host-runtime', hostCachePaths(core, workspace).stateRoot, workspace);
  await add('native-dependencies', nativeDependencyPaths(core, workspace).root, workspace);
  if (scope.projects) {
    const projects = canonicalFuturePath(scope.projects), parent = path.join(projects, '.xrb', 'embedded-projects');
    for (const name of (await fs.readdir(parent).catch(absent) ?? []).sort()) if (KEY24.test(name)) await add('embedded-source', path.join(parent, name), projects);
  }
  return targets;
}

/**
 * The retention target a ledger item's root belongs to, from the root's shape and its own receipt. The root's key must
 * be the one its recorded core produces, so a moved or foreign root is refused rather than guessed.
 */
export async function retentionTargetAt(root: string): Promise<RetentionTarget> {
  const absolute = canonicalFuturePath(root), name = path.basename(absolute), parent = path.basename(path.dirname(absolute)), grand = path.basename(path.dirname(path.dirname(absolute)));
  const owner = path.dirname(path.dirname(path.dirname(absolute)));
  const receiptCore = async (file: string, pick: (value: any) => unknown) => {
    const value = pick((await readReceipt(path.join(absolute, file)))?.value);
    if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error(`Retention root has no readable owner receipt: ${absolute}`);
    return canonicalFuturePath(value);
  };
  if (grand === 'build' && parent === 'embedded' && /^e-[a-f0-9]{20}$/.test(name)) {
    const core = await receiptCore(EMBEDDED_RECEIPT, value => value?.core);
    if (!same(embeddedStateRoot(core, owner), absolute)) throw new Error(`Retention root does not belong to its recorded core: ${absolute}`);
    return { producer: 'embedded-working', root: absolute, core, owner };
  }
  if (grand === 'build' && parent === 'projects' && KEY24.test(name)) {
    const core = await receiptCore(PROJECT_BUILD_RECEIPT, value => value?.core).catch(() => '');
    return { producer: 'project-output', root: absolute, core, owner };
  }
  if (grand === '.xrb' && parent === 'embedded-projects' && KEY24.test(name)) {
    const core = await receiptCore('state.json', value => value?.scope?.core);
    return { producer: 'embedded-source', root: absolute, core, owner };
  }
  if (grand === 'build' && parent === 'native' && /^h-[a-f0-9]{20}$/.test(name)) {
    const core = await receiptCore(HOST_RECEIPT, value => value?.core);
    if (!same(hostCachePaths(core, owner).stateRoot, absolute)) throw new Error(`Retention root does not belong to its recorded core: ${absolute}`);
    return { producer: 'host-runtime', root: absolute, core, owner };
  }
  if (grand === 'build' && parent === 'native-deps' && /^d-[a-f0-9]{20}$/.test(name)) {
    const core = await receiptCore('dependencies.json', value => value?.core);
    if (!same(nativeDependencyPaths(core, owner).root, absolute)) throw new Error(`Retention root does not belong to its recorded core: ${absolute}`);
    return { producer: 'native-dependencies', root: absolute, core, owner };
  }
  throw new Error(`Not a workspace output retention root: ${absolute}`);
}

async function readReceipt(file: string): Promise<{ text: string; value: any; mtime: number } | null> {
  const stat = await fs.lstat(io(file)).catch(absent);
  if (!stat) return null;
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 65536) throw new Error(`Unsafe receipt ${path.basename(file)}`);
  const text = await fs.readFile(io(file), 'utf8');
  try { return { text, value: JSON.parse(text), mtime: stat.mtimeMs }; } catch { throw new Error(`Malformed receipt ${path.basename(file)}`); }
}

/** KEEP preservation from the root up to the selected owner boundary (and the core's own marker when inside it). */
export async function keepProtection(root: string, owner: string, core?: string): Promise<string | null> {
  const boundary = canonicalFuturePath(owner);
  let current = canonicalFuturePath(root);
  if (!withinRoot(boundary, current)) return 'root-outside-selected-workspace';
  while (true) {
    if (await exists(path.join(current, 'KEEP')) || await exists(path.join(current, '.artifacts/KEEP'))) return 'keep-marker';
    if (current === boundary || path.dirname(current) === current) break;
    current = path.dirname(current);
  }
  if (core) {
    const checkout = canonicalFuturePath(core);
    if (withinRoot(checkout, canonicalFuturePath(root)) && (await exists(path.join(checkout, 'KEEP')) || await exists(path.join(checkout, '.artifacts/KEEP')))) return 'keep-marker';
  }
  return null;
}

// --- Inspection -----------------------------------------------------------------------------------------------------

const PROTECTED_NAMES = new Set(['.git', '.xrbuild', 'keep']);
export interface GenerationWalk { identity: string; signature: string | null; bytes: number | null; links: string[]; protection: string | null; probe: string | null }
/**
 * A no-follow, no-content inventory of one generation. Links are recorded by their literal target, which must stay in
 * the generation as it was named when inspected (`original`), so the signature survives a quarantine rename even
 * though absolute junction targets then dangle. Protected names, hard links and special files are named protections.
 */
export async function walkGeneration(dir: string, original = dir): Promise<GenerationWalk> {
  const result: GenerationWalk = { identity: '', signature: null, bytes: 0, links: [], protection: null, probe: null };
  const hash = createHash('sha256');
  // Literal link text is compared both against the given spelling and the canonical one (Windows: case and \\?\).
  const plain = (value: string) => process.platform === 'win32' ? path.resolve(value.replace(/^\\\\\?\\/, '')).toLowerCase() : path.resolve(value);
  const bases = [...new Set([plain(original), canonical(original)])];
  const inside = (target: string) => bases.some(base => withinRoot(base, plain(target)));
  const visit = async (file: string, relative: string): Promise<boolean> => {
    const stat = await fs.lstat(io(file), { bigint: true });
    if (!relative) {
      if (!stat.isDirectory() || stat.isSymbolicLink()) { result.protection = 'not-a-plain-directory'; return false; }
      result.identity = `${stat.dev}:${stat.ino}`; hash.update(`root\0${result.identity}\n`);
    } else if (stat.isSymbolicLink()) {
      const target = await fs.readlink(io(file)), resolved = path.resolve(path.dirname(path.join(original, relative)), target);
      if (!inside(resolved)) { result.protection = 'link-outside-generation'; return false; }
      result.links.push(relative); hash.update(`l\0${relative}\0${target}\n`); return true;
    } else if (stat.isFile()) {
      if (stat.nlink !== 1n) { result.protection = 'hard-linked-file'; return false; }
      result.bytes! += Number(stat.size); hash.update(`f\0${relative}\0${stat.ino}\0${stat.size}\0${stat.mtimeNs}\n`); return true;
    } else if (stat.isDirectory()) hash.update(`d\0${relative}\0${stat.ino}\n`);
    else { result.protection = 'special-file'; return false; }
    for (const name of (await fs.readdir(io(file))).sort()) {
      if (PROTECTED_NAMES.has(name.toLowerCase())) { result.protection = 'keep-git-or-private-data'; return false; }
      if (!await visit(path.join(file, name), relative ? `${relative}/${name}` : name)) return false;
    }
    return true;
  };
  try { if (await visit(dir, '')) result.signature = hash.digest('hex'); }
  catch (error) { result.probe = sanitizeCleanupError(error); result.bytes = null; }
  if (result.protection) { result.signature = null; }
  return result;
}

type Kind = 'working' | 'service' | 'output' | 'store' | 'source' | 'runtime' | 'quarantine';
export interface GenerationFacts {
  name: string;
  kind: Kind;
  status: 'complete' | 'failed' | 'interrupted' | null;
  /** Commit order (receipt or marker time); newest first wins a retained slot. */
  order: number;
  bytes: number | null;
  identity: string;
  signature: string | null;
  /** Why this generation is not proven owned by this producer; null when it is. */
  unowned: string | null;
  protection: string | null;
  /** The generation could not be inspected: a failure, never an empty success. */
  probe: string | null;
  /** Complete output that still matches its own receipt. */
  verified: boolean;
  storeKey: string | null;
  locked: boolean;
  /** Embedded source generations: proven redundant, unique user material, or legacy without a baseline. */
  source: 'redundant' | 'unique' | 'legacy' | null;
}
export interface RootFacts {
  target: RetentionTarget;
  /** A whole-root refusal: producer lock, unknown/invalid receipt, unreadable lease. */
  refusal: { reason: string; error?: string; unique?: boolean } | null;
  receiptStatus: 'complete' | 'failed' | 'interrupted';
  /** Generations a current receipt names, with the reason they are kept. */
  current: Map<string, string>;
  /** Package store keys of the current lock/manager. */
  storeKeys: string[];
  /** Embedded source `previous` generations, oldest first, as state.json lists them. */
  previous: string[];
  leases: Map<string, string>;
  /** Older readers without lease support may still hold outputs: reader-sensitive pruning waits for proof. */
  fenced: boolean;
  generations: GenerationFacts[];
  /** Receipt texts rechecked under the producer lock before any removal. */
  receipts: Record<string, string | null>;
  /** Journal entries of interrupted removals in this root. */
  journal: JournalEntry[];
}
const generation = (name: string, kind: Kind): GenerationFacts => ({ name, kind, status: null, order: 0, bytes: null, identity: '', signature: null, unowned: null, protection: null, probe: null, verified: false, storeKey: null, locked: false, source: null });

export interface InspectOptions {
  probe?: ProcessProbe;
  now?: () => number;
  /** Boot time of this machine (ms); defaults to now minus uptime. A reboot after lease adoption ends every older reader. */
  bootTime?: number;
  /** The generation inventory (tests inject probe failures). */
  walk?: typeof walkGeneration;
}
type Walker = typeof walkGeneration;
async function inspectWalk(g: GenerationFacts, dir: string, walker: Walker) {
  const walk = await walker(dir);
  Object.assign(g, { identity: walk.identity, signature: walk.signature, bytes: walk.bytes, protection: g.protection ?? walk.protection, probe: g.probe ?? walk.probe });
}
const statusOf = (value: unknown) => value === 'complete' ? 'complete' : value === 'failed' ? 'failed' : value === 'working' || value === 'running' || value === 'building' || value === 'reserved' ? 'interrupted' : null;

async function workingMarker(g: GenerationFacts, dir: string, expect: { core: string; owner: string; root: string; source: string }) {
  let marker;
  try { marker = await readReceipt(path.join(dir, '.xrb-working.json')); } catch { g.unowned = 'unknown-ownership'; return null; }
  const value = marker?.value;
  if (!value || value.version !== 1 || !same(value.core ?? '', expect.core) || !same(value.workspace ?? '', expect.owner) || !same(value.cacheRoot ?? '', expect.root)
    || value.generation !== g.name || !same(value.source ?? '', expect.source) || !statusOf(value.status) || value.status === 'reserved') { g.unowned = 'unknown-ownership'; return null; }
  g.status = statusOf(value.status); g.order = marker!.mtime;
  return value;
}

async function embeddedFacts(facts: RootFacts, names: string[], journal: Set<string>, walker: Walker) {
  const { target } = facts, root = target.root, embedded = path.join(target.core, 'embedded');
  if ((await readOwnedLock(path.join(root, EMBEDDED_LOCK))).kind !== 'none') facts.refusal = { reason: 'producer-lock-held' };
  const servicesRoot = serviceStateRoot(target.core, target.owner);
  if (!facts.refusal && (await readOwnedLock(path.join(servicesRoot, SERVICE_LOCK))).kind !== 'none') facts.refusal = { reason: 'service-producer-lock-held' };
  const receipt = await readReceipt(path.join(root, EMBEDDED_RECEIPT)), r = receipt?.value;
  facts.receipts[EMBEDDED_RECEIPT] = receipt?.text ?? null;
  if (!r || r.version !== 1 || !same(r.core ?? '', target.core) || !same(r.source ?? '', embedded) || !statusOf(r.status) || r.working !== undefined && !W.test(r.working)) facts.refusal ??= { reason: 'unknown-receipt', unique: true };
  else {
    facts.receiptStatus = statusOf(r.status) as RootFacts['receiptStatus'];
    if (r.working) facts.current.set(r.working, facts.receiptStatus === 'complete' ? 'current-working' : 'latest-failed-diagnostic');
  }
  const services = await readReceipt(path.join(servicesRoot, SERVICE_RECEIPT)), s = services?.value;
  facts.receipts[`services/${SERVICE_RECEIPT}`] = services?.text ?? null;
  if (services) {
    if (s?.version !== 1 || !same(s.core ?? '', target.core) || !same(s.source ?? '', embedded) || !statusOf(s.status)) facts.refusal ??= { reason: 'unknown-service-receipt', unique: true };
    else if (s.status === 'complete' || s.status === 'failed' && s.lastGood) {
      // A failed rebuild still lists and loads the generation it names in lastGood, so retention must keep that one current.
      const match = /^build\/embedded\/(e-[a-f0-9]{20})\/(w-[a-zA-Z0-9]{6})\/workspace$/.exec(String(s.status === 'complete' ? s.runtime : s.lastGood?.runtime));
      if (!match) facts.refusal ??= { reason: 'unknown-service-receipt', unique: true };
      else if (match[1] === path.basename(root)) facts.current.set(match[2], 'current-service-runtime');
    }
  }
  const key = workspacePackageStoreKey(embedded);
  if (key) facts.storeKeys.push(key);
  for (const name of names) {
    const dir = path.join(root, name);
    if (W.test(name)) {
      const g = generation(name, 'working'); facts.generations.push(g);
      await inspectWalk(g, dir, walker);
      if (g.probe) continue;
      const marker = await workingMarker(g, dir, { core: target.core, owner: target.owner, root, source: embedded });
      g.storeKey = workspacePackageStoreKey(path.join(dir, 'workspace'));
      if (!marker) continue;
      let service;
      try { service = await readReceipt(path.join(dir, '.xrb-service-runtime.json')); } catch { g.unowned = 'unknown-service-marker'; continue; }
      if (!service) continue;
      g.kind = 'service';
      const v = service.value;
      if (v?.version !== 1 || !same(v.core ?? '', target.core) || !same(v.source ?? '', embedded)) { g.unowned = 'unknown-service-marker'; continue; }
      if (v.status === 'complete' && v.runtime === 'workspace' && SHA.test(v.output ?? '')) {
        g.status = 'complete'; g.order = service.mtime;
        g.verified = await installedFingerprint(path.join(dir, 'workspace')).then(value => value === v.output, () => false);
      } else g.status = v.status === 'reserved' ? 'interrupted' : 'failed';
    } else if (PACKAGE_STORE_NAME.test(name)) {
      const g = generation(name, 'store'); facts.generations.push(g);
      await inspectWalk(g, dir, walker);
      g.storeKey = name.slice('store-'.length); g.status = 'complete';
      g.order = (await fs.lstat(io(dir)).catch(absent))?.mtimeMs ?? 0;
      const lock = await readOwnedLock(packageStoreLock(dir)).catch(() => ({ kind: 'unknown' as const }));
      g.locked = lock.kind !== 'none';
    } else if (Q.test(name) && !journal.has(name)) facts.generations.push({ ...generation(name, 'quarantine'), unowned: 'unjournaled-quarantine' });
  }
}

async function projectOutputFacts(facts: RootFacts, names: string[], journal: Set<string>, walker: Walker) {
  const { target } = facts, root = target.root;
  if ((await readOwnedLock(path.join(root, PROJECT_BUILD_LOCK))).kind !== 'none') facts.refusal = { reason: 'producer-lock-held' };
  const build = await readReceipt(path.join(root, PROJECT_BUILD_RECEIPT)), effective = await readReceipt(path.join(root, 'effective.json'));
  facts.receipts[PROJECT_BUILD_RECEIPT] = build?.text ?? null; facts.receipts['effective.json'] = effective?.text ?? null;
  const b = build?.value, e = effective?.value;
  let buildScope: { core: string; source: string; key: string } | null = null, effectiveKey: string | null = null;
  if (build) {
    if (b?.version !== 1 || typeof b.core !== 'string' || target.core && !same(b.core, target.core) || typeof b.source !== 'string' || typeof b.key !== 'string' || !statusOf(b.status)
      || b.status === 'complete' && (!R.test(b.generation ?? '') || !W.test(b.working ?? '') || !SHA.test(b.output ?? '')) || b.working !== undefined && !W.test(b.working)) facts.refusal ??= { reason: 'unknown-receipt', unique: true };
    else {
      buildScope = { core: b.core, source: b.source, key: b.key };
      facts.receiptStatus = statusOf(b.status) as RootFacts['receiptStatus'];
      if (b.status === 'complete') { facts.current.set(b.generation, 'current-output'); facts.current.set(b.working, 'current-working'); }
      else if (b.working) facts.current.set(b.working, 'latest-failed-diagnostic');
    }
  }
  if (effective) {
    if (e?.version !== 2 || !(e.status === 'failed' && Object.keys(e).length === 2 || R.test(e.generation ?? '') && typeof e.key === 'string' && SHA.test(e.output ?? ''))) facts.refusal ??= { reason: 'unknown-receipt', unique: true };
    else if (e.generation) { effectiveKey = e.key; facts.current.set(e.generation, 'current-output'); }
  }
  if (!build && !effective && names.some(name => W.test(name) || R.test(name))) facts.refusal ??= { reason: 'unknown-receipt', unique: true };
  const core = buildScope?.core ?? target.core;
  for (const name of names) {
    const dir = path.join(root, name);
    if (W.test(name)) {
      const g = generation(name, 'working'); facts.generations.push(g);
      await inspectWalk(g, dir, walker);
      if (!g.probe) {
        if (!core) g.unowned = 'unknown-ownership';
        else await workingMarker(g, dir, { core, owner: target.owner, root, source: path.join(core, 'embedded') });
      }
    } else if (R.test(name)) {
      const g = generation(name, 'output'); facts.generations.push(g);
      await inspectWalk(g, dir, walker);
      if (g.probe) continue;
      try {
        const own = await readReceipt(path.join(dir, PROJECT_BUILD_RECEIPT)), mine = await readReceipt(path.join(dir, 'effective.json'));
        const v = own?.value, m = mine?.value;
        const fromBuild = buildScope && v?.version === 1 && v.status === 'complete' && v.generation === name && SHA.test(v.output ?? '') && same(v.core ?? '', buildScope.core) && v.source === buildScope.source && v.key === buildScope.key;
        const fromEffective = effectiveKey !== null && m?.version === 2 && m.generation === name && m.key === effectiveKey && SHA.test(m.output ?? '');
        if (!fromBuild && !fromEffective) { g.unowned = 'unknown-receipt'; continue; }
        const record = fromBuild ? v : m;
        g.status = 'complete'; g.order = (fromBuild ? own : mine)!.mtime;
        const out = await buildInventory(path.join(dir, 'out')).catch(() => null);
        g.verified = !!out && out.files.includes('index.html') && out.fingerprint === record.output;
      } catch { g.unowned = 'unknown-receipt'; }
    } else if (Q.test(name) && !journal.has(name)) facts.generations.push({ ...generation(name, 'quarantine'), unowned: 'unjournaled-quarantine' });
  }
}

/** The embedded project lock file its producer takes (`withEmbeddedProjectLock`). */
export const embeddedSourceLock = (target: RetentionTarget) => path.join(target.owner, '.xrb', 'embedded-locks', `${path.basename(target.root)}.lock`);

/**
 * Proof that a previous source generation holds nothing unique: every source file it has is byte-identical (SHA-256)
 * to the same file of the current generation or to its own recorded baseline (an unedited product file). Size, name,
 * a marker or age is never proof.
 */
async function sourceRedundancy(previous: string, current: string, state: any): Promise<'redundant' | 'unique' | 'legacy'> {
  if (state.version !== 2) return 'legacy';
  let baseline: Record<string, string>;
  try {
    const value = (await readReceipt(path.join(previous, 'source-baseline.json')))?.value;
    if (value?.version !== 1 || value.relative !== state.scope.relative || !value.files || typeof value.files !== 'object') return 'legacy';
    baseline = value.files;
  } catch { return 'legacy'; }
  const excluded: string[] = state.excluded;
  const before = (await buildInventory(path.join(previous, 'workspace'), true, excluded)).hashes, now = (await buildInventory(path.join(current, 'workspace'), true, excluded)).hashes;
  for (const [name, hash] of Object.entries(before)) if (now[name] !== hash && baseline[name] !== hash) return 'unique';
  return 'redundant';
}

async function embeddedSourceFacts(facts: RootFacts, names: string[], journal: Set<string>, walker: Walker) {
  const { target } = facts, root = target.root;
  if (await exists(embeddedSourceLock(target))) facts.refusal = { reason: 'producer-lock-held' };
  const state = await readReceipt(path.join(root, 'state.json')), s = state?.value;
  facts.receipts['state.json'] = state?.text ?? null;
  const valid = s && [1, 2].includes(s.version) && W.test(s.working ?? '') && (s.previous === undefined || Array.isArray(s.previous) && s.previous.every((name: unknown) => typeof name === 'string' && W.test(name)))
    && s.scope && typeof s.scope.core === 'string' && same(s.scope.core, target.core) && typeof s.scope.projects === 'string' && same(s.scope.projects, target.owner) && typeof s.scope.relative === 'string' && Array.isArray(s.excluded);
  if (!valid) { facts.refusal ??= { reason: 'unknown-receipt', unique: true }; }
  else { facts.current.set(s.working, 'current-source-generation'); facts.previous = [...(s.previous ?? [])]; }
  for (const name of names) {
    const dir = path.join(root, name);
    if (W.test(name)) {
      const g = generation(name, 'source'); facts.generations.push(g);
      await inspectWalk(g, dir, walker);
      if (g.probe || !valid) continue;
      await workingMarker(g, dir, { core: target.core, owner: target.owner, root, source: path.join(target.core, 'embedded') });
      if (g.unowned || name === s.working || !facts.previous.includes(name)) continue;
      g.source = await sourceRedundancy(dir, path.join(root, s.working), s).catch(error => { g.probe = sanitizeCleanupError(error); return null; });
    } else if (Q.test(name) && !journal.has(name)) facts.generations.push({ ...generation(name, 'quarantine'), unowned: 'unjournaled-quarantine' });
  }
}

async function runtimeFacts(facts: RootFacts, names: string[], journal: Set<string>, walker: Walker) {
  const { target } = facts, host = target.producer === 'host-runtime';
  if (host && (await readOwnedLock(path.join(target.root, HOST_LOCK))).kind !== 'none') facts.refusal = { reason: 'producer-lock-held' };
  const file = host ? HOST_RECEIPT : 'dependencies.json', receipt = await readReceipt(path.join(target.root, file)), r = receipt?.value;
  facts.receipts[file] = receipt?.text ?? null;
  const current = host ? r?.version === 2 && r.status === 'complete' && R.test(r.runtime ?? '') ? r.runtime : null : r?.version === 1 && N.test(r.generation ?? '') ? r.generation : null;
  if (current) facts.current.set(current, host ? 'current-host-runtime' : 'current-native-dependencies');
  else if (receipt && !(host && r?.version === 2 && ['building', 'failed'].includes(r.status))) facts.refusal ??= { reason: 'unknown-receipt', unique: true };
  for (const name of names) {
    if ((host ? R : N).test(name)) { const g = generation(name, 'runtime'); facts.generations.push(g); await inspectWalk(g, path.join(target.root, name), walker); g.status = 'complete'; }
    else if (Q.test(name) && !journal.has(name)) facts.generations.push({ ...generation(name, 'quarantine'), unowned: 'unjournaled-quarantine' });
  }
}

/** Collects every fact the pure plan needs for one root. Probe failures stay failures (per generation or per root). */
export async function inspectRetentionRoot(target: RetentionTarget, options: InspectOptions = {}): Promise<RootFacts> {
  const facts: RootFacts = { target, refusal: null, receiptStatus: 'complete', current: new Map(), storeKeys: [], previous: [], leases: new Map(), fenced: true, generations: [], receipts: {}, journal: [] };
  let names: string[];
  try { names = (await fs.readdir(io(target.root))).sort(); }
  catch (error) { facts.refusal = { reason: 'inspection-failed', error: sanitizeCleanupError(error) }; return facts; }
  try {
    facts.journal = (await readJournal(target.root)).entries;
    const journal = new Set(facts.journal.map(entry => entry.quarantine));
    const keep = await keepProtection(target.root, target.owner, target.core || undefined);
    if (keep) facts.refusal = { reason: keep, unique: true };
    const walker = options.walk ?? walkGeneration;
    if (target.producer === 'embedded-working') await embeddedFacts(facts, names, journal, walker);
    else if (target.producer === 'project-output') await projectOutputFacts(facts, names, journal, walker);
    else if (target.producer === 'embedded-source') await embeddedSourceFacts(facts, names, journal, walker);
    else await runtimeFacts(facts, names, journal, walker);
    if (target.producer === 'embedded-working' || target.producer === 'project-output') {
      await adoptOutputLeases(target.root, options.now?.());
      const leases = await readOutputLeases(target.root, { probe: options.probe, now: options.now });
      if (leases.fence) facts.refusal ??= { reason: 'reader-lease-unreadable', error: leases.fence };
      facts.leases = leases.held;
      const boot = options.bootTime ?? Date.now() - os.uptime() * 1000;
      facts.fenced = leases.adopted === null || !(boot > leases.adopted);
    } else facts.fenced = false;
  } catch (error) {
    // A probe that fails names its error for every generation it listed; never an empty success.
    facts.refusal = { reason: 'inspection-failed', error: sanitizeCleanupError(error) };
    if (!facts.generations.length) for (const name of names) if (/^(?:[wrnq]-|store-)/.test(name)) facts.generations.push(generation(name, 'working'));
  }
  return facts;
}

// --- Pure plan ------------------------------------------------------------------------------------------------------

export interface RetentionDecision {
  name: string; action: 'remove' | 'keep' | 'fail'; reason: string; error?: string; bytes: number | null; unique?: boolean; protectedCurrent?: boolean;
}
/**
 * Pure selection: required roots plus the approved numeric rollback/diagnostic set, never oldest-by-age. Pins in order:
 * probe failure, unknown ownership, protection, current receipt, reader lease; then per kind:
 * - working: current w (or, after a failure, the last successful w and the latest failed diagnostic); others go.
 * - output/service: current (or last successful verified) plus 1 verified prior; unverified complete output is kept;
 *   older complete output waits behind the old-client fence.
 * - store: the store of the current lock and of every retained generation's lock; a store an install holds is kept.
 * - source: the newest proven-redundant previous generation; older redundant ones go; unique/legacy/unreferenced stay.
 * - runtime (host/native): non-current generations have no per-generation receipt and are kept.
 */
export function workspaceRetentionPlan(facts: RootFacts): RetentionDecision[] {
  const decisions = new Map<string, RetentionDecision>();
  const decide = (g: GenerationFacts, action: RetentionDecision['action'], reason: string, extra: Partial<RetentionDecision> = {}) => decisions.set(g.name, { name: g.name, action, reason, bytes: g.bytes, ...extra });
  const gens = [...facts.generations].sort((a, b) => b.order - a.order || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (facts.refusal) {
    const { reason, error, unique } = facts.refusal;
    for (const g of gens) decide(g, error ? 'fail' : 'keep', reason, error ? { error } : { unique: !!unique });
    return gens.map(g => decisions.get(g.name)!);
  }
  const open: GenerationFacts[] = [];
  for (const g of gens) {
    if (g.probe) decide(g, 'fail', 'inspection-failed', { error: g.probe });
    else if (g.unowned) decide(g, 'keep', g.unowned, { unique: true });
    else if (g.protection) decide(g, 'keep', g.protection, { unique: true });
    else if (facts.current.has(g.name)) decide(g, 'keep', facts.current.get(g.name)!, { protectedCurrent: true });
    else if (facts.leases.has(g.name)) decide(g, 'keep', facts.leases.get(g.name)!);
    else open.push(g);
  }
  const working = open.filter(g => g.kind === 'working');
  if (facts.receiptStatus !== 'complete') {
    const last = working.find(g => g.status === 'complete');
    if (last) decide(last, 'keep', 'last-successful-working', { protectedCurrent: true });
  }
  for (const g of working) if (!decisions.has(g.name)) decide(g, 'remove', g.status === 'complete' ? 'superseded-working' : 'expired-failed-diagnostic');
  for (const kind of ['output', 'service'] as const) {
    const list = open.filter(g => g.kind === kind), complete = list.filter(g => g.status === 'complete');
    const currentKept = gens.some(g => g.kind === kind && decisions.get(g.name)?.protectedCurrent && facts.current.has(g.name));
    if (!currentKept) { const last = complete.find(g => g.verified); if (last) decide(last, 'keep', kind === 'service' ? 'last-successful-service-runtime' : 'last-successful-output', { protectedCurrent: true }); }
    let rollbacks: number = RETENTION.immutableRollbacks;
    for (const g of complete) {
      if (decisions.has(g.name)) continue;
      if (!g.verified) decide(g, 'keep', 'output-changed-since-receipt', { unique: true });
      else if (rollbacks > 0) { rollbacks--; decide(g, 'keep', 'verified-rollback', { protectedCurrent: true }); }
      else if (facts.fenced) decide(g, 'keep', 'old-client-fence');
      else decide(g, 'remove', 'superseded-output');
    }
    for (const g of list) if (!decisions.has(g.name)) decide(g, 'remove', 'failed-output');
  }
  const keys = new Set(facts.storeKeys);
  for (const g of gens) if ((g.kind === 'working' || g.kind === 'service') && g.storeKey && decisions.get(g.name)?.action !== 'remove') keys.add(g.storeKey);
  for (const g of open.filter(g => g.kind === 'store')) {
    if (keys.has(g.storeKey!)) decide(g, 'keep', 'package-store-of-referenced-lock', { protectedCurrent: true });
    else if (g.locked) decide(g, 'keep', 'in use by an install');
    else decide(g, 'remove', 'unreferenced-package-store');
  }
  let redundant: number = RETENTION.redundantSourceRollbacks;
  for (const name of [...facts.previous].reverse()) {
    const g = open.find(item => item.name === name && item.kind === 'source');
    if (!g || decisions.has(g.name)) continue;
    if (g.source === 'redundant') { if (redundant > 0) { redundant--; decide(g, 'keep', 'verified-redundant-rollback', { protectedCurrent: true }); } else decide(g, 'remove', 'redundant-source-generation'); }
    else decide(g, 'keep', g.source === 'legacy' ? 'legacy-no-baseline' : 'unique-user-source', { unique: true });
  }
  for (const g of open) if (!decisions.has(g.name)) decide(g, 'keep', g.kind === 'source' ? 'unreferenced-source-generation' : g.kind === 'runtime' ? 'no-per-generation-receipt' : 'unclassified-generation', { unique: g.kind === 'source' });
  return gens.map(g => decisions.get(g.name)!);
}

// --- Journal --------------------------------------------------------------------------------------------------------

/**
 * One interrupted-removal record per quarantined generation. `quarantined`: renamed away, not yet verified; `removing`:
 * verified to be exactly what was decided (signature), so a later pass finishes its removal instead of reconsidering it.
 */
export interface JournalEntry { generation: string; quarantine: string; identity: string; signature: string; bytes: number | null; at: string; phase: 'quarantined' | 'removing' }
async function readJournal(root: string): Promise<{ version: 1; entries: JournalEntry[] }> {
  const value = (await readReceipt(path.join(root, RETENTION_JOURNAL)))?.value;
  if (value === undefined) return { version: 1, entries: [] };
  if (value?.version !== 1 || !Array.isArray(value.entries) || value.entries.some((entry: JournalEntry) => !Q.test(entry?.quarantine ?? '') || typeof entry.generation !== 'string' || typeof entry.signature !== 'string' || !['quarantined', 'removing'].includes(entry.phase)))
    throw new Error('Retention journal is unreadable; it is kept for review');
  return value;
}
async function writeJournal(root: string, entries: JournalEntry[]): Promise<void> {
  const file = path.join(root, RETENTION_JOURNAL);
  if (!entries.length) { await fs.unlink(io(file)).catch(absent); return; }
  const temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  const handle = await fs.open(io(temporary), 'wx', 0o600);
  try { await handle.writeFile(JSON.stringify({ version: 1, entries })); await handle.sync(); } finally { await handle.close(); }
  try { await fs.rename(io(temporary), io(file)); } catch (error) { await fs.unlink(io(temporary)).catch(() => {}); throw error; }
}

// --- Execution ------------------------------------------------------------------------------------------------------

/** Filesystem steps that tests replace to inject held-file, permission, probe and long-path failures. */
export interface RetentionIo {
  rename(from: string, to: string): Promise<void>;
  remove: typeof removeOwnedTree;
  measure: typeof measureOwnedTree;
  walk: typeof walkGeneration;
  /** Runs after inspection, before the producer lock is taken (tests race a producer or reader here). */
  beforeLock(target: RetentionTarget): Promise<void>;
}
const defaultIo: RetentionIo = { rename: (from, to) => fs.rename(io(from), io(to)), remove: removeOwnedTree, measure: measureOwnedTree, walk: walkGeneration, beforeLock: async () => {} };

export interface PruneOptions extends InspectOptions {
  targets: readonly RetentionTarget[];
  /** Cleanup ledger file (an injected sibling root in tests). Without it nothing is recorded. */
  ledger?: string;
  /** Restrict removal to this generation name (a pending-cleanup retry); the plan still sees the whole root. */
  only?: string;
  maxRemovals?: number;
  io?: Partial<RetentionIo>;
  signal?: AbortSignal;
}
export interface RootReport { target: RetentionTarget; refusal: RootFacts['refusal']; decisions: RetentionDecision[]; outcomes: CleanupOutcome[] }
export interface RetentionReport {
  roots: RootReport[];
  outcomes: CleanupOutcome[];
  /** Confirmed removed bytes only. */
  removedBytes: number;
  /** Known bytes of kept and failed items; items of unknown size are counted apart, never as 0. */
  retainedBytes: number;
  unknownSizes: number;
  /** The ledger could not be committed: a named, visible failure (removals were refused when it failed first). */
  ledgerError: string | null;
}

async function takeLock(file: string, record: object): Promise<(() => Promise<void>) | null> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Created whole (never empty), so a reader always sees `maintenance: 'retention'` and proceeds under its lease.
  const text = JSON.stringify({ ...record, pid: process.pid, started: new Date().toISOString(), maintenance: RETENTION_MAINTENANCE });
  const handle = await createLockFile(file, text).catch((error: NodeJS.ErrnoException) => { if (error.code === 'EEXIST' || process.platform === 'win32' && error.code === 'EPERM') return null; throw error; });
  if (!handle) return null;
  return async () => { await handle.close(); await fs.unlink(file); };
}
/** The producer's own lock(s), taken without waiting and never replacing anyone's lock. Null when any is held. */
async function producerLocks(target: RetentionTarget): Promise<(() => Promise<void>) | null> {
  const services = target.producer === 'embedded-working' ? serviceStateRoot(target.core, target.owner) : '';
  const files = target.producer === 'embedded-working' ? [...(await exists(services) ? [path.join(services, SERVICE_LOCK)] : []), path.join(target.root, EMBEDDED_LOCK)]
    : target.producer === 'project-output' ? [path.join(target.root, PROJECT_BUILD_LOCK)]
    : target.producer === 'embedded-source' ? [embeddedSourceLock(target)] : target.producer === 'host-runtime' ? [path.join(target.root, HOST_LOCK)] : [];
  const releases: Array<() => Promise<void>> = [];
  const all = async () => { for (const release of releases.reverse()) await release(); };
  for (const file of files) {
    const release = await takeLock(file, target.producer === 'embedded-source' ? { version: 1, project: 'retention', core: target.core } : {});
    if (!release) { await all(); return null; }
    releases.push(release);
  }
  return all;
}

type Facts = Omit<RetentionDecision, 'name' | 'action'> & { result: CleanupOutcome['result']; partial?: boolean };
const outcome = (target: RetentionTarget, name: string, identity: string, d: Facts): CleanupOutcome => ({
  owner: WORKSPACE_OUTPUT_OWNER, boundary: target.root, path: path.join(target.root, name), identity: `${target.producer}:${name}:${identity || 'unknown'}`,
  result: d.result, reason: d.reason, bytes: d.bytes, ...(d.error ? { error: d.error } : {}), ...(d.partial ? { partial: true } : {}),
  ...(d.unique ? { unique: true } : {}), ...(d.protectedCurrent ? { protectedCurrent: true } : {}),
});
/** A root-level result (no generation could be listed): recorded on the root inside its parent. */
const rootOutcome = (target: RetentionTarget, refusal: NonNullable<RootFacts['refusal']>): CleanupOutcome => ({
  owner: WORKSPACE_OUTPUT_OWNER, boundary: path.dirname(target.root), path: target.root, identity: `${target.producer}:root`,
  result: refusal.error ? 'failed' : 'kept', reason: refusal.reason, bytes: null, ...(refusal.error ? { error: refusal.error } : {}), ...(refusal.unique ? { unique: true } : {}),
});

/**
 * One root: inspect and plan without the lock; record what stays; then under the producer lock recheck receipts and
 * leases, journal and rename each removal to a quarantine and recheck leases (a reader that arrived gets it back). The
 * lock is held only for those short steps: each quarantine is verified (a full walk) outside it, then committed for
 * removal or restored under a second brief lock, and verified quarantines are removed outside the lock.
 */
async function pruneRoot(target: RetentionTarget, o: PruneOptions, budget: { left: number }, commit: (outcomes: CleanupOutcome[]) => Promise<boolean>): Promise<{ report: RootReport; results: CleanupOutcome[] }> {
  const fsio: RetentionIo = { ...defaultIo, ...o.io };
  const facts = await inspectRetentionRoot(target, { ...o, walk: fsio.walk });
  const decisions = workspaceRetentionPlan(facts), byName = new Map(facts.generations.map(g => [g.name, g]));
  const report: RootReport = { target, refusal: facts.refusal, decisions, outcomes: [] };
  const settled: CleanupOutcome[] = [], removals: RetentionDecision[] = [], results: CleanupOutcome[] = [];
  const id = (name: string) => byName.get(name)?.identity ?? '';
  const finish = () => { report.outcomes = [...settled, ...results]; return { report, results }; };
  for (const d of decisions) {
    if (d.action !== 'remove') settled.push(outcome(target, d.name, id(d.name), { ...d, result: d.action === 'fail' ? 'failed' : 'kept' }));
    else if (o.only && d.name !== o.only || budget.left <= 0) settled.push(outcome(target, d.name, id(d.name), { ...d, result: 'kept', reason: 'deferred-to-next-pass' }));
    else { budget.left--; removals.push(d); }
  }
  if (facts.refusal && !facts.generations.length) settled.push(rootOutcome(target, facts.refusal));
  // Durable state first: when the ledger cannot record what is kept, nothing is deleted in this pass.
  if (!await commit(settled)) {
    for (const d of removals) results.push(outcome(target, d.name, id(d.name), { ...d, result: 'failed', reason: 'ledger-unavailable', error: 'The cleanup ledger could not be committed; no deletion started' }));
    return finish();
  }
  const recovered = facts.refusal ? [] : facts.journal.filter(entry => !o.only || entry.generation === o.only);
  if (!removals.length && !recovered.length) return finish();
  const keep = (d: RetentionDecision, reason: string, extra: Partial<Facts> = {}) => results.push(outcome(target, d.name, id(d.name), { ...d, result: 'kept', reason, ...extra }));
  let release: (() => Promise<void>) | null;
  try { await fsio.beforeLock(target); release = await producerLocks(target); }
  catch (error) { for (const d of removals) results.push(outcome(target, d.name, id(d.name), { ...d, result: 'failed', reason: 'producer-lock-failed', error: sanitizeCleanupError(error) })); return finish(); }
  if (!release) { for (const d of removals) keep(d, 'producer-lock-held'); return finish(); }
  const removing: JournalEntry[] = [], pending: JournalEntry[] = [];
  const decisionFor = (entry: JournalEntry): RetentionDecision => decisions.find(item => item.name === entry.generation) ?? { name: entry.generation, action: 'remove', reason: 'interrupted-removal', bytes: entry.bytes };
  try {
    // Fresh facts under the lock: a changed receipt means a producer committed since inspection; decide again later.
    for (const [file, text] of Object.entries(facts.receipts)) {
      const current = await readReceipt(file.startsWith('services/') ? path.join(serviceStateRoot(target.core, target.owner), file.slice('services/'.length)) : path.join(target.root, file)).then(value => value?.text ?? null, () => undefined);
      if (current !== text) { for (const d of removals) keep(d, 'receipt-changed-during-maintenance'); removals.length = 0; break; }
    }
    let journal = (await readJournal(target.root)).entries;
    const waiting: JournalEntry[] = [];
    for (const entry of journal) {
      if (o.only && entry.generation !== o.only) continue;
      if (await exists(path.join(target.root, entry.quarantine))) waiting.push(entry);
      else if (!await exists(path.join(target.root, entry.generation)) && entry.phase === 'removing') results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'removed', reason: 'verified-absent', bytes: 0 }));
    }
    // Renames that never happened (the generation is still in place) and finished removals leave the journal.
    const before = journal.length;
    journal = journal.filter(entry => waiting.includes(entry) || o.only && entry.generation !== o.only);
    if (journal.length !== before) await writeJournal(target.root, journal);
    const leases = removals.length ? await readOutputLeases(target.root, { probe: o.probe, now: o.now }) : null;
    for (const file of leases?.lapsed ?? []) await fs.unlink(file).catch(absent); // lapsed reader leases of gone processes
    const renamed: JournalEntry[] = [];
    for (const d of removals) {
      const g = byName.get(d.name)!, from = path.join(target.root, d.name);
      if (leases?.held.has(d.name)) { keep(d, leases.held.get(d.name)!); continue; }
      const stat = await fs.lstat(io(from), { bigint: true }).catch(absent);
      if (!stat) { results.push(outcome(target, d.name, g.identity, { ...d, result: 'removed', reason: 'verified-absent', bytes: 0 })); continue; }
      if (`${stat.dev}:${stat.ino}` !== g.identity || !g.signature) { keep(d, 'generation-replaced', { unique: true }); continue; }
      const entry: JournalEntry = { generation: d.name, quarantine: `q-${randomUUID()}`, identity: g.identity, signature: g.signature, bytes: g.bytes, at: new Date(o.now?.() ?? Date.now()).toISOString(), phase: 'quarantined' };
      let unlock: (() => Promise<void>) | null = null, journaled = false;
      try {
        // An install holds its package store's own lock: a store in use is kept, never waited for.
        if (g.kind === 'store') unlock = await lockPackageStore(from, { line() {} }, { wait: false }).catch(() => null);
        if (g.kind === 'store' && !unlock) { keep(d, 'in use by an install'); continue; }
        journal.push(entry); await writeJournal(target.root, journal); journaled = true;
        await fsio.rename(from, path.join(target.root, entry.quarantine));
      } catch (error) {
        if (journaled) { journal = journal.filter(item => item !== entry); await writeJournal(target.root, journal); }
        results.push(outcome(target, d.name, g.identity, { ...d, result: 'failed', reason: journaled ? 'quarantine-failed' : 'journal-write-failed', error: sanitizeCleanupError(error) }));
        continue;
      } finally { await unlock?.(); }
      // A reader that leased before the rename confirmed the generation before it moved: it gets it back.
      if ((g.kind === 'service' || g.kind === 'output') && (await readOutputLeases(target.root, { probe: o.probe, now: o.now })).held.has(d.name)) {
        await fsio.rename(path.join(target.root, entry.quarantine), from);
        journal = journal.filter(item => item !== entry); await writeJournal(target.root, journal);
        keep(d, 'reader-arrived'); continue;
      }
      renamed.push(entry);
    }
    // Embedded source: `previous` stops listing removed generations once they are out of reach.
    const sources = renamed.filter(entry => byName.get(entry.generation)?.kind === 'source');
    if (sources.length) {
      try {
        const state = await readReceipt(path.join(target.root, 'state.json'));
        if (state?.text !== facts.receipts['state.json']) throw new Error('state.json changed during maintenance');
        const gone = new Set(sources.map(entry => entry.generation));
        await writeBuildReceipt(target.root, 'state.json', { ...state!.value, previous: (state!.value.previous ?? []).filter((name: string) => !gone.has(name)) }, target.core, target.owner);
      } catch (error) {
        for (const entry of sources) {
          await fsio.rename(path.join(target.root, entry.quarantine), path.join(target.root, entry.generation));
          journal = journal.filter(item => item !== entry); renamed.splice(renamed.indexOf(entry), 1);
          results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'failed', reason: 'state-compaction-failed', error: sanitizeCleanupError(error) }));
        }
        await writeJournal(target.root, journal);
      }
    }
    // Quarantines are verified after the lock is released; ones already committed for removal go straight on.
    for (const entry of [...waiting, ...renamed]) (entry.phase === 'removing' ? removing : pending).push(entry);
    await writeJournal(target.root, journal);
  } catch (error) {
    pending.length = 0;
    const done = new Set(results.map(item => path.basename(item.path)));
    for (const d of removals) if (!done.has(d.name) && !removing.some(entry => entry.generation === d.name)) results.push(outcome(target, d.name, id(d.name), { ...d, result: 'failed', reason: 'maintenance-error', error: sanitizeCleanupError(error) }));
  } finally { await release(); }
  // Verify each quarantine is exactly what was inspected, outside the producer lock: a quarantine is no generation a
  // reader or producer resolves, so builds and previews go on during this walk however large the generation is.
  const verified: JournalEntry[] = [], changed: JournalEntry[] = [];
  for (const entry of pending) {
    const walk = await fsio.walk(path.join(target.root, entry.quarantine), path.join(target.root, entry.generation));
    if (walk.probe) { results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'failed', reason: 'inspection-failed', error: walk.probe })); continue; }
    (walk.signature === entry.signature ? verified : changed).push(entry);
  }
  if (verified.length || changed.length) {
    // A second brief lock commits the verdicts to the journal; when a producer holds it now, the next pass decides.
    const again = await producerLocks(target).catch(() => null);
    const reported = new Set<JournalEntry>();
    if (!again) for (const entry of [...verified, ...changed]) results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'kept', reason: 'producer-lock-held' }));
    else try {
      let current = (await readJournal(target.root)).entries;
      for (const entry of changed) {
        const quarantine = path.join(target.root, entry.quarantine), original = path.join(target.root, entry.generation);
        const restored = !await exists(original) && await fsio.rename(quarantine, original).then(() => true, () => false);
        if (restored) current = current.filter(item => item.quarantine !== entry.quarantine);
        reported.add(entry);
        results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'kept', reason: restored ? 'changed-during-maintenance' : 'changed-in-quarantine', unique: true }));
      }
      for (const entry of verified) {
        const item = current.find(candidate => candidate.quarantine === entry.quarantine);
        if (!item) { reported.add(entry); results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'kept', reason: 'journal-changed-during-maintenance' })); continue; }
        item.phase = 'removing'; entry.phase = 'removing';
      }
      await writeJournal(target.root, current);
      for (const entry of verified) if (entry.phase === 'removing') removing.push(entry);
    } catch (error) {
      removing.length = 0;
      for (const entry of [...verified, ...changed]) if (!reported.has(entry)) results.push(outcome(target, entry.generation, entry.identity, { ...decisionFor(entry), result: 'failed', reason: 'maintenance-error', error: sanitizeCleanupError(error) }));
    } finally { await again(); }
  }
  // Removal outside the producer lock: a quarantine is no generation any producer or reader resolves.
  const finished: JournalEntry[] = [];
  for (const entry of removing) {
    const d = decisionFor(entry), quarantine = path.join(target.root, entry.quarantine);
    try {
      o.signal?.throwIfAborted();
      // Links go by name only (their literal targets were proven inside the generation); targets are never touched.
      const walk = await fsio.walk(quarantine, path.join(target.root, entry.generation));
      if (walk.probe || walk.protection) throw Object.assign(new Error(walk.probe ?? walk.protection!), { code: walk.probe ? 'PROBE' : 'PROTECTED' });
      for (const link of walk.links.reverse()) {
        const file = io(path.join(quarantine, ...link.split('/')));
        if (!(await fs.lstat(file)).isSymbolicLink()) throw new Error('A quarantined link changed before removal');
        await fs.unlink(file).catch(async (error: NodeJS.ErrnoException) => { if (!['EPERM', 'EISDIR'].includes(error.code ?? '')) throw error; await fs.rmdir(file); });
      }
      const inventory = await fsio.measure(target.root, entry.quarantine);
      if (!inventory.fingerprint) {
        const first = inventory.errors[0];
        throw Object.assign(new Error(first?.error ?? 'Quarantined generation could not be measured'), { code: first?.code ?? 'PROBE' });
      }
      const removal = await fsio.remove(target.root, entry.quarantine, { expectedFingerprint: inventory.fingerprint, signal: o.signal });
      if (removal.result === 'removed') { finished.push(entry); results.push(outcome(target, entry.generation, entry.identity, { ...d, result: 'removed', reason: 'retention-pruned', bytes: removal.removedBytes })); }
      else {
        const first = removal.errors[0];
        results.push(outcome(target, entry.generation, entry.identity, { ...d, result: 'failed', reason: removal.reason, error: first ? `${first.code}: ${first.error}` : removal.reason, bytes: removal.inventory.bytes ?? entry.bytes, partial: removal.removedBytes > 0 }));
      }
    } catch (error) {
      results.push(outcome(target, entry.generation, entry.identity, { ...d, result: 'failed', reason: 'owned-removal-failed', error: sanitizeCleanupError(error), bytes: entry.bytes }));
    }
  }
  if (finished.length) {
    // The journal is trimmed under the lock; when it is busy now, the next pass finds these quarantines gone.
    const again = await producerLocks(target).catch(() => null);
    if (again) try { await writeJournal(target.root, (await readJournal(target.root)).entries.filter(entry => !finished.some(done => done.quarantine === entry.quarantine))); } finally { await again(); }
  }
  return finish();
}

/**
 * Runs one bounded retention pass over the given roots. Never throws for a root: each failure is a named outcome. When
 * `ledger` is given, kept/failed outcomes are committed before any deletion (a ledger failure refuses deletion) and
 * removal results right after it.
 */
export async function pruneWorkspaceOutputs(o: PruneOptions): Promise<RetentionReport> {
  const budget = { left: o.maxRemovals ?? Number.POSITIVE_INFINITY }, report: RetentionReport = { roots: [], outcomes: [], removedBytes: 0, retainedBytes: 0, unknownSizes: 0, ledgerError: null };
  const commit = async (outcomes: CleanupOutcome[]) => {
    if (!o.ledger || !outcomes.length) return true;
    try { await recordCleanupOutcomes(o.ledger, outcomes, { now: o.now }); return true; }
    catch (error) { report.ledgerError = sanitizeCleanupError(error); return false; }
  };
  for (const target of o.targets) {
    let root: RootReport;
    try {
      const pass = await pruneRoot(target, o, budget, commit);
      root = pass.report;
      await commit(pass.results);
    } catch (error) {
      const refusal = { reason: 'maintenance-error', error: sanitizeCleanupError(error) };
      root = { target, refusal, decisions: [], outcomes: [rootOutcome(target, refusal)] };
      await commit(root.outcomes);
    }
    report.roots.push(root);
    report.outcomes.push(...root.outcomes);
  }
  for (const item of report.outcomes) {
    if (item.result === 'removed') report.removedBytes += item.bytes ?? 0;
    else if (item.bytes === null) report.unknownSizes++;
    else report.retainedBytes += item.bytes;
  }
  return report;
}

/**
 * Retry executor for `workspace-output` ledger items: a fresh pass over the item's root, removing at most that
 * generation. With `ledger`, the root's other generations are recorded too (the item's own row is the caller's).
 */
export function workspaceOutputRetry(options: Omit<PruneOptions, 'targets' | 'only'> = {}) {
  return async (record: { boundary: string; path: string; bytes: number | null; identity: string }) => {
    const rootItem = /:root$/.test(record.identity);
    const target = await retentionTargetAt(rootItem ? record.path : record.boundary);
    const name = rootItem ? undefined : path.basename(record.path);
    const own = (item: CleanupOutcome) => path.resolve(item.path) === path.resolve(record.path);
    const report = await pruneWorkspaceOutputs({ ...options, ledger: undefined, targets: [target], only: name });
    if (options.ledger) await recordCleanupOutcomes(options.ledger, report.outcomes.filter(item => !own(item)), { now: options.now });
    const found = report.outcomes.find(own);
    if (!found) {
      if (rootItem || !await exists(record.path)) return { result: 'removed' as const, reason: 'verified-absent', bytes: 0 };
      return { result: 'kept' as const, reason: 'not-a-retention-candidate', bytes: record.bytes };
    }
    const { result, reason, error, bytes, partial, unique, protectedCurrent, identity } = found;
    return { result, reason, bytes, identity, ...(error ? { error } : {}), ...(partial ? { partial } : {}), ...(unique ? { unique } : {}), ...(protectedCurrent ? { protectedCurrent } : {}) };
  };
}
/** A short summary line for logs. */
export function retentionSummary(report: RetentionReport): string {
  const count = (result: string) => report.outcomes.filter(item => item.result === result).length;
  const mib = (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
  return `Output retention: ${count('removed')} removed (${mib(report.removedBytes)}), ${count('kept')} kept, ${count('failed')} failed (${mib(report.retainedBytes)} retained${report.unknownSizes ? `, ${report.unknownSizes} of unknown size` : ''})${report.ledgerError ? `; cleanup ledger unavailable: ${report.ledgerError}` : ''}.`;
}
