// Types of the pure Run value codec (run-model.js).
import type { CheckedRunDeclarationV1, CheckedRunParameterV1, RunConditionV1, RunProjectionV1 } from './run-declaration.js';

export type RunValue = unknown;
export type RunValues = Record<string, RunValue>;
export type RunRecord = Record<string, unknown>;
/** `builds`: which package builds its values apply to (a target, and a platform when it is one); null: preview only. */
export interface RunRegistryEntry { declaration: Readonly<CheckedRunDeclarationV1>; runPlatform: string; ownerKey: string; builds?: { target: string; platform?: string } | null }
export interface RunRegistry {
  entries: readonly Readonly<RunRegistryEntry>[];
  reservedMarkers: readonly string[];
  byPlatform(platform: string): Readonly<RunRegistryEntry> | null;
  byKind(kind: string): Readonly<RunRegistryEntry> | null;
}
export interface RunValueSource { manifest?: object; preferences?: Record<string, boolean | undefined>; runDefaults?: Record<string, boolean> | null; ownerKey?: string }

export class RunValueError extends Error {}
export function getPath(target: unknown, path: string): unknown;
export function setPath<T extends object>(target: T, path: string, value: unknown): T;
export function runProjection(name: RunProjectionV1): {
  read(manifest: object): unknown; write<T extends object>(manifest: T, value: unknown): T;
  optionOf(value: unknown): unknown; fromOption(option: unknown, previous: unknown): unknown; same(a: unknown, b: unknown): boolean;
};
export function defaultValue(param: CheckedRunParameterV1, options?: { runDefaults?: Record<string, boolean> | null }): RunValue;
export function parameterProblem(param: CheckedRunParameterV1, value: RunValue): string | null;
export function sameParameterValue(param: CheckedRunParameterV1, a: RunValue, b: RunValue): boolean;
export function readParameter(param: CheckedRunParameterV1, source?: RunValueSource): RunValue;
export function writeParameter<T extends object>(param: CheckedRunParameterV1, value: RunValue, manifest: T, options?: { ownerKey?: string; runDefaults?: Record<string, boolean> | null; elide?: boolean; edit?: boolean }):
  { manifest: T; preference: { name: string; value: boolean } | null };
export function runRegistry(entries: RunRegistryEntry[], options?: { reservedMarkers?: string[] }): RunRegistry;
export function classifyRecord(registry: RunRegistry, record: unknown): { entry: Readonly<RunRegistryEntry>; problem?: string } | { unavailable: true; reason: string };
export function presetParameters(declaration: Readonly<CheckedRunDeclarationV1>): CheckedRunParameterV1[];
export function valuesOfRecord(entry: Readonly<RunRegistryEntry>, record: RunRecord, options?: { lenient?: boolean }): RunValues;
export function recordOf(entry: Readonly<RunRegistryEntry>, values: RunValues, options?: { keep?: RunRecord }): RunRecord;
export function legacyEnvelopeProblem(record: RunRecord): string | null;
export interface RunConditionContext { values?: RunValues; facts?: Record<string, unknown>; capabilities?: Record<string, boolean | undefined> }
export function evaluateCondition(condition: RunConditionV1, context: RunConditionContext): boolean;
export function valueFacts(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, facts?: Record<string, unknown>): Record<string, unknown>;
export function effectiveValues(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, facts?: Record<string, unknown>): RunValues;
export function sameValues(declaration: Readonly<CheckedRunDeclarationV1>, a: RunValues, b: RunValues, facts?: Record<string, unknown>): boolean;

export function runEntryFor(registry: RunRegistry, manifest: { target?: string; platform?: string } | null | undefined): Readonly<RunRegistryEntry> | null;
export interface RunSnapshotSource extends RunValueSource {
  facts?: Record<string, unknown>;
  fieldFacts?: Record<string, unknown>;
  /** Runtime preference overrides are not saved intent. */
  preferenceOverrides?: Record<string, boolean>;
}
/** `stored` includes defaults; `values` leaves out unoffered choices; `effective` also applies force rules. */
export interface RunSnapshot { stored: RunValues; values: RunValues; effective: RunValues }
export interface ResolvedRunSnapshot {
  /** Sparse, explicit intent per parameter, before interpreting defaults or compound values. */
  saved: RunValues;
  snapshot: RunSnapshot;
  unavailable: Record<string, string[]>;
  forced: RunValues;
}
export function runSnapshot(declaration: Readonly<CheckedRunDeclarationV1>, source?: RunSnapshotSource): RunSnapshot;
export function resolveRunSnapshot(declaration: Readonly<CheckedRunDeclarationV1>, source?: RunSnapshotSource): ResolvedRunSnapshot;
export interface RunOptionSource { options: Array<{ value: string; label: string }>; value?: string; refreshing?: boolean; valueLabel?: string }
export interface RunFieldDescriptor {
  id: string; label: string; control: 'dropdown' | 'multi-select' | 'switch';
  group: 'dropdowns' | 'switches' | 'platform-row';
  value: unknown; options: Array<{ value: string; label: string }> | null; tooltip: string | null;
  disabled: boolean; reason: string | null; forced: boolean; refreshing: boolean;
  /** The selected value's label when no offered option carries it (shown, never offered). */
  valueLabel?: string;
  /** A switch declaring side labels: where its on position sits, and both positions' labels. */
  sides?: 'on-left' | 'on-right'; onLabel?: string; offLabel?: string; inverted?: true;
}
export function runFields(declaration: Readonly<CheckedRunDeclarationV1>, context: {
  values: RunValues; facts?: Record<string, unknown>; sources?: Record<string, RunOptionSource>; live?: Record<string, unknown>; dialog?: boolean; factsPending?: boolean;
}): RunFieldDescriptor[];
export type RunChipObservation =
  | { control: 'switch'; label: string; offLabel?: string; value: unknown; visible: boolean }
  | { control: 'select'; value: unknown; optionLabels?: Record<string, string>; visible: boolean }
  | { control: 'multi'; value: unknown; optionLabels: Record<string, string>; visible: boolean };
export function runChipObservations(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, options?: { facts?: Record<string, unknown>; labels?: Record<string, (value: unknown) => string> }): RunChipObservation[];
export function runFeatureTabs(declaration: Readonly<CheckedRunDeclarationV1>, context: { values: RunValues; facts?: Record<string, unknown> }): string[];
export function settingsTabSelection(tabs: readonly string[], remembered: string | null | undefined): { active: string | null; remember: string | null };
export interface DisplayScreen { index: number; name: string; primary?: boolean }
export interface DisplayProvider { name: string; role?: string; builtin?: boolean; screenName?: string; displayMode?: string }
/** The app's saved screen by its picker option; `label` names it while it is not connected. */
export interface PickedMonitor { option: string; label?: string }
export function displayOptions(input: { value: { display?: string; monitor?: number } | null; monitor?: PickedMonitor; monitors?: DisplayScreen[]; providers?: DisplayProvider[]; disabled?: string[]; monitorsOnly?: boolean; loaded?: boolean }):
  { options: Array<{ value: string; label: string }>; value: string; refreshing: boolean; valueLabel?: string };
export function displayChipLabel(value: { display: string; monitor?: number }, context?: { monitor?: PickedMonitor; monitors?: DisplayScreen[]; providers?: DisplayProvider[]; known?: Record<string, string> }):
  { label: string; remember: { display: string; label: string } | null };
