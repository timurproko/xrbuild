// Server admission of platform Run declarations: which owner may bind what, owner-qualified problems, and the one
// normalized capability source. The declaration check itself is the shared browser-safe module.
import { validateRunDeclaration, type CheckedRunDeclarationV1, type RunDeclarationAdmission } from '../ui/shared/models/run-declaration.js';

export type { PlatformRunDeclarationV1, CheckedRunDeclarationV1, RunDeclarationAdmission } from '../ui/shared/models/run-declaration.js';
export { RUN_DECLARATION_VERSION, RUN_DECLARATION_LIMITS, validateRunDeclaration } from '../ui/shared/models/run-declaration.js';
import { BUILTIN_RUN_DECLARATIONS, BUILTIN_RUN_ENTRIES, RESERVED_RUN_MARKERS as PANEL_RESERVED_MARKERS, TARGET_CAPABILITIES } from '../ui/shared/models/platform-declarations.js';
import { runRegistry, type RunRegistry } from '../ui/shared/models/run-model.js';
export type { RunRegistry } from '../ui/shared/models/run-model.js';

/**
 * Reviewed compatibility owners keep their existing stored formats. Keyed by catalog key and platform name together, so
 * a workspace copy or another plugin naming itself "headset" gets only its own namespace.
 */
const COMPATIBILITY: Record<string, RunDeclarationAdmission & { marker: string }> = {
  'bundled:platform-headset/headset': { paths: ['headset'], preferences: ['dev'], legacyRecords: true, marker: 'headset' },
};
/** Record markers of reviewed owners, still checked in declarations written for earlier versions (the panel's list). No preset is read through them. */
export const RESERVED_RUN_MARKERS: readonly string[] = PANEL_RESERVED_MARKERS;
for (const { marker } of Object.values(COMPATIBILITY)) if (!RESERVED_RUN_MARKERS.includes(marker)) throw new Error(`Run marker ${marker} is not reserved in the panel`);
/** What a declaring owner may bind beyond its own namespace; nothing unless reviewed. */
export function runDeclarationAdmission(owner: { pluginKey?: string | null; platform: string }): RunDeclarationAdmission {
  const entry = owner.pluginKey ? COMPATIBILITY[`${owner.pluginKey}/${owner.platform}`] : undefined;
  if (!entry) return {};
  const { marker: _marker, ...admitted } = entry;
  return admitted;
}

export interface RunDeclarationOwner { pluginKey?: string | null; platform: string; where: string }
export type AdmittedRunDeclaration = { declaration: Readonly<CheckedRunDeclarationV1> | null; problem: string | null };

/** The earlier top-level packager `capabilities` metadata, booleans only; null when absent or unusable. */
function legacyCapabilities(value: unknown): { debugOverlay?: boolean } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const debugOverlay = (value as { debugOverlay?: unknown }).debugOverlay;
  return typeof debugOverlay === 'boolean' ? { debugOverlay } : {};
}

/**
 * Admit a packager's optional `run` declaration. Absent: null, no problem (the platform keeps its target's behavior).
 * Invalid, unsupported or naming another platform: null with one bounded owner-qualified problem; never another schema.
 * A declaration that omits `capabilities` takes the packager's earlier top-level `capabilities`, else its target's, at
 * admission: the checked declaration is the one capability answer for publication, registry and every evaluator.
 */
export function admitRunDeclaration(run: unknown, owner: RunDeclarationOwner, packager: { capabilities?: unknown; target?: string } = {}): AdmittedRunDeclaration {
  if (run === undefined) return { declaration: null, problem: null };
  const omitted = !!run && typeof run === 'object' && !Array.isArray(run) && (run as { capabilities?: unknown }).capabilities === undefined;
  const capabilities = omitted ? legacyCapabilities(packager.capabilities) ?? { ...TARGET_CAPABILITIES[packager.target === 'webxr' ? 'webxr' : 'host'] } : undefined;
  const result = validateRunDeclaration(capabilities ? { ...(run as object), capabilities } : run, { admitted: runDeclarationAdmission(owner) });
  if (!result.ok) return { declaration: null, problem: `${owner.where}: Run declaration is unavailable: ${result.problems.slice(0, 5).join('; ')}`.slice(0, 1000) };
  if (result.declaration.platform !== owner.platform) return { declaration: null, problem: `${owner.where}: Run declaration names platform "${result.declaration.platform}", not its packager's "${owner.platform}"` };
  if (result.declaration.presets.kind !== owner.platform) return { declaration: null, problem: `${owner.where}: Run declaration's preset kind must be its platform "${owner.platform}"` };
  return { declaration: result.declaration, problem: null };
}

/**
 * A platform's declared capabilities: its Run declaration's when it has one, else the earlier top-level `capabilities`
 * metadata (booleans only), else none (the panel then uses its target's).
 */
export function declaredCapabilities(packager: { capabilities?: unknown }, run: Readonly<CheckedRunDeclarationV1> | null): { debugOverlay?: boolean } | null {
  if (run) return { ...run.capabilities };
  return legacyCapabilities(packager.capabilities);
}

/**
 * The Run registry: the built-in Desktop and Browser declarations, then each discovered platform's checked declaration
 * with its origin-qualified owner identity. Server and panel resolve the same owners; a request never supplies a schema.
 */
export function runRegistryOf(found: ReadonlyArray<{ packager: { name: string; target?: string }; run?: Readonly<CheckedRunDeclarationV1>; plugin?: { key: string } }> = []): RunRegistry {
  return runRegistry([
    ...BUILTIN_RUN_ENTRIES,
    ...found.flatMap(({ packager, run, plugin }) => run && !Object.hasOwn(BUILTIN_RUN_DECLARATIONS, packager.name)
      ? [{ declaration: run, runPlatform: `${plugin?.key ?? 'core'}/${packager.name}`, ownerKey: packager.name, builds: { target: packager.target ?? 'host', platform: packager.name } }] : []),
  ], { reservedMarkers: [...RESERVED_RUN_MARKERS] });
}
