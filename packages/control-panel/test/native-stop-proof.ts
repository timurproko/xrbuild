import { AsyncLocalStorage } from 'node:async_hooks';

// What an orderly Desktop Stop must show: the host still running when the explicit Stop was sent, the reply, the launch's own exit and the close request the runner sent to this host during that Stop (kills recorded earlier are not passed in).
export interface StopEvidence { status: number; idle: boolean; last: { exitCode?: number | null; forced?: boolean } | null | undefined; kills: Array<{ pid: number; force: boolean }>; pid: number; runningBefore: boolean }

export function orderlyStopProblems(e: StopEvidence): string[] {
  const problems: string[] = [];
  if (!e.runningBefore) problems.push('the host was no longer running when Stop was sent (an automatic close or its own exit came first)');
  if (e.status !== 200) problems.push(`Stop answered ${e.status}`);
  if (!e.idle) problems.push('the runner is not idle after Stop');
  const mine = e.kills.filter(k => k.pid === e.pid);
  if (!mine.some(k => !k.force)) problems.push('Stop sent no gentle close to this host (it may have exited on its own before Stop)');
  if (mine.some(k => k.force)) problems.push('Stop ended this host by force');
  if (e.last?.exitCode !== 0) problems.push(`this launch did not exit 0: ${e.last?.exitCode}`);
  if (e.last?.forced !== false) problems.push('this launch reports a forced exit');
  return problems;
}

/** Records close requests only from calls made inside `within`, so a close started by anything else (the runner's own Stop after a load error, say) is never counted for the explicit Stop. */
export function scopedCloseRecorder() {
  const scope = new AsyncLocalStorage<true>(), kills: Array<{ pid: number; force: boolean }> = [];
  return {
    kills,
    record: (pid: number, force: boolean) => { if (scope.getStore()) kills.push({ pid, force }); },
    within: <T>(run: () => Promise<T>): Promise<T> => scope.run(true, run),
  };
}

/** Wires a recorder into a panel the way the native fixture does: close requests at the runner's kill port count only inside the panel's own shutdown of the explicit Stop. Returns the recorded list. */
export function wireScopedCloseRecorder(panel: any) {
  const { kills, record, within } = scopedCloseRecorder(), realKill = panel.runner.kill, realShutDown = panel.shutDownRun.bind(panel);
  panel.runner.kill = (pid: number, force: boolean, ...rest: unknown[]) => { record(pid, force); return realKill(pid, force, ...rest); };
  panel.shutDownRun = (...args: unknown[]) => within(() => realShutDown(...args));
  return kills;
}
