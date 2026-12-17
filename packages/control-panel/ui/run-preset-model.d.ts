// Types of the preset menu's pure decisions (run-preset-model.js).
export const CUSTOM_RUN: '~custom';
export function reorderedPresetIds(presets: ReadonlyArray<{ id: string }>, listed: readonly string[], id: string, index: number): string[];
export function uniquePresetName(base: string, presets: ReadonlyArray<{ name: string }>, max: number): string;
export function saveDecision(input: { target: string; name: string; presets: ReadonlyArray<{ name: string }>; max: number }): { canSave: boolean; args?: { id: string } | { name: string }; error?: string };
export function saveStart(input: { custom: boolean; origin: string | null; selected: string }): string | null;
export function presetOrigin(input: { custom: boolean; origin: string | null; selected: string; presets: ReadonlyArray<{ id: string }> }): string | null;
export function readOutcome(input: { sequence: number; latest: number; disposed?: boolean; current: unknown; next: unknown; open?: boolean; interacting?: boolean }): { apply: boolean; redraw: boolean };
