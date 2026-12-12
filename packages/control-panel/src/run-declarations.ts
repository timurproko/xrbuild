// Server admission of platform Run declarations: which owner may bind what, owner-qualified problems, and the one
// normalized capability source. The declaration check itself is the shared browser-safe module.
import { validateRunDeclaration, type CheckedRunDeclarationV1, type RunDeclarationAdmission } from '../ui/run-declaration.js';

export type { PlatformRunDeclarationV1, CheckedRunDeclarationV1, RunDeclarationAdmission } from '../ui/run-declaration.js';
export { RUN_DECLARATION_VERSION, RUN_DECLARATION_LIMITS, validateRunDeclaration } from '../ui/run-declaration.js';

/**
 * Reviewed compatibility owners keep their existing stored formats. Keyed by catalog key and platform name together, so
 * a workspace copy or another plugin naming itself "headset" gets only its own namespace.
 */
const COMPATIBILITY: Record<string, RunDeclarationAdmission> = {
  'bundled:platform-headset/headset': { paths: ['headset'], legacyRecords: true },
};
/** What a declaring owner may bind beyond its own namespace; nothing unless reviewed. */
export function runDeclarationAdmission(owner: { pluginKey?: string | null; platform: string }): RunDeclarationAdmission {
  return (owner.pluginKey && COMPATIBILITY[`${owner.pluginKey}/${owner.platform}`]) || {};
}

export interface RunDeclarationOwner { pluginKey?: string | null; platform: string; where: string }
export type AdmittedRunDeclaration = { declaration: Readonly<CheckedRunDeclarationV1> | null; problem: string | null };

/**
 * Admit a packager's optional `run` declaration. Absent: null, no problem (the platform keeps its target's behavior).
 * Invalid, unsupported or naming another platform: null with one bounded owner-qualified problem; never another schema.
 */
export function admitRunDeclaration(run: unknown, owner: RunDeclarationOwner): AdmittedRunDeclaration {
  if (run === undefined) return { declaration: null, problem: null };
  const result = validateRunDeclaration(run, { admitted: runDeclarationAdmission(owner) });
  if (!result.ok) return { declaration: null, problem: `${owner.where}: Run declaration is unavailable: ${result.problems.slice(0, 5).join('; ')}`.slice(0, 1000) };
  if (result.declaration.platform !== owner.platform) return { declaration: null, problem: `${owner.where}: Run declaration names platform "${result.declaration.platform}", not its packager's "${owner.platform}"` };
  return { declaration: result.declaration, problem: null };
}

/**
 * A platform's declared capabilities: its Run declaration's when it has one, else the earlier top-level `capabilities`
 * metadata (booleans only), else none (the panel then uses its target's).
 */
export function declaredCapabilities(packager: { capabilities?: unknown }, run: Readonly<CheckedRunDeclarationV1> | null): { debugOverlay?: boolean } | null {
  if (run && Object.keys(run.capabilities).length) return { ...run.capabilities };
  const legacy = packager.capabilities;
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) return null;
  const debugOverlay = (legacy as { debugOverlay?: unknown }).debugOverlay;
  return typeof debugOverlay === 'boolean' ? { debugOverlay } : {};
}
