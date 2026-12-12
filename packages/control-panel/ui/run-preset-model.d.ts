// Types of the pure Run preset model (run-preset-model.js).
import type { RunRecord, RunRegistry, RunRegistryEntry, RunValues } from './run-model.js';

type Entry = Readonly<RunRegistryEntry>;
export interface StoredRunPreset extends RunRecord { id: string; name: string }
export const CUSTOM_RUN: '~custom';
export function selectedPresetKey(preferenceId: string, entry: Entry): string;
export function platformPresets<T extends RunRecord>(registry: RunRegistry, entry: Entry, presets: readonly T[]): T[];
export function sameRunRecords(registry: RunRegistry, a: RunRecord | null | undefined, b: RunRecord | null | undefined, facts?: Record<string, unknown>): boolean;
export function presetRecord(entry: Entry, values: RunValues): RunRecord;
export function selectedRunPreset<T extends StoredRunPreset>(input: { registry: RunRegistry; entry: Entry; presets: readonly T[]; chosen: string; values: RunValues; facts?: Record<string, unknown> }): T | null;
export function presetMenuView<T extends StoredRunPreset>(input: { registry: RunRegistry; entry: Entry; store: { presets: readonly T[]; revision: string }; chosen: string; values: RunValues; facts?: Record<string, unknown> }):
  { presets: T[]; revision: string; selected: string };
export function resetValues(entry: Entry, options?: { runDefaults?: Record<string, boolean> | null }): RunValues;
export function presetValues(registry: RunRegistry, entry: Entry, record: RunRecord): RunValues;
export function duplicateRecord(registry: RunRegistry, entry: Entry, record: RunRecord): RunRecord;
export function applyPresetValues<T extends object>(entry: Entry, values: RunValues, target: { manifest: T; facts?: Record<string, unknown>; ownerKey?: string; runDefaults?: Record<string, boolean> | null }):
  { manifest: T; preferences: Record<string, boolean> };
export function reorderedPresetIds(presets: ReadonlyArray<{ id: string }>, listed: readonly string[], id: string, index: number): string[];
export function uniquePresetName(base: string, presets: ReadonlyArray<{ name: string }>, max: number): string;
export function saveDecision(input: { target: string; name: string; presets: ReadonlyArray<{ name: string }>; max: number }): { canSave: boolean; args?: { id: string } | { name: string }; error?: string };
export function saveStart(input: { custom: boolean; origin: string | null; selected: string }): string | null;
export function presetOrigin(input: { custom: boolean; origin: string | null; selected: string; presets: ReadonlyArray<{ id: string }> }): string | null;
export function readOutcome(input: { sequence: number; latest: number; disposed?: boolean; current: unknown; next: unknown; open?: boolean; interacting?: boolean }): { apply: boolean; redraw: boolean };
