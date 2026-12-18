import type { HandCorrectionModule, CorrectionFilteringPolicy } from './hand-correction.ts';
import { POSE_CORRECTOR_SETTINGS_VERSION, POSE_CORRECTOR_SETTING_DECLARATIONS } from './hand-correction-settings.ts';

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
registerHandCorrection({ owner: 'core', id: 'experimental-refiner', label: 'Corrective skeleton', filteringPolicy: 'owns-smoothing',
  settingsVersion: POSE_CORRECTOR_SETTINGS_VERSION, settings: POSE_CORRECTOR_SETTING_DECLARATIONS,
  load: async () => (await import('./hand-correction-pose.ts')).default });
