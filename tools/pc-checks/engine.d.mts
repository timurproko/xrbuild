export interface CheckPart { id: string; name: string; seconds?: number }
/** `family`: the test a split test came from (splits.mjs), whose runner and Prerequisites it uses. */
export interface CheckItem { id: string; title: string; number: number; family?: string; parts: CheckPart[]; platforms: string[] }
/** The family whose runner, substeps and Prerequisites a test uses: its own id unless it is split (splits.mjs). */
export function familyOf(id: string): string;
/** What a test prepares before Play, each a Prerequisites row (parts.mjs); a check is handed it in CheckOptions.prepared. */
export type PreparationId = 'app-copy' | 'environment-color-package' | 'environment-hdr-package' | 'test-package' | 'test-install' | 'exe' | 'quest-wifi';
export const PREPARATION: Readonly<Record<string, string>>;
export function preparationFor(check: string, platform: string, part?: string): PreparationId[];
/** A step that runs over Wi-Fi alone: its last Prerequisites row is the Quest connected over Wi-Fi. */
export function wifiOnly(check: string, part?: string): boolean;
/** What a test needs built, or brought by Update, before Play (build-needs.mjs). */
export type BuildNeed = 'host' | 'hand-tracker' | 'camera-recorder' | 'bench-hands' | 'ascendis' | 'smoothing' | 'voice-models';
/**
 * What a test needs installed, built or brought by Update before Play, as the groups the panel lists under Prerequisites
 * (parts.mjs); 'camera-recording' is a kept Camera recording result, which the replay tests read.
 */
export type PrerequisiteGroup = 'headset-setup' | 'adb' | 'xr-build-dev' | 'camera-recording' | BuildNeed;
export function prerequisitesFor(check: string, platform: string, part?: string): PrerequisiteGroup[];
/** The bench:hands commands, and sweep's option, as benchCommands names them. */
export type BenchCommand = 'turn' | 'fresh' | 'sweep' | 'latencyVariants' | 'turnCases' | 'sweepCases' | 'turnReport' | 'sweepReport';
export const BENCH_COMMAND_LABELS: Record<BenchCommand, string>;
export function benchCommands(lines: string[]): Record<BenchCommand, boolean>;
/** The bench:hands commands a part uses: every one in `all`, or at least one of `any`. */
export function benchCommandsFor(check: string, part?: string): { all: BenchCommand[]; any: BenchCommand[] };
export function readBenchUsage(workspace: string, timeoutMs?: number): Promise<{ code: number; lines: string[] }>;
export function hasBench(workspace: string): boolean;
export function findBenchExe(workspace: string): string | null;
export function ascendisBuild(workspace: string): string;
export function trackerBuilds<T extends { dir: string }>(host: { plugins?: T[] }): T[];
export function smoothingAvailable(plugins: { owner: string; id: string; available: boolean }[]): boolean;
export const ADB_MISSING: string;
/** The Embedded Headset package test's app, whose signing identity Headset setup checks. */
export const headsetPackageIdentity: Readonly<{ id: string; title: string; version: string }>;
export function fileStamp(date: Date): string;
/** The live Pointer and Input test's reading labels, and the saved fields it reads back after Stop. */
export const LIVE_LABELS: readonly string[];
export const LIVE_SAVED_FIELDS: readonly string[];
export const LIVE_STEPS: Readonly<Record<'models' | 'pointer' | 'input', readonly {
  label: string; question: string; choices: readonly string[]; display: { question: string; settings?: string };
}[]>>;
export function catalog(): CheckItem[];
export function fileStamp(date: Date): string;
/** The App launch test's reads of the PC (launch-readings.mjs): each is the PC's JSON answer, or null when it could not be read. */
export interface LaunchReadings {
  readElevation(): Promise<{ admin: boolean; elevationType: string } | null>;
  readMonitorList(): Promise<{ index: number; device: string; name: string; primary: boolean; width: number; height: number }[] | null>;
  readLeftovers(): Promise<{ pid: number; name: string }[] | null>;
  readWindows(pids: number[]): Promise<{ pid: number; device: string }[] | null>;
}
/**
 * A timed wait the test window counts down each second (waits.mjs): `until` is its end on the engine's clock, `upTo` marks a
 * wait that ends as soon as what it waits for happens, and `then` is what the step does once the count is out.
 */
export interface TestWait { until: number; upTo?: true; then: string }
/**
 * What a check found, as a short sentence, or with the step it belongs to so that step shows its own result; `part: null` is
 * about the run as a whole and leaves every step's own result as it is.
 */
export type Finding = string | { part: string | null; text: string };
export interface PlayClock { work: AbortSignal; cleanup: AbortSignal; save: AbortSignal }
export function playClock(limit?: number): PlayClock;
export function until<T>(signal: AbortSignal, read: () => Promise<T>): Promise<T>;
export interface CheckIO {
  play?: PlayClock;
  sessionHeader: string; signal: AbortSignal; ownedOnly: boolean;
  /** Throws with a short reason when something the test needs installed is no longer ready; never installs. */
  prerequisites?(): Promise<void>;
  recover(reason: string, signal?: AbortSignal): Promise<boolean>;
  completed(id: string): void;
  part(id: string): void; instruction(text: string, preparation?: string, displayInstruction?: string, stage?: 'prepare'|'launch'|'manual-enter'|'immersive-frame', wait?: TestWait | null): void;
  /** Counts `wait` down under the current instruction; null takes the count `ends` away while it is still the one shown. */
  countdown?(wait: TestWait | null, ends?: TestWait): void;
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
  measurements(outcome: { phases?: { name: string; samples: Record<string, unknown>[] }[]; faults?: Finding[]; missing?: Finding[] }): void;
  /**
   * Recorded answers in place of the App launch test's reads of the PC. Each read starts PowerShell, which a busy runner
   * can hold for seconds; a browser test about what the page shows while the test asks gives these instead.
   */
  launchReadings?: Partial<LaunchReadings>;
}
export function executeCheck(options: { id: string; check: string; part: string; app: string | null; platform: string; port: number; out: string; exe: string | null; render: null; step: null; tracking: null;
  /**
   * What Prerequisites prepared for this selection: the app's test copy, the test app package, the verified executable or
   * the folder of the newest kept Camera recording.
   */
  prepared?: { copy?: { id: string; dir: string; folder: string; label: string }; package?: { apk: string; sha256: string; version: string }; exe?: unknown; recording?: string } }, io: CheckIO): Promise<string[]>;
