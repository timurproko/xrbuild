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
export function writeParameter<T extends object>(param: CheckedRunParameterV1, value: RunValue, manifest: T, options?: { ownerKey?: string; runDefaults?: Record<string, boolean> | null; elide?: boolean }):
  { manifest: T; preference: { name: string; value: boolean } | null };
export function runRegistry(entries: RunRegistryEntry[], options?: { reservedMarkers?: string[] }): RunRegistry;
export function classifyRecord(registry: RunRegistry, record: unknown): { entry: Readonly<RunRegistryEntry>; problem?: string } | { unavailable: true; reason: string };
export function presetParameters(declaration: Readonly<CheckedRunDeclarationV1>): CheckedRunParameterV1[];
export function valuesOfRecord(entry: Readonly<RunRegistryEntry>, record: RunRecord): RunValues;
export function recordOf(entry: Readonly<RunRegistryEntry>, values: RunValues): RunRecord;
export interface RunConditionContext { values?: RunValues; facts?: Record<string, unknown>; capabilities?: Record<string, boolean | undefined> }
export function evaluateCondition(condition: RunConditionV1, context: RunConditionContext): boolean;
export function valueFacts(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, facts?: Record<string, unknown>): Record<string, unknown>;
export function effectiveValues(declaration: Readonly<CheckedRunDeclarationV1>, values: RunValues, facts?: Record<string, unknown>): RunValues;
export function sameValues(declaration: Readonly<CheckedRunDeclarationV1>, a: RunValues, b: RunValues, facts?: Record<string, unknown>): boolean;
