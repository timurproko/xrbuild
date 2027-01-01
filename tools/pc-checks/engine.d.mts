export interface CheckPart { id: string; name: string; seconds?: number }
export interface CheckItem { id: string; title: string; number: number; parts: CheckPart[]; platforms: string[] }
export function preparationFor(check: string, part: string): string[];
export function fileStamp(date: Date): string;
/** The live Pointer and Input test's reading labels, and the saved fields it reads back after Stop. */
export const LIVE_LABELS: readonly string[];
export const LIVE_SAVED_FIELDS: readonly string[];
export function catalog(): CheckItem[];
export function fileStamp(date: Date): string;
/** The App launch test's reads of the PC (launch-readings.mjs): each is the PC's JSON answer, or null when it could not be read. */
export interface LaunchReadings {
  readElevation(): Promise<{ admin: boolean; elevationType: string } | null>;
  readMonitorList(): Promise<{ index: number; device: string; name: string; primary: boolean; width: number; height: number }[] | null>;
  readLeftovers(): Promise<{ pid: number; name: string }[] | null>;
  readWindows(pids: number[]): Promise<{ pid: number; device: string }[] | null>;
}
export interface CheckIO {
  sessionHeader: string; signal: AbortSignal; ownedOnly: boolean;
  prepareHeadsetPackage?(identity: Readonly<Record<string, string>>): Promise<void>;
  recover(reason: string, signal?: AbortSignal): Promise<boolean>;
  completed(id: string): void;
  part(id: string): void; instruction(text: string, preparation?: string, displayInstruction?: string, stage?: 'prepare'|'launch'|'manual-enter'|'immersive-frame'): void;
  answer(question: string, choices: string[], signal: AbortSignal, display?: { question: string; settings?: string }): Promise<string>;
  reading(value: Record<string, unknown>, part?: string): void;
  /** Offers Next while a wait or measurement runs; `signal` aborts when the person presses it, `end` withdraws the offer. */
  advance?(): { signal: AbortSignal; end(): void };
  /** The step's substep position, before the question or instruction that moved it: `current` is -1 before the first; null for a step with none. */
  substeps?(state: { count: number; current: number } | null): void;
  createLog(file: string): { say(text?: string): void; record(text?: string): void; progress(text: string, keep: boolean): void; endProgress(): void; clearProgress(): void };
  /**
   * `faults` are what the check found broken in what it tested, each a short sentence; the run then reads failed. `missing` are
   * the readings it took that are not valid readings of what it tests, each a short sentence; the run then reads incomplete.
   */
  measurements(outcome: { phases?: { name: string; samples: Record<string, unknown>[] }[]; faults?: string[]; missing?: string[] }): void;
  /**
   * Recorded answers in place of the App launch test's reads of the PC. Each read starts PowerShell, which a busy runner
   * can hold for seconds; a browser test about what the page shows while the test asks gives these instead.
   */
  launchReadings?: Partial<LaunchReadings>;
}
export function executeCheck(options: { id: string; check: string; part: string; app: string | null; platform: string; port: number; out: string; exe: string | null; render: null; step: null; tracking: null }, io: CheckIO): Promise<string[]>;
