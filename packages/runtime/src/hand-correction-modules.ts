import type { HandCorrectionModule, CorrectionFilteringPolicy } from './hand-correction.ts';
import { POSE_CORRECTOR_SETTINGS_VERSION, POSE_CORRECTOR_SETTING_DECLARATIONS, CONSTRAINTS_SETTINGS_VERSION, CONSTRAINTS_SETTING_DECLARATIONS } from './hand-correction-settings.ts';

/** A setting a built-in corrector offers on the Layers card; same shape as a plugin's declared setting. */
export interface CorrectionSettingDeclaration {
  readonly key: string; readonly label: string; readonly type: 'number' | 'boolean';
  readonly default: number | boolean; readonly min?: number; readonly max?: number; readonly step?: number; readonly hint?: string;
}
export interface CorrectionRegistration {
  readonly owner: string;
  readonly id: string;
  readonly label: string;
  readonly filteringPolicy: CorrectionFilteringPolicy;
  readonly load: () => Promise<HandCorrectionModule>;
  /** Version of the settings below; saved values of another version are ignored. Defaults to 1. */
  readonly settingsVersion?: number;
  readonly settings?: readonly CorrectionSettingDeclaration[];
  /** Brings saved values of version `from` to version `from + 1`; null when it cannot. Without it, saved values of another version are ignored. */
  readonly migrate?: (from: number, values: Readonly<Record<string, unknown>>) => Record<string, unknown> | null;
}
const registrations = new Map<string, CorrectionRegistration>();
/** Register metadata and a lazy factory; registration never imports or starts the corrector. */
export function registerHandCorrection(registration: CorrectionRegistration): () => void {
  const key = `${registration.owner}/${registration.id}`;
  if (registrations.has(key)) throw new Error('Duplicate hand correction registration');
  registrations.set(key, Object.freeze({ ...registration }));
  return () => { if (registrations.get(key)?.load === registration.load) registrations.delete(key); };
}
export function handCorrectionModules(): readonly CorrectionRegistration[] { return [...registrations.values()]; }
/** A saved settings record of an older version, brought to the current one by the module's own migration, or as it is when it cannot be. */
export function migrateCorrectionSettings(key: string, entry: { version: number; values: Record<string, unknown> }): { version: number; values: Record<string, unknown> } {
  const registration = registrations.get(key), target = registration?.settingsVersion ?? 1;
  if (!registration?.migrate || entry.version >= target) return entry;
  let { version, values } = entry;
  while (version < target) {
    const next = registration.migrate(version, values);
    if (!next) return entry;
    values = next; version++;
  }
  return { version, values };
}
registerHandCorrection({ owner: 'core', id: 'experimental-refiner', label: 'Smoothing', filteringPolicy: 'owns-smoothing',
  settingsVersion: POSE_CORRECTOR_SETTINGS_VERSION, settings: POSE_CORRECTOR_SETTING_DECLARATIONS,
  migrate: (from, values) => { if (from !== 1) return null; const { fingerHinge: _moved, ...kept } = values; return kept; },
  load: async () => (await import('./hand-correction-pose.ts')).default });
registerHandCorrection({ owner: 'core', id: 'constraints', label: 'Constraints', filteringPolicy: 'post-filter',
  settingsVersion: CONSTRAINTS_SETTINGS_VERSION, settings: CONSTRAINTS_SETTING_DECLARATIONS,
  load: async () => (await import('./hand-constraints.ts')).default });
