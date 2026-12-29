// A responsive snapshot preparer is startup progress, not a missing replacement server.
export function isReplacementPanel(previous, ping) {
  if (ping?.app !== 'ds-control-panel') return false;
  const before = typeof previous?.instanceId === 'string' ? previous.instanceId : '';
  if (before) return typeof ping.instanceId === 'string' && ping.instanceId !== before;
  return Number.isInteger(previous?.pid) && Number.isInteger(ping.pid) && ping.pid !== previous.pid;
}

export async function waitForRestart(origin, previous, { onPreparing = () => {}, now = Date.now,
  pause = ms => new Promise(resolve => setTimeout(resolve, ms)), unavailableMs = 30_000, discoveryGraceMs = 10_000,
  read: customRead, preparing: seen = false, onAway = () => {}, onWarmPreparing = () => {}, update = false } = {}) {
  const read = customRead ?? (async route => {
    try {
      const response = await fetch(new URL(route, origin), { cache: 'no-store', signal: AbortSignal.timeout(2000) });
      return response.ok ? await response.json() : null;
    } catch { return null; }
  });
  let lastPreparing = now(), preparerSeen = !!seen, answeredAt = 0;
  // A replacement that answers has returned. How long its first discovery takes is not a reason to call the restart failed,
  // so after a short grace the page swaps anyway and shows its own loading.
  const settled = ping => {
    // The replacement is reachable, but reads during its Update job can still use the old plugin generation.
    if (update && ping.finishingUpdatePlugins === true) { lastPreparing = now(); answeredAt = 0; return false; }
    if (ping.ready !== false) return true;
    answeredAt ||= now();
    return now() - answeredAt >= discoveryGraceMs;
  };
  while (now() - lastPreparing < unavailableMs || answeredAt && now() - answeredAt < discoveryGraceMs) {
    await pause(250);
    const ping = await read('/api/ping');
    if (ping?.app === 'ds-control-panel' && ping.instanceId === previous?.instanceId && typeof ping.restartFailure === 'string' && ping.restartFailure)
      return { state: 'failed', message: ping.restartFailure, code: ping.restartFailureCode };
    // A fresh panel that has not finished its first plugin discovery is not ready: swapping now would show a page waiting on it.
    // An answer without the field comes from a panel that predates it and is ready as soon as it answers.
    if (isReplacementPanel(previous, ping)) { onAway(); if (!settled(ping)) continue; return { state: 'ready', ping }; }
    // Once the preparer has answered on this port the old server is gone: the next panel that answers is the fresh one.
    if (preparerSeen && ping?.app === 'ds-control-panel' && typeof ping.instanceId === 'string' && ping.instanceId) { onAway(); if (!settled(ping)) continue; return { state: 'ready', ping }; }
    if (ping?.app === 'ds-control-panel') {
      if (ping.instanceId === previous?.instanceId) {
        if (ping.restartPreparing) { lastPreparing = now(); onWarmPreparing(); }
        if (ping.restarting) onAway();
      }
      continue;
    }
    const preparing = await read('/api/preparing');
    if (preparing?.preparing !== true) continue;
    if (typeof preparing.failed === 'string' && preparing.failed)
      return { state: 'failed', message: preparing.failed };
    lastPreparing = now(); preparerSeen = true;
    onPreparing(preparing);
  }
  return { state: 'failed', message: 'The panel did not return after restart. Choose Restart to try again.' };
}
