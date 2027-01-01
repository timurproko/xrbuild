export interface CheckPart { id: string; name: string; seconds?: number }
export interface CheckItem { id: string; title: string; number: number; parts: CheckPart[]; platforms: string[] }
export function preparationFor(check: string, part: string): string[];
export function fileStamp(date: Date): string;
/** The live Pointer and Input test's reading labels, and the saved fields it reads back after Stop. */
export const LIVE_LABELS: readonly string[];
export const LIVE_SAVED_FIELDS: readonly string[];
export function catalog(): CheckItem[];
export function fileStamp(date: Date): string;
export interface CheckIO {
  sessionHeader: string; signal: AbortSignal; ownedOnly: boolean;
  recover(reason: string): Promise<boolean>;
  completed(id: string): void;
  part(id: string): void; instruction(text: string, preparation?: string, displayInstruction?: string, stage?: 'prepare'|'launch'|'manual-enter'|'immersive-frame'): void;
  answer(question: string, choices: string[], signal: AbortSignal, display?: { question: string; settings?: string }): Promise<string>;
  reading(value: Record<string, unknown>, part?: string): void;
  /** Offers Next while a wait or measurement runs; `signal` aborts when the person presses it, `end` withdraws the offer. */
  advance?(): { signal: AbortSignal; end(): void };
  /** The step's substep position, before the question or instruction that moved it: `current` is -1 before the first; null for a step with none. */
  substeps?(state: { count: number; current: number } | null): void;
  createLog(file: string): { say(text?: string): void; record(text?: string): void; progress(text: string, keep: boolean): void; endProgress(): void; clearProgress(): void };
  measurements(outcome: { phases?: { name: string; samples: Record<string, unknown>[] }[] }): void;
}
export function executeCheck(options: { id: string; check: string; part: string; app: string | null; platform: string; port: number; out: string; exe: string | null; render: null; step: null; tracking: null }, io: CheckIO): Promise<string[]>;
