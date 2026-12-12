// Types of the Run page's pure decisions (run-page-model.js).
import type { CheckedRunDeclarationV1, CheckedRunParameterV1 } from './run-declaration.js';
import type { RunFieldDescriptor, RunOptionSource, RunRegistry, RunRegistryEntry, RunValues } from './run-model.js';

export interface PlatformRunOwner { runPlatform: string; builds?: { target: string; platform?: string } | null }
export function pageRunRegistry(plugins: { platformRuns?: Record<string, Readonly<CheckedRunDeclarationV1>>; platformRunOwners?: Record<string, PlatformRunOwner> } | null | undefined): RunRegistry;
export function runPreferenceNames(declaration: Readonly<CheckedRunDeclarationV1>): string[];

export function runPreferenceKeys(name: string, identity: { preferenceId: string; projectId: string; platformChoice: string }): string[];
export function runPreferenceRead(keys: string[], saved: (string | null)[]): { value: boolean | undefined; copy: { key: string; value: string } | null };

export interface RunView {
  entry: Readonly<RunRegistryEntry>;
  /** What fields judge (with field-only facts such as displayUnavailable). */
  facts: Record<string, unknown>;
  /** What values, chips and presets judge. */
  valueFacts: Record<string, unknown>;
  snapshot: { stored: RunValues; values: RunValues; effective: RunValues };
}
export function runView(registry: RunRegistry, source: { manifest: object | null | undefined; preferences?: Record<string, boolean | undefined>; runDefaults?: Record<string, boolean> | null; facts?: Record<string, unknown> }): RunView | null;
export function runOptionSources(view: RunView, observed: { monitors?: object[]; providers?: object[]; disabled?: string[]; loaded?: boolean }): Record<string, RunOptionSource>;

export interface RunSummaryObserved {
  monitors?: Array<{ index: number; name: string }>;
  providers?: Array<{ name: string; role?: string; screenName?: string; displayMode?: string }>;
  known?: Record<string, string>;
}
export function runSummaryDisplays(view: RunView): string[];
export function runSummary(view: RunView, observed?: RunSummaryObserved): { tags: string[]; remember: Array<{ display: string; label: string }> };

export interface RunFieldDom { name?: string; id?: string; labelId?: string; attributes: Record<string, string> }
export function runFieldDom(entry: Readonly<RunRegistryEntry>, field: Pick<RunFieldDescriptor, 'id' | 'control' | 'group' | 'forced'>, options?: { dialog?: boolean }): RunFieldDom;
export interface RunFieldView extends RunFieldDescriptor { dom: RunFieldDom }
export function runFieldViews(view: RunView, context?: { sources?: Record<string, RunOptionSource>; live?: Record<string, unknown>; dialog?: boolean; factsPending?: boolean }): RunFieldView[];

export interface RunEdit<M extends object = object> { param: CheckedRunParameterV1; manifest: M; preference: { name: string; value: boolean } | null }
export function runParameterEdit<M extends object>(view: RunView, id: string, input: { checked?: boolean; value?: string }, target: { manifest: M; runDefaults?: Record<string, boolean> | null }): RunEdit<M> | null;
export type RunEditEffects =
  | { kind: 'preference'; live: boolean; render: boolean }
  | { kind: 'manifest'; await: boolean; rollback: boolean };
export function runEditEffects(edit: Pick<RunEdit, 'param' | 'preference'>, context?: { dialog?: boolean; liveChannel?: boolean }): RunEditEffects;
export function runSettingsFeatures(view: RunView | null, context?: { capabilities?: Record<string, boolean | undefined> | null }): string[];
