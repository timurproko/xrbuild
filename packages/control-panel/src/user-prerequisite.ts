// Data-only destination-user prerequisite contract. Parsing never accesses a store or executes code.
import { setupHelpLink, type SetupHelpLink } from '../ui/shared/models/setup-help.js';
import { meshPackageArguments, meshPackagePath, resolveMeshPackageArguments, type MeshPackageArgument } from './mesh-package-launch.ts';

export const PREREQUISITE_CAPABILITY = 'user-prerequisite-v1';
export const PREREQUISITE_LIMITS = Object.freeze({ archiveBytes: 256 * 2 ** 20, memoryBytes: 512 * 2 ** 20,
  scratchBytes: 768 * 2 ** 20, storeBytes: 128 * 2 ** 20, checkMs: 30000, installMs: 120000 });
export type PrerequisiteOperand = 'input-file' | 'user-store' | 'scratch';
export type PrerequisiteArgument = MeshPackageArgument | { capability: PrerequisiteOperand; flag?: string };
export interface PrerequisiteLaunch { version: 1; program: string; cwd: string; args: PrerequisiteArgument[] }
export interface UserPrerequisite {
  version: 1; id: string;
  store: { knownFolder: 'localAppData'; child: string; schema: string; version: number; compatibility: string };
  texts: { title: string; status: string; fileLabel: string; chooseLabel: string };
  accept: string[];
  helpLink?: SetupHelpLink;
  check: PrerequisiteLaunch; install: PrerequisiteLaunch;
  limits: typeof PREREQUISITE_LIMITS;
}
const bad = (): never => { throw new Error('Invalid user prerequisite declaration or operation'); };
export const prerequisiteObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export function prerequisiteKeys(v: unknown, fields: string[]): asserts v is Record<string, unknown> {
  if (!prerequisiteObject(v) || Object.keys(v).some(k => !fields.includes(k))) bad();
}
export const prerequisiteId = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && !!v.trim() && v.length <= max
  && !/[\x00-\x1f\x7f<>]|:\/\/|[\\]|\$\{|[a-zA-Z]:[\/]/.test(v);
const integer = (v: unknown, max: number): v is number => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= max;
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
function launch(v: unknown, operation: 'check' | 'install'): PrerequisiteLaunch {
  prerequisiteKeys(v, ['version', 'program', 'cwd', 'args']);
  if (v.version !== 1 || !meshPackagePath(v.program) || !meshPackagePath(v.cwd, true) || !Array.isArray(v.args) || v.args.length > 16) bad();
  const args = (v.args as unknown[]).map((arg: unknown): PrerequisiteArgument => {
    if (!prerequisiteObject(arg) || !Object.hasOwn(arg, 'capability')) return meshPackageArguments([arg])[0];
    prerequisiteKeys(arg, ['capability', 'flag']);
    if (!['input-file', 'user-store', 'scratch'].includes(arg.capability as string)
      || operation === 'check' && arg.capability !== 'user-store'
      || arg.flag !== undefined && (typeof arg.flag !== 'string' || !/^--?[a-zA-Z][a-zA-Z0-9-]{0,63}$/.test(arg.flag))) bad();
    return { capability: arg.capability as PrerequisiteOperand, ...(arg.flag ? { flag: arg.flag as string } : {}) };
  });
  const operands = args.flatMap((arg: PrerequisiteArgument) => typeof arg === 'object' && 'capability' in arg ? [arg.capability] : []);
  if (new Set(operands).size !== operands.length || !operands.includes('user-store')
    || operation === 'install' && (!operands.includes('input-file') || !operands.includes('scratch'))) bad();
  return { version: 1, program: v.program, cwd: v.cwd, args } as PrerequisiteLaunch;
}
export function userPrerequisite(v: unknown): UserPrerequisite {
  prerequisiteKeys(v, ['version', 'id', 'store', 'texts', 'accept', 'helpLink', 'check', 'install', 'limits']);
  if (bytes(v) > 65536 || v.version !== 1 || !prerequisiteId(v.id)) bad();
  prerequisiteKeys(v.store, ['knownFolder', 'child', 'schema', 'version', 'compatibility']);
  const s = v.store;
  if (s.knownFolder !== 'localAppData' || !prerequisiteId(s.child) || !meshPackagePath(s.child) || s.child.includes('/')
    || !prerequisiteId(s.schema) || !integer(s.version, 65535) || !prerequisiteId(s.compatibility)) bad();
  prerequisiteKeys(v.texts, ['title', 'status', 'fileLabel', 'chooseLabel']);
  for (const [key, max] of Object.entries({ title: 80, status: 240, fileLabel: 160, chooseLabel: 80 })) if (!text(v.texts[key], max)) bad();
  if (!Array.isArray(v.accept) || !v.accept.length || v.accept.length > 8
    || v.accept.some(e => typeof e !== 'string' || !/^\.[a-z0-9]{1,16}$/.test(e)) || new Set(v.accept).size !== v.accept.length) bad();
  prerequisiteKeys(v.limits, Object.keys(PREREQUISITE_LIMITS));
  for (const [key, max] of Object.entries(PREREQUISITE_LIMITS)) if (!integer(v.limits[key], max)) bad();
  const helpLink = setupHelpLink(v.helpLink);
  return { version: 1, id: v.id, store: { ...s }, texts: { ...v.texts }, accept: [...v.accept as string[]], ...(helpLink ? { helpLink } : {}),
    check: launch(v.check, 'check'), install: launch(v.install, 'install'), limits: { ...v.limits } } as UserPrerequisite;
}

/** Resolve only package operands. Capability operands remain typed until a native host grants handles. */
export function resolvePrerequisiteLaunch(value: PrerequisiteLaunch, inventory: readonly string[]): PrerequisiteLaunch {
  const v = launch(value, value.args.some(a => typeof a === 'object' && 'capability' in a && a.capability === 'input-file') ? 'install' : 'check');
  if (!inventory.includes(v.program)) throw new Error('Prerequisite program is not in the checked package inventory');
  resolveMeshPackageArguments(v.args.filter(a => !(typeof a === 'object' && 'capability' in a)), v.cwd, inventory);
  return v;
}

export interface PrerequisiteGrant { kind: PrerequisiteOperand; token: string; access: 'read' | 'candidate' }
export interface PrerequisiteOperationContext {
  id: string; operation: 'check' | 'install'; declaration: UserPrerequisite;
  /** Issued by the host for this operation, never from app-page input. Check reads a pinned snapshot. */
  grants: readonly PrerequisiteGrant[]; snapshot?: string;
}
export function prerequisiteRequest(v: unknown, context: PrerequisiteOperationContext) {
  prerequisiteKeys(v, ['version', 'id', 'operation', 'capabilities', 'snapshot']);
  if (bytes(v) > 8192 || v.version !== 1 || !prerequisiteId(v.id) || v.id !== context.id || v.operation !== context.operation
    || !Array.isArray(v.capabilities) || v.capabilities.length !== context.grants.length || v.snapshot !== context.snapshot) bad();
  const seen = new Set<string>();
  for (const raw of v.capabilities as unknown[]) {
    prerequisiteKeys(raw, ['kind', 'token', 'access']);
    if (!prerequisiteId(raw.token) || seen.has(raw.kind as string) || !context.grants.some(g => g.kind === raw.kind && g.token === raw.token && g.access === raw.access)
      || raw.kind === 'user-store' && raw.access !== 'read' || raw.kind === 'input-file' && raw.access !== 'read'
      || raw.kind === 'scratch' && raw.access !== 'candidate') bad();
    seen.add(raw.kind as string);
  }
  if (!seen.has('user-store') || context.operation === 'check' && (seen.size !== 1 || !prerequisiteId(context.snapshot))
    || context.operation === 'install' && (seen.size !== 3 || !seen.has('input-file') || !seen.has('scratch'))) bad();
  return structuredClone(v);
}

/** A bounded transcript validator, not a sandbox, filesystem verifier or authority to launch a process. */
export function prerequisiteTranscript(context: PrerequisiteOperationContext) {
  let terminal = false, total = 0;
  const parse = (v: unknown) => {
    prerequisiteKeys(v, ['version', 'id', 'type', 'state', 'step', 'percent', 'code', 'store', 'snapshot', 'files']);
    const n = bytes(v); total += n;
    if (terminal || total > 2 ** 20 || v.version !== 1 || v.id !== context.id) bad();
    if (v.type === 'progress') {
      prerequisiteKeys(v, ['version', 'id', 'type', 'step', 'percent']);
      if (n > 8192 || !['checking', 'converting', 'validating'].includes(v.step as string)
        || v.percent !== undefined && (!Number.isInteger(v.percent) || (v.percent as number) < 0 || (v.percent as number) > 100)) bad();
    } else if (v.type === 'result') {
      const states = context.operation === 'check' ? ['available', 'missing', 'invalid', 'incompatible', 'failed', 'cancelled'] : ['candidate', 'failed', 'cancelled'];
      if (!states.includes(v.state as string)) bad();
      if (v.state === 'available') {
        prerequisiteKeys(v, ['version', 'id', 'type', 'state', 'store', 'snapshot', 'files']);
        prerequisiteKeys(v.store, ['schema', 'version', 'compatibility']);
        const store = context.declaration.store;
        if (!prerequisiteId(context.snapshot) || v.snapshot !== context.snapshot || v.store.schema !== store.schema
          || v.store.version !== store.version || v.store.compatibility !== store.compatibility
          || !Array.isArray(v.files) || !v.files.length || v.files.length > 4096) bad();
        const names = new Set<string>(); let size = 0;
        for (const file of v.files as unknown[]) {
          prerequisiteKeys(file, ['file', 'bytes', 'sha256']);
          if (!meshPackagePath(file.file) || !Number.isSafeInteger(file.bytes) || (file.bytes as number) < 0
            || typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256) || names.has(file.file.toLowerCase())) bad();
          names.add((file.file as string).toLowerCase()); size += file.bytes as number;
          if (!Number.isSafeInteger(size) || size > context.declaration.limits.storeBytes) bad();
        }
        for (const name of names) { const parts = name.split('/'); parts.pop(); while (parts.length) { if (names.has(parts.join('/'))) bad(); parts.pop(); } }
      } else {
        prerequisiteKeys(v, ['version', 'id', 'type', 'state', 'code']);
        if (n > 8192 || v.code !== undefined && !['permission', 'format', 'integrity', 'compatibility', 'limit', 'interrupted', 'internal'].includes(v.code as string)) bad();
      }
      terminal = true;
    } else bad();
    return structuredClone(v);
  };
  return (v: unknown) => { try { return parse(v); } catch (error) { terminal = true; throw error; } };
}
export function prerequisiteCancel(v: unknown, id: string) {
  prerequisiteKeys(v, ['version', 'id', 'type']);
  if (v.version !== 1 || v.id !== id || !prerequisiteId(id) || v.type !== 'cancel') bad();
  return { version: 1 as const, id, type: 'cancel' as const };
}
