import type { Tone } from '../../design-system/components/types.ts';
import type { CheckItem, CheckRun } from '../../shared/models/debug-tests.ts';

export interface StepLabel { word: string; tone: Tone }

/** The badge of a result, the same in the step list and in Results. */
export const OUTCOME: Record<CheckRun['outcome'], StepLabel> = {
  recorded: { word: 'Done', tone: 'ok' }, failed: { word: 'Failed', tone: 'err' }, interrupted: { word: 'Interrupted', tone: 'err' },
  incomplete: { word: 'Incomplete', tone: 'warn' }, stopped: { word: 'Stopped', tone: 'neutral' }, running: { word: 'Running', tone: 'run' },
};

/**
 * What one run says about a row of the step list: its label, null when the run reached the row but holds no result for
 * it that is sure to be true, or undefined when the run never reached it.
 */
function said(run: CheckRun, row: string): StepLabel | null | undefined {
  // The step running now shows Running; each step the run saved a result for shows that result.
  if (run.outcome === 'running' && (run.part === row || run.current === row)) return OUTCOME.running;
  // A run of one step (or of All steps, on its own row) shows its outcome; a step that did its part in a run left
  // incomplete by what no step measured still shows Done.
  if (run.part === row) return OUTCOME[run.steps?.[row] ?? run.outcome];
  if (row === 'all' || run.part !== 'all') return undefined;
  const own = run.steps?.[row];
  if (own) return OUTCOME[own];
  // A step the run reached but holds no result for (a run saved before steps kept their own, or a finding any step could
  // own) shows none, rather than one that could be false.
  return run.completed.includes(row) || run.current === row ? null : undefined;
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
    for (const run of runs) {
      const label = said(run, row);
      if (label !== undefined) return label ? [[row, label] as const] : [];
    }
    return [];
  }));
}
