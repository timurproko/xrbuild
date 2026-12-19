import { correctionFilteringPolicy, type CorrectionFilteringPolicy } from '@app/runtime/hand-correction';
import { handMeshDeclaration, handMeshSettings } from './hand-mesh-contract.ts';
import type { PluginSetting, SettingValue } from './plugin-manager.ts';

/** A runtime module, not a native provider or asynchronous mesh sidecar. */
export interface HandCorrectionDeclaration {
  filteringPolicy: CorrectionFilteringPolicy;
  version: 1;
  id: string;
  label: string;
  module: string;
  settingsVersion: number;
  settings: PluginSetting[];
}
const fail = (): never => { throw new Error('Invalid handCorrection declaration or settings'); };
/** Shares only the bounded data schema with mesh; never its execution or lifecycle. */
export function handCorrectionDeclaration(value: unknown): HandCorrectionDeclaration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail();
  const v = value as Record<string, unknown>;
  if (Object.keys(v).some(k => !['version', 'id', 'label', 'module', 'settingsVersion', 'settings', 'filteringPolicy'].includes(k))
    || v.version !== 1 || typeof v.module !== 'string' || !/\.(?:m?js)$/.test(v.module)) return fail();
  try {
    const parsed = handMeshDeclaration({ version: v.version, id: v.id, label: v.label, program: v.module, settingsVersion: v.settingsVersion, settings: v.settings });
    // post-filter runs on the final joints inside the SDK's own push; only built-in layers may take that place.
    const filteringPolicy = correctionFilteringPolicy(v.filteringPolicy);
    if (filteringPolicy === 'post-filter') return fail();
    return { filteringPolicy, version: 1, id: parsed.id, label: parsed.label, module: parsed.program, settingsVersion: parsed.settingsVersion, settings: parsed.settings };
  } catch { return fail(); }
}
export function handCorrectionSettings(declaration: HandCorrectionDeclaration, value: unknown): Record<string, SettingValue> {
  try { return handMeshSettings({ ...declaration, program: declaration.module, args: [] }, value); }
  catch { return fail(); }
}
