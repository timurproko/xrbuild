// Resolve-only, data-only prerequisite graphs. No plugin code, installation or machine discovery.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { digest, plainPath, portableFile, withPathPass, type ContentPlan } from './package-content.ts';
import { resolveDeclaredRuntime } from './delivery-runtime.ts';
import { readPluginPayload } from './plugin-payload.ts';
import { prefixVendorReviewFile, vendorReviewIdentity } from './vendor-path-reviews.ts';
import type { ProgressSink } from './progress-report.ts';


export const DELIVERY_MANIFEST = 'xrb-delivery.json';
export type DeliveryContext = 'embedded' | 'online' | 'desktop-export';
export interface DeliveryUse {
  hand: boolean; mesh: boolean; context: DeliveryContext;
  settings: Record<string, Record<string, unknown>>;
  correctionWarning?: string | null;
}
export interface DeliveryNode {
  id: string; label: string; kind: 'payload' | 'notice' | 'runtime' | 'external';
  requires: string[]; notices: string[];
  when?: { hand?: boolean; mesh?: boolean; contexts?: DeliveryContext[]; settings?: Record<string, string | number | boolean> };
  payload?: string; to: string; redistributable?: boolean;
  runtime?: { id: string; generation: string; program: string };
  check?: string; guidance?: string;
}
export interface DeliveryDeclaration { version: 1; nodes: DeliveryNode[] }
export interface DeliveryOwner { key: string; sourceRoot: string; dependencyRoot: string; bin: string; settings: Record<string, unknown>; userRoot?: string; consumer?: string }

/** A catalog owner can supply several selected roles. Keep their setting snapshots separate. */
function normalizeOwners(owners: DeliveryOwner[]) {
  const groups = new Map<string, { owner: DeliveryOwner; settings: Map<string, Record<string, unknown>> }>();
  const equalSettings = (a: Record<string, unknown>, b: Record<string, unknown>) => {
    const ordered = (value: unknown): unknown => Array.isArray(value) ? value.map(ordered) : deliveryObject(value)
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
    return deliveryHash(ordered(a)) === deliveryHash(ordered(b));
  };
  for (const owner of owners) {
    const prior = groups.get(owner.key), consumer = owner.consumer ?? '';
    if (!prior) { groups.set(owner.key, { owner, settings: new Map([[consumer, owner.settings]]) }); continue; }
    // Never hide inconsistent catalog records behind deduplication (even with no graph).
    if ((['sourceRoot', 'dependencyRoot', 'bin', 'userRoot'] as const).some(key => {
      const a = prior.owner[key], b = owner[key];
      return a === undefined || b === undefined ? a !== b : path.resolve(a) !== path.resolve(b);
    }) || prior.settings.has(consumer) && !equalSettings(prior.settings.get(consumer)!, owner.settings)) throw new Error(`Conflicting delivery owner ${owner.key}`);
    prior.settings.set(consumer, owner.settings);
  }
  return [...groups.values()];
}
export interface DeliveryDecision {
  id: string; label: string; status: 'included' | 'excluded' | 'external' | 'blocked'; reason: string; requires?: string[];
  files: number; bytes: number | null; generation?: string; digest?: string; check?: string; guidance?: string;
}
export class PrerequisiteError extends Error {
  readonly decisions: DeliveryDecision[];
  constructor(message: string, decisions: DeliveryDecision[]) { super(message); this.name = 'PrerequisiteError'; this.decisions = decisions; }
}
export const deliveryHash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const deliveryObject = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
const localId = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const ownerId = /^(workspace|bundled):[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
export const deliveryLabel = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9 .(),+_-]{0,199}$/.test(v);
function keys(v: Record<string, unknown>, allowed: string[]) { if (Object.keys(v).some(k => !allowed.includes(k))) throw new Error('unknown declaration field'); }
function ref(v: unknown): v is string { return typeof v === 'string' && (localId.test(v) || /^(workspace|bundled):[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(v)); }
function refs(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 64 || !value.every(ref) || new Set(value).size !== value.length) throw new Error('invalid prerequisite references');
  return [...value];
}
export function deliveryDeclaration(value: unknown): DeliveryDeclaration {
  if (!deliveryObject(value)) throw new Error('invalid delivery declaration');
  keys(value, ['version', 'nodes']);
  if (value.version !== 1 || !Array.isArray(value.nodes) || !value.nodes.length || value.nodes.length > 128) throw new Error('unsupported or oversized delivery declaration');
  const nodes = value.nodes.map((raw: unknown): DeliveryNode => {
    if (!deliveryObject(raw)) throw new Error('invalid prerequisite');
    keys(raw, ['id', 'label', 'kind', 'requires', 'notices', 'when', 'payload', 'to', 'redistributable', 'runtime', 'check', 'guidance']);
    if (typeof raw.id !== 'string' || !localId.test(raw.id) || !deliveryLabel(raw.label) || !['payload', 'notice', 'runtime', 'external'].includes(raw.kind)) throw new Error('invalid prerequisite identity or kind');
    if (raw.redistributable !== undefined && typeof raw.redistributable !== 'boolean') throw new Error('invalid redistribution approval');
    if (raw.to !== undefined && raw.to !== '.') portableFile(raw.to);
    if (raw.when !== undefined) {
      if (!deliveryObject(raw.when)) throw new Error('invalid prerequisite condition');
      keys(raw.when, ['hand', 'mesh', 'contexts', 'settings']);
      for (const key of ['hand', 'mesh']) if (raw.when[key] !== undefined && typeof raw.when[key] !== 'boolean') throw new Error('invalid use condition');
      if (raw.when.contexts !== undefined && (!Array.isArray(raw.when.contexts) || !raw.when.contexts.length || raw.when.contexts.length > 3 || raw.when.contexts.some((v: unknown) => !['embedded', 'online', 'desktop-export'].includes(v as string)))) throw new Error('invalid delivery contexts');
      if (raw.when.settings !== undefined && (!deliveryObject(raw.when.settings) || Object.keys(raw.when.settings).length > 8 || Object.entries(raw.when.settings).some(([k, v]) => !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(k) || !['string', 'number', 'boolean'].includes(typeof v) || typeof v === 'number' && !Number.isFinite(v) || typeof v === 'string' && !deliveryLabel(v)))) throw new Error('invalid setting predicate');
    }
    if (raw.kind === 'external') {
      if (!deliveryLabel(raw.check) || !deliveryLabel(raw.guidance) || raw.payload !== undefined || raw.runtime !== undefined || raw.to !== undefined || raw.redistributable !== undefined) throw new Error('invalid external prerequisite');
    } else {
      if (typeof raw.payload !== 'string') throw new Error('missing payload manifest reference');
      portableFile(raw.payload);
      if (!raw.payload.endsWith('.json') || raw.check !== undefined || raw.guidance !== undefined) throw new Error('invalid payload reference');
      if (raw.kind === 'runtime') {
        if (!deliveryObject(raw.runtime)) throw new Error('missing prepared generation');
        keys(raw.runtime, ['id', 'generation', 'program']);
        if (!localId.test(raw.runtime.id) || !localId.test(raw.runtime.generation)) throw new Error('invalid prepared generation');
        portableFile(raw.runtime.program);
      } else if (raw.runtime !== undefined) throw new Error('unexpected prepared generation');
    }
    return { ...structuredClone(raw), requires: refs(raw.requires), notices: refs(raw.notices), to: raw.to ?? '.' } as DeliveryNode;
  });
  if (new Set(nodes.map(n => n.id)).size !== nodes.length) throw new Error('duplicate prerequisite identity');
  return { version: 1, nodes };
}
export async function readDeliveryDeclaration(owner: DeliveryOwner) {
  if (!ownerId.test(owner.key)) throw new Error('Invalid delivery owner');
  const file = path.join(owner.sourceRoot, DELIVERY_MANIFEST);
  const exists = await fs.lstat(file).catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; });
  if (!exists) return null;
  const { value, hash } = await readDeliveryJson(file);
  return { declaration: deliveryDeclaration(value), hash, file };
}
export async function readDeliveryJson(file: string) {
  await plainPath(file);
  if ((await fs.stat(file)).size > 65536) throw new Error('oversized delivery or payload manifest');
  const hash = await digest(file);
  let value: unknown;
  try { value = JSON.parse(await fs.readFile(file, 'utf8')); } catch (e) { if ((e as NodeJS.ErrnoException).code) throw e; throw new Error('invalid JSON in declared manifest'); }
  if (await digest(file) !== hash) throw new Error('declaration changed during resolution');
  return { value, hash };
}

export function exclusion(node: DeliveryNode, settings: Record<string, unknown>[], use: DeliveryUse): string | null {
  const w = node.when;
  if (w?.hand !== undefined && w.hand !== use.hand) return use.hand ? 'Hand input selected' : 'No Hand input';
  if (w?.mesh !== undefined && w.mesh !== use.mesh) return use.mesh ? 'Mesh selected' : 'Mesh None or off';
  if (w?.contexts && !w.contexts.includes(use.context)) return 'Delivery context not selected';
  if (w?.settings && !settings.some(snapshot => Object.entries(w.settings!).every(([k, v]) => snapshot[k] === v))) return 'Setting or execution mode not requested';
  return null;
}
export interface ResolvedDeliveryNode { content: ContentPlan; generation?: string; identity?: string; verify?(): Promise<void> }
/** `progress` hears of each payload file the first resolution hashes; later re-checks pass none. */
export type RuntimeNodeResolver = (owner: DeliveryOwner, node: DeliveryNode, dependencies: ReadonlyMap<string, ResolvedDeliveryNode>, progress?: ProgressSink) => Promise<ResolvedDeliveryNode>;

async function resolvePrerequisitesPass(owners: DeliveryOwner[], use: DeliveryUse, runtime?: RuntimeNodeResolver, signal?: AbortSignal, progress?: ProgressSink) {
  const all = new Map<string, { owner: DeliveryOwner; node: DeliveryNode; settings: Record<string, unknown>[] }>(), manifests: { file: string; hash: string | null }[] = [];
  for (const { owner, settings } of normalizeOwners(owners)) {
    signal?.throwIfAborted();
    const parsed = await readDeliveryDeclaration(owner);
    if (!parsed) { manifests.push({ file: path.join(owner.sourceRoot, DELIVERY_MANIFEST), hash: null }); continue; }
    manifests.push(parsed);
    for (const node of parsed.declaration.nodes) all.set(`${owner.key}/${node.id}`, { owner, node, settings: [...settings.values()] });
  }
  if (all.size > 512) throw new Error('Too many delivery prerequisites');
  const qualified = (owner: DeliveryOwner, id: string) => id.includes('/') ? id : `${owner.key}/${id}`;
  const ordered: string[] = [], visiting = new Set<string>(), visited = new Set<string>();
  // Validate all graph structure (including unused nodes), but never walk unused payload storage.
  const visit = (id: string, depth = 0) => {
    if (depth > 64 || visiting.has(id)) throw new Error(`Prerequisite ${id}: cyclic or excessive dependency depth`);
    if (visited.has(id)) return;
    const item = all.get(id); if (!item) throw new Error(`Prerequisite ${id}: unknown owner or dependency`);
    visiting.add(id);
    for (const dep of [...item.node.requires, ...item.node.notices]) {
      const target = qualified(item.owner, dep);
      if (item.node.notices.includes(dep) && all.get(target)?.node.kind !== 'notice') throw new Error(`Prerequisite ${id}: missing notice ${target}`);
      visit(target, depth + 1);
    }
    visiting.delete(id); visited.add(id); ordered.push(id);
  };
  for (const id of all.keys()) visit(id);
  const resolved = new Map<string, ResolvedDeliveryNode>(), decisions: DeliveryDecision[] = [], plans = new Map<string, ContentPlan>();
  const checks: (() => Promise<void>)[] = [], destinations = new Map<string, { id: string; hash: string; owner: string; kind: string; review?: string }>();
  for (const id of ordered) {
    signal?.throwIfAborted();
    const { owner, node, settings } = all.get(id)!;
    const reason = exclusion(node, settings, use);
    if (reason) { decisions.push({ id, label: node.label, status: 'excluded', reason, files: 0, bytes: null }); continue; }
    try {
      for (const dep of [...node.requires, ...node.notices]) if (!resolved.has(qualified(owner, dep))) throw new Error(`required prerequisite ${qualified(owner, dep)} is excluded by its conditions`);
      if (node.kind === 'external') {
        resolved.set(id, { content: { root: owner.bin, files: [] } });
        decisions.push({ id, label: node.label, status: 'external', reason: 'Destination requirement - not certified on build machine', files: 0, bytes: 0, check: node.check, guidance: node.guidance });
        continue;
      }
      if (node.redistributable !== true) throw new Error('redistribution approval missing; review the payload and notices');
      if (node.kind !== 'notice' && !node.notices.length) throw new Error('required notice reference missing');
      const file = path.join(owner.sourceRoot, node.payload!);
      const payload = await readDeliveryJson(file); manifests.push({ file, hash: payload.hash });
      if (!deliveryObject(payload.value) || payload.value.version !== 2 || !Array.isArray(payload.value.files) || payload.value.files.some((f: any) => f?.redistributable !== true)) throw new Error('payload needs version 2 and explicit redistribution approval for every entry');
      const read = async (counted?: ProgressSink): Promise<ResolvedDeliveryNode> => node.kind === 'runtime'
        ? runtime ? runtime(owner, node, resolved, counted) : resolveDeclaredRuntime(owner, node, resolved, signal, counted)
        : { content: await readPluginPayload(owner.bin, payload.value, owner, undefined, { assetsOnly: true, signal, progress: counted }) };
      const result = await read(progress);
      if (!result.content.files.length) throw new Error('empty required payload');
      let bytes = 0;
      for (const item of result.content.files) {
        signal?.throwIfAborted();
        const source = item.source ?? path.join(result.content.root, item.relative);
        bytes += (await fs.stat(await plainPath(source))).size;
        const relative = node.to === '.' ? item.relative : `${node.to}/${item.relative}`;
        const key = `${owner.key}/${relative}`.toLowerCase(), prior = destinations.get(key);
        const review = vendorReviewIdentity(item);
        if (prior && (prior.hash !== item.hash || prior.owner !== owner.key || prior.kind !== node.kind || prior.review !== review)) throw new Error(`destination collision between ${prior.id} and ${id}`);
        if (!prior) {
          destinations.set(key, { id, hash: item.hash, owner: owner.key, kind: node.kind, review });
          const plan = plans.get(owner.key) ?? { root: owner.bin, files: [] };
          plan.files.push(prefixVendorReviewFile({ ...item, source }, relative)); plans.set(owner.key, plan);
        }
      }
      resolved.set(id, result);
      checks.push(async () => {
        const again = await read();
        if (deliveryHash(again.content.files) !== deliveryHash(result.content.files)) throw new Error(`Prerequisite ${id}: payload membership or bytes changed during staging`);
        await result.verify?.();
      });
      decisions.push({ id, label: node.label, status: 'included', reason: 'Selected by app use and declared dependencies', requires: [...node.requires, ...node.notices].map(dep => qualified(owner, dep)), files: result.content.files.length, bytes,
        ...(result.generation ? { generation: result.generation } : {}), digest: deliveryHash(result.content.files.map(f => [f.relative, f.hash])) });
    } catch (e) {
      // Do not leak absolute receipt/source paths from filesystem errors into portable diagnostics.
      signal?.throwIfAborted();
      const message = (e as Error).message;
      const detail = (e as NodeJS.ErrnoException).code || /[a-z]:[\\/]|\\\\|\/(?:Users|home|tmp)\//i.test(message) ? 'declared file or prepared generation missing or unreadable' : message;
      throw new PrerequisiteError(`Prerequisite ${id} (${node.label}) blocked: ${detail}. Prepare or rebuild this prerequisite and its notices before Build.`,
        [...decisions, { id, label: node.label, status: 'blocked', reason: detail, files: 0, bytes: null }]);
    }
  }
  return { plans, decisions, resolved, declaredOwners: new Set([...all.values()].map(v => v.owner.key)), async verify() {
    signal?.throwIfAborted();
    for (const manifest of manifests) {
      signal?.throwIfAborted();
      const current = manifest.hash === null
        ? await fs.lstat(manifest.file).then(() => 'present', (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw new Error('Delivery declaration became unreadable during staging'); })
        : await digest(manifest.file, signal).catch(() => { signal?.throwIfAborted(); return null; });
      if (current !== manifest.hash) throw new Error('Delivery declaration or payload changed during staging');
    }
    for (const check of checks) { signal?.throwIfAborted(); await check(); }
  } };
}
export function resolvePrerequisites(...args: Parameters<typeof resolvePrerequisitesPass>) { return withPathPass(() => resolvePrerequisitesPass(...args)); }
