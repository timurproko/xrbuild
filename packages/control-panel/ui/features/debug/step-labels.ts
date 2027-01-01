import type { Tone } from '../../design-system/components/types.ts';
import type { CheckItem, CheckRun } from '../../shared/models/debug-tests.ts';

export interface StepLabel { word: string; tone: Tone }

// Done keeps the quiet pill the step list has always shown; the other outcomes take the colours Results gives them.
const OUTCOME: Record<CheckRun['outcome'], StepLabel> = {
  recorded: { word: 'Done', tone: 'neutral' }, failed: { word: 'Failed', tone: 'err' }, interrupted: { word: 'Interrupted', tone: 'err' },
  incomplete: { word: 'Incomplete', tone: 'warn' }, stopped: { word: 'Stopped', tone: 'neutral' }, running: { word: 'Running', tone: 'run' },
};

/** What one run says about a row of the step list, or null when the run never reached it. */
function said(run: CheckRun, row: string): StepLabel | null {
  if (run.part === row) return OUTCOME[run.outcome];
  if (row === 'all' || run.part !== 'all') return null;
  // An All steps run labels each step it reached: the ones it finished as done, the one it ended on with its outcome.
  if (run.completed.includes(row)) return OUTCOME.recorded;
  return run.current === row ? OUTCOME[run.outcome] : null;
}

/**
 * Each row of a test's step list (All steps first when the test has several steps) with the newest result that reached
 * it: the running run first, then the saved runs, newest first, as Results lists them. A row no run reached has none.
 */
export function stepLabels(spec: Pick<CheckItem, 'parts'>, saved: CheckRun[], live: CheckRun | null) {
  const only = spec.parts.length === 1 ? spec.parts[0].id : null;
  const rows = only ? [only] : ['all', ...spec.parts.map(part => part.id)];
  // A test of one step lists no All steps, so a run of all its steps is a run of that step.
  const runs = (live ? [{ ...live, outcome: 'running' as const }, ...saved] : saved).map(run => only && run.part === 'all' ? { ...run, part: only } : run);
  return new Map(rows.flatMap(row => {
    for (const run of runs) { const label = said(run, row); if (label) return [[row, label] as const]; }
    return [];
  }));
}
