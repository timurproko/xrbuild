export interface CheckItem { id: string; title: string; number: number; parts: { id: string; name: string; seconds?: number }[]; platforms: string[] }
export interface CheckSelection { check: string; part: string; app: string; platform: string }
export interface RunFile { id: string; name: string; reference?: string }
export interface CheckRun extends CheckSelection {
  id: string; start: number; build: string; status: 'Running' | 'Done';
  /** When a finished run's report was saved; history rows carry it. */
  finalized?: number;
  outcome: 'running' | 'recorded' | 'failed' | 'incomplete' | 'stopped' | 'interrupted';
  appLabel?: string;
  preparation?: {steps: string[]; current: number};
  /** Where the current step is among its questions and instructions to act on; `current` is -1 before the first. */
  substeps?: { count: number; current: number };
  /** The check is in a wait or a measurement the person can end with Next. */
  canAdvance?: boolean;
  current: string | null; completed: string[]; instruction: string; attempt: number;
  prompt: { id: string; question: string; choices: string[]; recovery?: boolean } | null;
  files: RunFile[];
}
export interface TestState { busy: boolean; catalog: CheckItem[]; active: CheckRun | null; history: CheckRun[]; error: string | null; exe: { id: string; name: string } | null }
