import type { PackagerSetupStatus } from '../../../src/packagers.ts';

export interface CheckItem { id: string; title: string; number: number; parts: { id: string; name: string; seconds?: number }[]; platforms: string[] }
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
export interface CheckRun extends CheckSelection {
  id: string; start: number; build: string; status: 'Running' | 'Done';
  /** When a finished run's report was saved; history rows carry it. */
  finalized?: number;
  outcome: 'running' | 'recorded' | 'failed' | 'incomplete' | 'stopped' | 'interrupted';
  appLabel?: string;
  preparation?: {steps: string[]; current: number};
  headsetSetup?: { status: PackagerSetupStatus; working: boolean };
  /** Where the current step is among its questions and instructions to act on; `current` is -1 before the first. */
  substeps?: { count: number; current: number };
  /** The check is in a wait or a measurement the person can end with Next. */
  canAdvance?: boolean;
  current: string | null; completed: string[]; instruction: string; attempt: number;
  diagnostic?: string; displayInstruction?: string;
  shareableLog?: boolean;
  prompt: { id: string; question: string; choices: string[]; recovery?: boolean; settings?: string } | null;
  files: RunFile[];
}
export interface TestState { busy: boolean; catalog: CheckItem[]; active: CheckRun | null; history: CheckRun[]; error: string | null; exe: { id: string; name: string } | null }
