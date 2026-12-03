// Data-only supplier review inputs. Pins establish identity; trusted repository review establishes origin.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { digest, plainPath, portableFile, runtimePortableFile, type ContentPlan, type ContentFile, type PluginPayloadContext } from './package-content.ts';

export interface UpstreamPathFinding { offset: number; encoding: 'latin1' | 'utf16le'; value: string }
export interface PathFindingSummary { count: number; sha256: string }
export interface VendorPathException { dependency: string; /** Required for prepared copies; relative to the independently pinned dependency. */ dependencyPath?: string; path: string; sha256: string; findings: PathFindingSummary; reason: string }
export interface VendorPathExceptions { version: 1; files: VendorPathException[] }
const SHA = /^[a-f0-9]{64}$/;
const object = (v: any) => v && typeof v === 'object' && !Array.isArray(v);
const keys = (v: any, names: string[]) => object(v) && Object.keys(v).length === names.length && Object.keys(v).every(k => names.includes(k));
const canonical = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function summarizePathFindings(findings: readonly UpstreamPathFinding[]): PathFindingSummary {
  const ordered = [...new Map(findings.map(f => [JSON.stringify([f.offset, f.encoding, f.value]), f])).values()]
    .sort((a, b) => a.offset - b.offset || (a.encoding < b.encoding ? -1 : a.encoding > b.encoding ? 1 : 0) || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0));
  if (ordered.length > 65536) throw new Error('Too many upstream path findings');
  return { count: ordered.length, sha256: canonical(ordered.map(f => [f.offset, f.encoding, f.value])) };
}
export function parseVendorPathExceptions(value: unknown): VendorPathExceptions | undefined {
  if (value === undefined) return;
  if (!keys(value, ['version', 'files'])) throw new Error('Invalid vendor path exception declaration');
  const v = value as any;
  if (v.version !== 1 || !Array.isArray(v.files) || !v.files.length || v.files.length > 256 || Buffer.byteLength(JSON.stringify(v)) > 65536) throw new Error('Invalid or oversized vendor path exceptions');
  const seen = new Set<string>();
  for (const f of v.files) {
    if (!keys(f, ['dependency', 'path', 'sha256', 'findings', 'reason', ...(Object.hasOwn(f ?? {}, 'dependencyPath') ? ['dependencyPath'] : [])]) || typeof f.dependency !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(f.dependency) || typeof f.sha256 !== 'string' || !SHA.test(f.sha256) ||
      !keys(f.findings, ['count', 'sha256']) || !Number.isSafeInteger(f.findings.count) || f.findings.count < 1 || f.findings.count > 65536 || typeof f.findings.sha256 !== 'string' || !SHA.test(f.findings.sha256) ||
      typeof f.reason !== 'string' || !f.reason.trim() || f.reason.length > 300 || /[\x00-\x1f\x7f]|(?:[a-z]:[\\/]|\\\\|\/(?:home|Users|tmp)\/)|(?:password|private.?key|credential)\s*[:=]/i.test(f.reason)) throw new Error('Invalid vendor path exception record');
    // Operational-name privileges are separate. Neither privilege may admit sensitive names.
    runtimePortableFile(f.path);
    if (f.dependencyPath !== undefined) runtimePortableFile(f.dependencyPath);
    if (seen.has(f.path.toLowerCase())) throw new Error('Duplicate vendor path exception');
    seen.add(f.path.toLowerCase());
  }
  return structuredClone(v);
}

interface Proof { file: ContentFile; review: VendorPathException; roots: string[]; dependencies: { file: string; hash: string }[] }
const PROOF = Symbol('supplier-path-review');
const proofs = new WeakMap<object, Proof>();
type ReviewedFile = ContentFile & { [PROOF]?: object };
const under = (root: string, file: string) => { const r = path.relative(root, file); return !!r && r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r); };

/** Called by the payload resolver only. No public manifest flag, receipt or caller digest is a pin. */
export async function resolveVendorPathReviews(plan: ContentPlan, declaration: VendorPathExceptions | undefined, context: PluginPayloadContext | undefined, dependencyEntries: ReadonlyMap<string, string>, signal?: AbortSignal, preparedEntries: ReadonlySet<string> = new Set(), preparedRoot?: string) {
  if (!declaration) return;
  if (!context) throw new Error('Vendor path exceptions require a resolved dependency owner');
  const metadata = [path.join(context.sourceRoot, 'deps.json'), path.join(context.sourceRoot, 'deps.lock.json')];
  const dependencies = await Promise.all(metadata.map(async file => ({ file, hash: await digest(file, signal) })));
  const depValue = JSON.parse(await fs.readFile(metadata[0], 'utf8'));
  const sources = Array.isArray(depValue) ? depValue : depValue.sources;
  const pins = JSON.parse(await fs.readFile(metadata[1], 'utf8'));
  for (const review of declaration.files) {
    signal?.throwIfAborted();
    const item = plan.files.find(f => f.relative === review.path);
    const prepared = preparedEntries.has(review.path) && !!review.dependencyPath && !!preparedRoot;
    if (!item || dependencyEntries.get(review.path) !== review.dependency && !prepared) throw new Error('Unused vendor path exception or non-dependency payload');
    const matches = sources?.filter((s: any) => s.id === review.dependency);
    if (matches?.length !== 1 || !['dir', 'archive'].includes(matches[0].kind)) throw new Error('Vendor path exception has no unique pinned dependency');
    const dep = matches[0]; portableFile(dep.dest);
    const root = path.resolve(context.dependencyRoot, dep.dest), source = path.resolve(item.source ?? path.join(plan.root, item.relative));
    if (!under(path.resolve(context.dependencyRoot), root) || (prepared ? !under(path.resolve(preparedRoot!), source) : !under(root, source))) throw new Error('Vendor path exception source is outside its dependency');
    const relative = prepared ? review.dependencyPath! : path.relative(root, source).split(path.sep).join('/');
    runtimePortableFile(relative);
    if (!prepared && review.dependencyPath !== undefined && review.dependencyPath !== relative) throw new Error('Vendor path exception pin mapping differs from dependency source');
    const pinnedSource = path.join(root, relative);
    if (!Object.hasOwn(pins, `${dep.dest}/${relative}`) || pins[`${dep.dest}/${relative}`] !== review.sha256 || item.hash !== review.sha256 || await digest(source, signal) !== review.sha256 || await digest(pinnedSource, signal) !== review.sha256) throw new Error('Vendor path exception requires matching independent per-file pin and bytes');
    const token = Object.freeze({});
    proofs.set(token, { file: { ...item }, review: structuredClone(review), roots: [context.sourceRoot, context.dependencyRoot, plan.root, ...(preparedRoot ? [preparedRoot] : [])], dependencies: [...dependencies, { file: pinnedSource, hash: review.sha256 }] });
    (item as ReviewedFile)[PROOF] = token; // Symbol survives ordinary plan spreads, never JSON/portable output.
  }
  for (const input of dependencies) if (await digest(input.file, signal) !== input.hash) throw new Error('Dependency metadata changed during review resolution');
}

/** Used only for collision consistency; never grants review privilege. */
export function vendorReviewIdentity(item: ContentFile): string | undefined {
  const token = (item as ReviewedFile)[PROOF];
  if (!token) return;
  const proof = proofs.get(token);
  if (!proof || item.hash !== proof.file.hash || item.source !== proof.file.source || item.relative !== proof.file.relative) throw new Error('Invalid supplier review provenance');
  return canonical(proof.review);
}

/** Resolver-owned graph prefix mapping; never infer privilege from a destination suffix. */
export function prefixVendorReviewFile(item: ContentFile, relative: string): ContentFile {
  const mapped = { ...item, relative };
  const token = (item as ReviewedFile)[PROOF];
  if (!token) return mapped;
  const proof = proofs.get(token);
  if (!proof || item.hash !== proof.file.hash || item.source !== proof.file.source || item.relative !== proof.file.relative || relative !== item.relative && !relative.endsWith(`/${item.relative}`)) throw new Error('Invalid supplier review graph mapping');
  runtimePortableFile(relative);
  const next = Object.freeze({});
  proofs.set(next, { ...proof, file: { ...mapped } });
  (mapped as ReviewedFile)[PROOF] = next;
  return mapped;
}

export interface VendorReviewBinding { content: ContentPlan; /** Exact original plan-relative path -> staged path. Every reviewed file must map once. */ destinations: Readonly<Record<string, string>> }
interface Context { root: string; declared: Readonly<Record<string, string>>; inventory: string; files: Map<string, Proof>; protectedRoots: string[] }
const contexts = new WeakMap<object, Context>();
async function recheck(proof: Proof, signal?: AbortSignal) {
  if (await digest(proof.file.source!, signal) !== proof.review.sha256) throw new Error('Reviewed dependency bytes changed');
  for (const input of proof.dependencies) if (await digest(input.file, signal) !== input.hash) throw new Error('Reviewed dependency pins/declaration changed');
}
/** Trusted consumer boundary: build a fresh context for the actual staged root AND inventory object. */
export async function createVendorReviewContext(root: string, declared: Readonly<Record<string, string>>, bindings: readonly VendorReviewBinding[], protectedRoots: readonly string[], signal?: AbortSignal): Promise<object> {
  await plainPath(root);
  const files = new Map<string, Proof>(), roots = [os.homedir(), process.cwd(), ...protectedRoots];
  for (const binding of bindings) {
    for (const item of binding.content.files) {
      const token = (item as ReviewedFile)[PROOF];
      if (!token) continue;
      const proof = proofs.get(token);
      if (!proof || item.hash !== proof.file.hash || item.source !== proof.file.source || item.relative !== proof.file.relative) throw new Error('Vendor review provenance or original mapping changed');
      const target = binding.destinations[item.relative];
      runtimePortableFile(target);
      if (!/^(?:plugins\/[^/]+\/|runtime\/|native\/)/.test(target) || /(?:^|\/)app\//.test(target) || files.has(target.toLowerCase())) throw new Error('Unsafe or duplicate vendor review destination');
      if (!Object.hasOwn(declared, target) || declared[target] !== proof.review.sha256) throw new Error('Vendor review destination is not in the exact staged inventory');
      await recheck(proof, signal);
      files.set(target.toLowerCase(), proof); roots.push(...proof.roots);
    }
  }
  const normalized: string[] = [];
  for (const root of roots) {
    if (!path.isAbsolute(root)) throw new Error('Protected author roots must be absolute');
    normalized.push(path.resolve(root));
    const real = await fs.realpath(root).catch(() => undefined); if (real) normalized.push(real);
  }
  const token = Object.freeze({});
  contexts.set(token, { root: path.resolve(root), declared, inventory: canonical(declared), files, protectedRoots: [...new Set(normalized)] });
  return token;
}
export async function checkedVendorReviewContext(root: string, declared: Readonly<Record<string, string>>, token?: object, signal?: AbortSignal): Promise<{ files: ReadonlyMap<string, VendorPathException>; protectedRoots: readonly string[] }> {
  if (!token) return { files: new Map(), protectedRoots: [] };
  const context = contexts.get(token);
  if (!context || context.root !== path.resolve(root) || context.declared !== declared || context.inventory !== canonical(declared)) throw new Error('Invalid or cross-build vendor review context');
  for (const proof of context.files.values()) await recheck(proof, signal);
  return { files: new Map([...context.files].map(([key, p]) => [key, structuredClone(p.review)])), protectedRoots: [...context.protectedRoots] };
}

function pathSpelling(value: string, decode = true) {
  // Keep the literal spelling too: '%2f' can be a real directory name, not a URI separator.
  // Decode valid runs independently: unrelated malformed escapes must not hide an encoded path.
  const decoded = decode ? value.replace(/(?:%[0-9a-f]{2})+/gi, run => {
    try { return decodeURIComponent(run); } catch { return run; }
  }) : value;
  return decoded.replace(/file:\/+(?=[a-z]:[\\/])/gi, '')
    .replace(/file:\/\/(?=\/)/gi, '').replace(/file:\/\/(?=[^/])/gi, '//')
    .replace(/\\\\\?\\UNC\\/gi, '\\\\').replace(/\\\\\?\\(?=[a-z]:[\\/])/gi, '')
    .replace(/\/{2}\?\/UNC\//gi, '//').replace(/\/{2}\?\/(?=[a-z]:[\\/])/gi, '');
}
function normalizedPath(value: string, decode = true) {
  const spelling = pathSpelling(value, decode);
  // Select semantics from the candidate, not the machine running the scanner. In particular UNC
  // normalization must retain its share root, and Windows drive paths must work on POSIX too.
  return (/^(?:[a-z]:[\\/]|\\\\|\/\/)/i.test(spelling) ? path.win32.normalize(spelling).replace(/\\/g, '/') : path.posix.normalize(spelling)).toLowerCase();
}
export function containsProtectedAuthorPath(text: string, roots: readonly string[]): boolean {
  const normalizedRoots = roots.map(root => normalizedPath(root, false).replace(/\/$/, ''));
  let work = 0;
  for (const spelling of new Set([pathSpelling(text, false), pathSpelling(text)])) {
    const direct = spelling.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase();
    // Preserve the conservative direct-root check, including bare roots and escaped separators.
    if (normalizedRoots.some(root => {
      const r = root.replace(/\\/g, '/').replace(/\/+/g, '/');
      let index = direct.indexOf(r);
      while (index >= 0) {
        const next = direct[index + r.length];
        if (!next || next === '/' || !/[a-z0-9_.-]/i.test(next)) return true;
        index = direct.indexOf(r, index + 1);
      }
      return false;
    })) return true;
    // Isolate whole candidates by platform-invalid terminators, not an allowed-character list.
    // POSIX permits every directory character except NUL and its '/' separator, including quotes,
    // punctuation, control characters and literal backslashes. Windows has additional terminators.
    // Review hashing deliberately uses its separate, unchanged legacy occurrence representation.
    for (const prefix of spelling.matchAll(/(?:[a-z]:[\\/]+|\\\\+|(?<![a-z0-9_:/\\])\/+)/gi)) {
      const start = prefix.index + prefix[0].length, remainder = spelling.slice(start);
      const windows = /^(?:[a-z]:|\\\\|\/\/)/i.test(prefix[0]);
      const terminator = remainder.search(windows ? /[\x00-\x1f<>:"|?*]/ : /\x00/);
      const body = terminator < 0 ? remainder : remainder.slice(0, terminator);
      work += body.length;
      if (work > 268435456) throw new Error('Oversized author path candidate inventory');
      if (body) {
        const candidate = normalizedPath(prefix[0] + body, false);
        if (normalizedRoots.some(root => candidate === root || candidate.startsWith(`${root}/`))) return true;
      }
    }
  }
  return false;
}
export function protectedAuthorPath(value: string, roots: readonly string[]): boolean {
  return [normalizedPath(value, false), normalizedPath(value)].some(candidate => roots.some(root => {
    const r = normalizedPath(root, false).replace(/\/$/, '');
    return candidate === r || candidate.startsWith(`${r}/`);
  }));
}
