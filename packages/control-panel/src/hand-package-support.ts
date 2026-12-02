// One passive policy answer for the Build button and the resolver. Run/Publish never consult it.
import { handMeshSettings, type HandMeshDeclaration } from './hand-mesh-contract.ts';
import { meshChoice, meshKey } from './hand-mesh-state.ts';
import { correctionChoice } from './hand-correction-state.ts';

export const CPU_PACKAGE_REASON = "Hand mesh is not supported in packages unless it runs on CPU. Change the preset's mesh to CPU or choose another preset.";
export const UNDECLARED_CPU_REASON = "This hand mesh does not declare CPU package support. Update its plugin or choose another preset.";
export const ONLINE_MESH_REASON = 'An enabled mesh cannot be packaged with Embed off. Enable Embed or explicitly choose mesh None/off (current build policy).';
export const correctionPackageReason = (id: string) => `Correction ${id} cannot be packaged: portable correction snapshots are not supported. Choose correction Off explicitly (current build policy).`;
export interface HandPackageSupport { reason: string | null; meshEnabled: boolean; onlineReason: string | null }
export function meshPackageReason(declaration: HandMeshDeclaration, values: unknown, version?: number): string | null {
  if (version !== undefined && version !== declaration.settingsVersion) return 'Package mesh settings need schema review. Choose another preset or update its settings.';
  const settings = handMeshSettings(declaration, values);
  const policy = declaration.packagePolicy;
  if (!policy) return UNDECLARED_CPU_REASON;
  return policy.execution && !policy.execution.values.includes(settings[policy.execution.setting]) ? CPU_PACKAGE_REASON : null;
}
export function handPackageSupport(mesh: unknown, correction: unknown, declarations: { owner: string; id: string; declaration: HandMeshDeclaration }[]): HandPackageSupport {
  const selected = meshChoice(mesh), corrector = correctionChoice(correction);
  const meshEnabled = !!selected.selected && selected.enabled !== false;
  const context = { meshEnabled, onlineReason: meshEnabled ? ONLINE_MESH_REASON : null };
  // These two product refusals deliberately remain isolated from the generic mode policy.
  if (corrector.selected && corrector.enabled !== false) return { reason: correctionPackageReason(`${corrector.selected.owner}/${corrector.selected.id}`), ...context };
  if (!meshEnabled) return { reason: null, ...context };
  const plugin = declarations.find(p => p.owner === selected.selected!.owner && p.id === selected.selected!.id);
  if (!plugin) return { reason: 'Selected package mesh layer is unavailable. Choose another preset.', ...context };
  const saved = selected.settings[meshKey(selected.selected!)];
  return { reason: meshPackageReason(plugin.declaration, saved?.values ?? {}, saved?.version), ...context };
}
