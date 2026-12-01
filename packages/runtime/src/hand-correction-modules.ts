import type { HandCorrectionModule, CorrectionFilteringPolicy } from './hand-correction.ts';

export interface CorrectionRegistration {
  readonly owner: string;
  readonly id: string;
  readonly label: string;
  readonly filteringPolicy: CorrectionFilteringPolicy;
  readonly load: () => Promise<HandCorrectionModule>;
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
registerHandCorrection({ owner: 'core', id: 'experimental-refiner', label: 'Experimental refiner', filteringPolicy: 'pre-filter',
  load: async () => (await import('./hand-correction-refiner.ts')).default });
