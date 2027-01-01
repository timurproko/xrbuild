import { appRunStatusLabel } from '../apps/app-run-header.js';
import { runDotPhase } from '../shell/run-status.js';
import type { CheckRun } from '../../shared/models/debug-tests.ts';

/**
 * The word the header shows for a running test and the dot in its window's corner, from the panel's own app run through the
 * words and dot the Apps page uses: Launching while the test prepares or opens its app (each time it opens one), Running
 * while it runs, Stopping until the stop has finished. The dot stays amber while the test waits for the person or is blocked.
 */
export function testStatus(run: Pick<CheckRun, 'appRun' | 'stopping' | 'current' | 'prompt'>): { label: string; dot: string } {
  const app = run.appRun && run.appRun.phase !== 'idle' ? run.appRun : null;
  const label = run.stopping ? 'Stopping' : app ? appRunStatusLabel(app) : run.current === null ? 'Launching' : 'Running';
  return { label, dot: run.prompt ? 'paused' : runDotPhase(label) };
}
