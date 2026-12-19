// One passive CPU policy answer for Build and the resolver. Run/Publish never consult it.
import { handMeshSettings, type HandMeshDeclaration } from './hand-mesh-contract.ts';
import { meshChoice, meshKey } from './hand-mesh-state.ts';
import { correctionChoice, correctionKey, runningCorrectionLayers } from './hand-correction-state.ts';

export const CPU_PACKAGE_REASON = "Hand mesh is not supported in packages unless it runs on CPU. Change the preset's mesh to CPU or choose another preset.";
export const UNDECLARED_CPU_REASON = "This hand mesh does not declare CPU package support. Update its plugin or choose another preset.";
/** Isolated product policy: omission is reported, not a packageability refusal. */
export function portableCorrectionWarning(value: unknown): string | null {
  const running = runningCorrectionLayers(correctionChoice(value)).map(l => correctionKey(l.key));
  if (!running.length) return null;
  return running.length === 1 ? `Correction ${running[0]} is not carried into the package. The packaged app runs without it.`
    : `Corrections ${running.join(' and ')} are not carried into the package. The packaged app runs without them.`;
}
export interface HandPackageSupport { reason: string | null; meshEnabled: boolean }
export function meshPackageReason(declaration: HandMeshDeclaration, values: unknown, version?: number): string | null {
  if (version !== undefined && version !== declaration.settingsVersion) return 'Package mesh settings need schema review. Choose another preset or update its settings.';
  const settings = handMeshSettings(declaration, values);
  const policy = declaration.packagePolicy;
  if (!policy) return UNDECLARED_CPU_REASON;
  return policy.execution && !policy.execution.values.includes(settings[policy.execution.setting]) ? CPU_PACKAGE_REASON : null;
}
export function handPackageSupport(mesh: unknown, declarations: { owner: string; id: string; declaration: HandMeshDeclaration }[]): HandPackageSupport {
  const selected = meshChoice(mesh), meshEnabled = !!selected.selected && selected.enabled !== false;
  if (!meshEnabled) return { reason: null, meshEnabled };
  const plugin = declarations.find(p => p.owner === selected.selected!.owner && p.id === selected.selected!.id);
  if (!plugin) return { reason: 'Selected package mesh layer is unavailable. Choose another preset.', meshEnabled };
  const saved = selected.settings[meshKey(selected.selected!)];
  return { reason: meshPackageReason(plugin.declaration, saved?.values ?? {}, saved?.version), meshEnabled };
}
