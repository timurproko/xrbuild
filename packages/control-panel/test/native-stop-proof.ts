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
