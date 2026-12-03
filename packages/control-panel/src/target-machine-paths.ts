// Resolver-owned permission for exact provider configuration scalars, never a string/file allowlist.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import type { PackagerBuildOptions } from './packagers.ts';
import { resolvePluginCatalog, pluginOwnsPath } from './extension-catalog.ts';
import { authorRootBackstop } from './author-root-backstop.ts';
import { containsProtectedAuthorPath, protectedAuthorPath } from './vendor-path-reviews.ts';
import { digest, plainPath } from './package-content.ts';
import { REPO } from './env.ts';

interface Entry { provider: string; key: string; value: string }
interface Policy { entries: readonly Entry[]; roots: readonly string[]; declarations: ReadonlyMap<string, string> }
const policies = new WeakMap<object, Policy>();
interface Context { root: string; inventory: Readonly<Record<string, string>>; snapshot: string; policy: object; roots: readonly string[] }
const contexts = new WeakMap<object, Context>();
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
export const machineLocalValue = (value: string) => /^(?:[a-zA-Z]:[\\/]|[\\/]|(?:git\+)?file:)/i.test(value);
function absoluteTargetPath(value: string): boolean {
  if (/^(?:\\\\[?.][\\/]|\/\/[?.][\\/])/.test(value)) return false;
  if (/^[a-z]:[\\/]/i.test(value)) return !/[:<>"|?*]/.test(value.slice(2));
  if (/^(?:\\\\|\/\/)/.test(value)) return /^(?:\\\\|\/\/)[^\\/]+[\\/][^\\/]+(?:[\\/]|$)/.test(value) && !/[:<>"|?*]/.test(value);
  return value.startsWith('/');
}

function checkValue(value: string, roots: readonly string[]) {
  if (value.length > 1024 || /[\x00-\x1f\x7f]/.test(value)) throw new Error('Invalid target-machine path setting');
  if (protectedAuthorPath(value, roots)) throw new Error('Target-machine path setting contains a protected author path');
  if (!machineLocalValue(value)) return;
  if (!absoluteTargetPath(value)) throw new Error('Unsupported target-machine path setting');
  if (containsProtectedAuthorPath(value, roots) || authorRootBackstop(roots).test(Buffer.from(value)))
    throw new Error('Target-machine path setting contains a protected author path');
}

/** Collect actual author storage before early config admission. Never stat or read a target value. */
async function protectedRoots(options: PackagerBuildOptions, staging?: string) {
  const roots = [REPO, process.cwd(), os.homedir(), options.workspace, options.app, path.dirname(options.app), options.runtimeDir,
    options.out, options.workDir, staging, staging && path.dirname(staging),
    ...Object.values(options.pluginPayloads ?? {}).flatMap(owner => [owner.sourceRoot, owner.dependencyRoot, path.dirname(owner.dependencyRoot)]),
    ...(options.source ? [options.source.sourceDir, options.source.dependencyRoot] : []),
    options.mesh?.userRoot].filter((root): root is string => !!root);
  const normalized: string[] = [];
  for (const root of roots) {
    normalized.push(path.resolve(root));
    const real = await fs.realpath(root).catch(() => undefined); if (real) normalized.push(real);
  }
  return [...new Set(normalized)];
}

/** Metadata/ownership comes from the selected catalog, not a caller-supplied list of allowed keys. */
export async function resolveTargetMachinePaths(options: PackagerBuildOptions, staging?: string): Promise<object> {
  const entries: Entry[] = [], declarations = new Map<string, string>(), roots = await protectedRoots(options, staging);
  const selected = new Set([options.selection.input, ...(options.selection.inputs ?? []), options.selection.display, options.selection.platform]);
  for (const provider of options.plugins) {
    if (!selected.has(provider)) continue;
    const payload = options.pluginPayloads?.[provider], values = options.config?.plugins[provider];
    if (!payload || !values || typeof values !== 'object' || Array.isArray(values)) continue;
    // Portable settings never need extra discovery or permission. Keep legacy payload-only callers unchanged.
    if (!Object.values(values).some(value => typeof value === 'string' && (machineLocalValue(value) || protectedAuthorPath(value, roots)))) continue;
    const source = await plainPath(payload.sourceRoot), metadata = path.join(source, 'xrb-plugin.json');
    if (!await fs.lstat(metadata).catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return null; throw error; })) continue;
    const before = await digest(await plainPath(metadata));
    const workspace = options.workspace ?? path.dirname(path.dirname(source));
    const catalog = await resolvePluginCatalog(workspace, REPO);
    const owner = catalog.selected.find(plugin => plugin.key === (payload.owner ?? `workspace:${provider}`) && path.resolve(plugin.sourceRoot) === path.resolve(source));
    if (!owner || !pluginOwnsPath(owner, options.pluginDirs?.[provider] ?? path.join(options.runtimeDir, 'plugins', provider)))
      throw new Error(`Target-machine setting ${provider}: selected provider owner is unavailable or mismatched`);
    if (await digest(metadata) !== before) throw new Error('Target-machine setting declaration changed during resolution');
    for (const field of owner.meta.settings ?? []) {
      const value = (values as Record<string, unknown>)[field.key];
      if (field.targetMachinePath !== true || typeof value !== 'string') continue;
      checkValue(value, roots);
      if (!machineLocalValue(value)) continue;
      entries.push(Object.freeze({ provider, key: field.key, value }));
      declarations.set(metadata, before);
    }
  }
  const token = Object.freeze({});
  policies.set(token, { entries: Object.freeze(entries), roots: Object.freeze(roots), declarations });
  return token;
}

export function permitsTargetMachinePath(token: object | undefined, provider: string, key: string, value: unknown): boolean {
  if (!token) return false;
  const policy = policies.get(token);
  if (!policy) throw new Error('Invalid target-machine path policy');
  const entry = policy.entries.find(entry => entry.provider === provider && entry.key === key && entry.value === value);
  if (!entry) return false;
  checkValue(entry.value, policy.roots);
  return true;
}

export async function recheckTargetMachinePaths(token: object) {
  const policy = policies.get(token);
  if (!policy) throw new Error('Invalid target-machine path policy');
  for (const [file, expected] of policy.declarations) if (await digest(await plainPath(file)) !== expected)
    throw new Error('Target-machine setting declaration changed during staging');
}

export function reportTargetMachinePaths(token: object, log: (message: string) => void) {
  const policy = policies.get(token);
  if (!policy) throw new Error('Invalid target-machine path policy');
  for (const entry of policy.entries) log(`target-machine path setting: ${entry.provider}.${entry.key} = ${JSON.stringify(entry.value)}; package carries this value; target supplies the file (not read, bundled or verified by Build)`);
}

/** Bind a fresh consumer context, including native-source remapping, to its final config bytes. */
export async function bindTargetMachinePaths(root: string, inventory: Readonly<Record<string, string>>, policyToken: object, additionalRoots: readonly string[] = []): Promise<object | undefined> {
  await recheckTargetMachinePaths(policyToken);
  const policy = policies.get(policyToken)!;
  if (!policy.entries.length) return undefined;
  const file = await plainPath(path.join(root, 'config.json'));
  if (await digest(file) !== inventory['config.json']) throw new Error('Target-machine config changed before verification');
  const roots = [...policy.roots, path.resolve(root), ...additionalRoots.map(root => path.resolve(root))];
  for (const authorRoot of [...roots]) { const real = await fs.realpath(authorRoot).catch(() => undefined); if (real) roots.push(real); }
  for (const entry of policy.entries) checkValue(entry.value, roots);
  const token = Object.freeze({});
  contexts.set(token, { root: path.resolve(root), inventory, snapshot: JSON.stringify(inventory), policy: policyToken, roots });
  return token;
}

/** Structural scan view: remove ONLY exact admitted values. Original bytes still receive other leak checks. */
export async function targetMachineConfigView(root: string, inventory: Readonly<Record<string, string>>, bytes: Buffer, token: object): Promise<string> {
  const context = contexts.get(token);
  if (!context || context.root !== path.resolve(root) || context.inventory !== inventory || context.snapshot !== JSON.stringify(inventory) || hash(bytes) !== inventory['config.json'])
    throw new Error('Invalid, changed or cross-build target-machine config context');
  await recheckTargetMachinePaths(context.policy);
  if (bytes.length > 65536) throw new Error('Oversized target-machine configuration');
  const config = JSON.parse(bytes.toString('utf8')), policy = policies.get(context.policy)!;
  for (const entry of policy.entries) {
    if (config?.plugins?.[entry.provider]?.[entry.key] !== entry.value) throw new Error('Target-machine config location or value changed');
    checkValue(entry.value, context.roots);
    config.plugins[entry.provider][entry.key] = '';
  }
  // Retain refusal of every other absolute scalar, including paths the legacy text scanner cannot recognize.
  const inspect = (value: unknown) => {
    if (typeof value === 'string' && machineLocalValue(value)) throw new Error('Package configuration contains an undeclared machine-local path');
    if (value && typeof value === 'object') for (const item of Object.values(value)) inspect(item);
  };
  inspect(config);
  return JSON.stringify(config);
}
