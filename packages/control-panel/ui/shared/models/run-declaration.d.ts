// Types of the browser-safe version-one Run declaration contract (run-declaration.js).

export type RunParameterControlV1 = 'dropdown' | 'multi-select' | 'switch';
export type RunFeatureTabV1 = 'main' | 'mouse' | 'pointer' | 'hands' | 'controller-left' | 'controller-right' | 'debug';
export type RunContextFactV1 = 'surface' | 'running' | 'busy' | 'runReady' | 'viewSwitchable' | 'handsAvailable' | 'handsRun' | 'externalDisplay' | 'displayUnavailable' | 'handsPresetMissing' | 'devAvailable' | 'debugAvailable' | 'buildsForHeadset' | 'testProject';
export type RunOptionSourceV1 = 'displays' | 'monitors';
export type RunDefaultSourceV1 = 'runDefaults';
export type RunProjectionV1 = 'display-monitor' | 'monitor' | 'inputs';
export type RunCapabilityV1 = 'debugOverlay';
export type RunScalarV1 = string | number | boolean | null;

/** What a condition reads: a declared parameter's effective value, a core-observed fact or a declared capability. */
export type RunOperandV1 = { param: string } | { fact: RunContextFactV1 } | { capability: RunCapabilityV1 };
/** Bounded passive conditions; never code. */
export type RunConditionV1 =
  | { equals: [RunOperandV1, RunScalarV1] }
  | { includes: [RunOperandV1, string] }
  | { all: RunConditionV1[] }
  | { any: RunConditionV1[] }
  | { not: RunConditionV1 };

export interface RunOptionV1 { value: string; label: string; availableWhen?: RunConditionV1 }
/**
 * Where a value lives. Absent: the owner's own namespace (`plugins.<owner>.run.<id>` in the manifest, `parameters.<id>`
 * in a preset). The other forms are reviewed compatibility bindings, admitted per owner by core.
 */
export type RunStorageV1 =
  | { path: string; elideDefault?: boolean }
  | { membership: Record<string, string>; elideDefault?: boolean; list?: string }
  | { preference: string; manifestDefault?: string }
  | { projection: RunProjectionV1 };

interface RunParameterBaseV1 {
  id: string;
  label: string;
  tooltip?: string;
  /** Tooltips that replace `tooltip` while their condition holds; the first that holds wins. */
  tooltipWhen?: Array<{ when: RunConditionV1; text: string }>;
  visibleWhen?: RunConditionV1;
  disabledWhen?: Array<{ when: RunConditionV1; reason: string }>;
  /** Saved in Run presets and compared for Custom (default true). */
  preset?: boolean;
  /** Shown as a summary chip (default true). */
  summary?: boolean;
  /**
   * `platform-row`: beside the platform choice on Run only, never in the Run dialog. `render` (a switch only): in the
   * Render section, or with the other switches where the app has no Render section.
   */
  placement?: 'fields' | 'platform-row' | 'render' | 'pointer';
  binding?: RunStorageV1;
  record?: RunStorageV1;
  defaultSource?: RunDefaultSourceV1;
}
export interface RunSwitchParameterV1 extends RunParameterBaseV1 {
  control: 'switch';
  default?: boolean;
  /** While the app runs, the switch shows the value the running app reports (e.g. a view it can switch live). */
  live?: boolean;
  /** The summary chip while the switch is off, for a switch whose off position is itself a choice (2D off is 3D). */
  offLabel?: string;
  /** The summary chip while the switch is on, when it differs from the field label (Camera on is 2D). */
  onLabel?: string;
  /** Draw `offLabel` and `onLabel` beside the switch; `on-left` mirrors it so the on position sits on the left. */
  sides?: 'on-left' | 'on-right';
  /** The switch is on while the value is false, so its label can name what on means (Perspective for `flat`). */
  inverted?: true;
  forced?: { when: RunConditionV1; value: boolean; reason: string };
}
export interface RunDropdownParameterV1 extends RunParameterBaseV1 {
  control: 'dropdown';
  options?: RunOptionV1[];
  optionSource?: RunOptionSourceV1;
  default?: string;
  forced?: { when: RunConditionV1; value: string; reason: string };
}
export interface RunMultiSelectParameterV1 extends RunParameterBaseV1 {
  control: 'multi-select';
  options?: RunOptionV1[];
  optionSource?: RunOptionSourceV1;
  default?: string[];
  /** @deprecated Accepted from earlier declarations and ignored: an empty choice shows no summary chip. */
  emptyLabel?: string;
  forced?: { when: RunConditionV1; value: string[]; reason: string };
}
export type RunParameterV1 = RunSwitchParameterV1 | RunDropdownParameterV1 | RunMultiSelectParameterV1;

export interface RunPresetIdentityV1 {
  /** The platform's preset list: presets of one kind are offered only on that platform. */
  kind: string;
  /**
   * Reviewed compatibility: the existing record shape this kind keeps. A record is this kind when it has the `marker`
   * field, or every `match` field, or (`fallback`) no other kind claims it; `constants` are fixed fields it always holds.
   */
  legacy?: { constants?: Record<string, RunScalarV1>; match?: Record<string, RunScalarV1>; marker?: string; fallback?: boolean };
}

/** One platform's Run parameters, capabilities and feature-owned settings tabs, as passive JSON data. */
export interface PlatformRunDeclarationV1 {
  version: 1;
  platform: string;
  presets: RunPresetIdentityV1;
  parameters: RunParameterV1[];
  capabilities?: { debugOverlay?: boolean };
  tabs?: Array<{ feature: RunFeatureTabV1; visibleWhen?: RunConditionV1 }>;
}

/** A checked declaration: every optional policy resolved. */
export type CheckedRunParameterV1 = RunParameterV1 & {
  default: RunParameterV1['default'] | null;
  disabledWhen: Array<{ when: RunConditionV1; reason: string }>;
  preset: boolean;
  summary: boolean;
  placement: 'fields' | 'platform-row' | 'render' | 'pointer';
};
export interface CheckedRunDeclarationV1 extends PlatformRunDeclarationV1 {
  parameters: CheckedRunParameterV1[];
  capabilities: { debugOverlay?: boolean };
  tabs: Array<{ feature: RunFeatureTabV1; visibleWhen?: RunConditionV1 }>;
}

export interface RunDeclarationAdmission {
  /** Manifest path prefixes this owner may bind (reviewed compatibility). */
  paths?: string[];
  preferences?: string[];
  projections?: RunProjectionV1[];
  /** May keep an existing preset record shape. */
  legacyRecords?: boolean;
}
export type RunDeclarationResult = { ok: true; declaration: Readonly<CheckedRunDeclarationV1> } | { ok: false; problems: string[] };

export const RUN_DECLARATION_VERSION: 1;
export const RUN_DECLARATION_LIMITS: Readonly<{ parameters: number; options: number; tabs: number; depth: number; bytes: number }>;
export const RUN_PARAMETER_CONTROLS: readonly RunParameterControlV1[];
export const RUN_FEATURE_TABS: readonly RunFeatureTabV1[];
export const RUN_CONTEXT_FACTS: readonly RunContextFactV1[];
export const RUN_OPTION_SOURCES: readonly RunOptionSourceV1[];
export const RUN_DEFAULT_SOURCES: readonly RunDefaultSourceV1[];
export const RUN_PROJECTIONS: readonly RunProjectionV1[];
export const RUN_CAPABILITIES: readonly RunCapabilityV1[];
export function safeRunPath(path: unknown): boolean;
export function validateRunDeclaration(value: unknown, options?: { admitted?: RunDeclarationAdmission }): RunDeclarationResult;
