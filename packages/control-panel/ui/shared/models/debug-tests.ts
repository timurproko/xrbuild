export interface CheckPart { id: string; name: string }
export interface CheckItem { id: string; title: string; number: number; parts: CheckPart[]; platforms: string[] }
export interface CheckSelection { check: string; part: string; app: string; platform: string }
export interface RunFile { id: string; name: string; reference?: string }
export interface CheckRun extends CheckSelection {
  id: string; start: number; build: string; status: 'Running' | 'Done';
  outcome: 'running' | 'recorded' | 'failed' | 'incomplete' | 'stopped' | 'interrupted';
  current: string | null; completed: string[]; instruction: string; attempt: number;
  prompt: { id: string; question: string; choices: string[]; recovery?: boolean } | null;
  files: RunFile[];
}
export interface TestState { catalog: CheckItem[]; active: CheckRun | null; history: CheckRun[]; error: string | null; exe: { id: string; name: string } | null }
