/** `family`: the test a split test came from (tools/pc-checks/splits.mjs), whose kind of run it shares. */
export interface CheckItem { id: string; title: string; number: number; family?: string; parts: { id: string; name: string; seconds?: number }[]; platforms: string[] }
export interface CheckSelection { check: string; part: string; app: string; platform: string }
export interface RunFile { id: string; name: string; reference?: string; location?: 'test-runs' | 'test-captures' }
const testLogName = /^pc-check-[a-z-]+-\d{4}-\d{2}-\d{2}-\d{6}(?:-[a-z0-9 -]+)?\.txt$/i;
export const isTestLog = (name: string) => testLogName.test(name);
export const isTestTimeline = (name: string) => /^pc-check-[a-z-]+-\d{4}-\d{2}-\d{2}-\d{6}(?:-[a-z0-9 -]+)?-hand-timeline\.json$/i.test(name);
export const isSharedResult = (file: RunFile) => file.id === 'report' || file.name === 'observations.txt' || isTestLog(file.name) || isTestTimeline(file.name);
export function resultFiles(files: RunFile[]) {
  const attempt = (name: string) => Number(/-attempt-(\d+)\.txt$/i.exec(name)?.[1] ?? 1);
  const logs = files.filter(file => isTestLog(file.name)).sort((a,b) => attempt(b.name) - attempt(a.name) || b.name.localeCompare(a.name));
  return [...files.filter(file => file.id === 'archive' || file.id === 'report'), ...logs, ...files.filter(file => file.name === 'observations.txt' || isTestTimeline(file.name))];
}
/**
 * A timed wait the test window counts down each second: `until` is its end on the panel's clock, `upTo` marks a wait that
 * ends as soon as what it waits for happens, and `then` is what the step does once the count is out (tools/pc-checks/waits.mjs).
 */
export interface TestWait { until: number; upTo?: true; then: string }
/** One step's own result in a run. */
export type StepOutcome = 'recorded' | 'failed' | 'incomplete' | 'stopped' | 'interrupted';
export interface CheckRun extends CheckSelection {
  id: string; start: number; build: string; status: 'Running' | 'Done';
  /** When a finished run's report was saved; history rows carry it. */
  finalized?: number;
  outcome: 'running' | 'recorded' | 'failed' | 'incomplete' | 'stopped' | 'interrupted';
  appLabel?: string;
  /**
   * The whole test as one row of dots: one for each question or instruction to act on and one for a step with none.
   * `count` is its length, `current` the dot in progress and `step` the current step's own dots, shown alone when the row
   * does not fit.
   */
  substeps?: { count: number; current: number; step?: { from: number; count: number } };
  /** The check is in a wait or a measurement the person can end with Next. */
  canAdvance?: boolean;
  current: string | null; completed: string[]; instruction: string; attempt: number;
  diagnostic?: string; displayInstruction?: string;
  /** The wait the window counts down now, while the run shows no question. */
  wait?: TestWait;
  /**
   * Each step the run reached with its own result. A run saved before steps had their own results has none, and a step whose
   * result the run could not tell apart from another's is left out.
   */
  steps?: Record<string, StepOutcome>;
  shareableLog?: boolean;
  /** The panel's own app run while the test is active, read as the Apps page reads it; the window shows its word and dot. */
  appRun?: { phase: string; platform?: string; paused?: boolean; startedMs?: number | null; headset?: { enterBlocked?: boolean; frameReady?: boolean } | null; status?: { pageFps?: number | null } | null } | null;
  /** Stop was pressed and the test has not finished ending. */
  stopping?: boolean;
  /** `other`: the question offers Other with a "What did you see?" field, because an outcome fits neither of its buttons. */
  prompt: { id: string; question: string; choices: string[]; recovery?: boolean; other?: boolean; settings?: string } | null;
  files: RunFile[];
}
/**
 * One thing a test needs installed or built before Play, listed under Prerequisites with its own Install and license, or
 * Rebuild or Update. A test's window never installs, rebuilds, updates or asks for a license: Play waits until every item
 * is ready.
 */
export interface TestPrerequisite {
  id: string; label: string; state: 'ready' | 'missing' | 'blocked';
  /** Why it is not ready, in a few words: what it needs first, or that it needs an update. */
  detail?: string;
  /** Install (or Update) can get it from here; a licensed item installs only once its license is accepted. */
  installable?: boolean; termsUrl?: string; update?: boolean;
  /** The last install's reason when it failed, until the next install or until the item reads ready. */
  failed?: string;
  /** What makes a missing build ready: the panel menu's Rebuild or Update, run from the row. */
  fix?: 'rebuild' | 'update';
  /** What the row's button does for a test's own preparation: Build, Prepare, Install, Verify or Set up. */
  verb?: 'build' | 'prepare' | 'install' | 'verify' | 'setup';
}
/** `checking`: the rows are named but not read yet (names: true), so each shows Refreshing until the read answers. */
export interface TestPrerequisites { items: TestPrerequisite[]; ready: boolean; installing: string | null; checking?: boolean }
/** `now` is the panel's clock when it answered, so a countdown shows the time left on the panel's clock, not the page's. */
export interface TestState { busy: boolean; catalog: CheckItem[]; active: CheckRun | null; history: CheckRun[]; error: string | null; exe: { id: string; name: string } | null; now?: number }
