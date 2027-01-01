// An Update restart belongs to its original server. Pages observe it and only POST on an explicit restart action.
import { waitForRestart } from '../shell/restart-wait.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { beginAway, endAway, showUpdateRestart, watchRestart } from '../shell/panel-away.js';

export function observeUpdateActivation(doc, origin, reload) {
  const id = 'update-activation';
  const storageKey = 'panel.updateActivationLater';
  let current = null, completed = null, instanceId = null, shown = '', notice, following = false, disposed = false, recovery = null;
  const expected = () => current ?? completed;
  const closeNotice = () => { notice?.close(true); notice = undefined; };
  const remember = key => { try { doc.defaultView.sessionStorage.setItem(storageKey, key); } catch {} };
  const dismissed = key => { try { return doc.defaultView.sessionStorage.getItem(storageKey) === key; } catch { return false; } };
  const show = options => { closeNotice(); notice = toast({ id, tone: 'info', ...options }, doc); };
  const probe = () => fetch(new URL('/api/ping', origin), { cache: 'no-store', signal: AbortSignal.timeout(2000) })
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const panelId = ping => ping?.app === 'ds-control-panel' && typeof ping.instanceId === 'string' ? ping.instanceId : null;
  // The page holds its reads of the panel while the restart is coming (apps/loading.js heldForUpdate): it is told when the
  // restart waits for a running app or failed, so it reads that panel again meanwhile, and when the restart goes ahead.
  const tell = phase => { try { doc.dispatchEvent(new doc.defaultView.CustomEvent('ds-update-restart', { detail: { phase } })); } catch {} };

  const renderRecovery = (ping, repaint = false) => {
    if (!recovery || disposed) return;
    const { state, detail } = recovery;
    const instance = panelId(ping);
    if (instance && instance !== state.instanceId) { recovery = null; void follow(state, true); return; }
    const reachable = instance === state.instanceId;
    if (!repaint && recovery.reachable === reachable) return;
    recovery.reachable = reachable;
    if (recovery.code === 'rebuild-required' && reachable) {
      show({ title: 'Rebuild needed', message: 'Components changed. Rebuild, then restart.', tone: 'err', timeoutMs: 0,
        action: { label: 'Rebuild', sendsToPanel: true, onClick: () => { void import('./rebuild-dialog.ts').then(({ rebuildHostInPlace }) => rebuildHostInPlace(origin)); } } });
      return;
    }
    const instruction = reachable ? 'Choose Restart to try again.' : 'Relaunch the panel using the same shortcut or command, then reload this tab.';
    show({ title: 'The panel did not restart', message: `${instruction}${detail ? ` ${detail}` : ''}`, timeoutMs: 0,
      action: reachable ? { label: 'Restart', onClick: () => void retryRecovery() }
        : { label: 'Check again', onClick: () => void checkRecovery(true) } });
  };
  const checkRecovery = async (repaint = false) => {
    const failed = recovery, ping = await probe();
    if (failed === recovery) renderRecovery(ping, repaint);
  };

  const retryRecovery = async () => {
    const failed = recovery, ping = await probe();
    if (!failed || failed !== recovery || disposed) return;
    const { state } = failed;
    if (panelId(ping) !== state.instanceId) { renderRecovery(ping, true); return; }
    try {
      const response = await fetch(new URL('/api/restart', origin), { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: false, ifIdle: true, retryUpdateActivation: true, expectedInstanceId: state.instanceId }), signal: AbortSignal.timeout(5000) });
      if (failed !== recovery || disposed) return;
      if (response.status === 409) {
        failed.detail = (await response.json().catch(() => null))?.error || 'Wait for the panel to be idle.';
        await checkRecovery(true);
        return;
      }
      // A server already closing can lose its response; observe without sending another request.
    } catch { /* Wait for the replacement below. */ }
    if (failed !== recovery || disposed) return;
    recovery = null; void follow(state);
  };

  const follow = async (state, replaced = false) => {
    if (disposed || following || doc.xrbPanelRestarting) return;
    const release = watchRestart(doc);
    if (!release) return;
    following = true;
    tell('restarting');
    try {
      closeNotice();
      const away = () => { if (!disposed) beginAway(doc); };
      const transfer = event => { if (event.detail?.instanceId === state.instanceId) away(); };
      if (state.restartPreparing) showUpdateRestart(doc, true);
      if (state.restarting || replaced) away();
      doc.addEventListener('ds-restart-transfer', transfer);
      let result;
      try {
        result = await waitForRestart(origin, state, { onAway: away, onWarmPreparing: () => { if (!disposed) showUpdateRestart(doc, true); }, update: true });
        if (disposed) return;
        if (result.state === 'ready') {
          instanceId = panelId(result.ping);
          if (await reload(result.ping) === 'resumed') { current = completed = null; following = false; shown = ''; }
          return;
        }
      } catch (error) {
        result = { message: error instanceof Error ? error.message : String(error) };
      } finally { doc.removeEventListener('ds-restart-transfer', transfer); }
      current = completed = null; following = false;
      showUpdateRestart(doc, false);
      endAway(doc);
      recovery = { state, code: result.code, detail: result.message.replace('Choose Restart to try again.', '').trim() };
      tell('failed');
      release();
      await checkRecovery();
    } finally { release(); }
  };

  const confirm = async state => {
    try {
      const response = await fetch(new URL('/api/restart', origin), { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: true, expectedInstanceId: state.instanceId, expectedRun: state.appRun }), signal: AbortSignal.timeout(5000) });
      if (response.ok) { void follow(state); return; }
      if (response.status === 409) {
        show({ title: 'Restart still pending', message: 'The app or panel work changed. The panel will restart when idle.' });
        return;
      }
      // A closing instance can lose its response; observe its replacement rather than sending another POST.
      void follow(state);
    } catch { void follow(state); }
  };

  const observe = state => {
    if (disposed || !state?.instanceId || following || recovery) return;
    if (current && current.instanceId !== state.instanceId) { void follow(current, true); return; }
    if (current && current.jobId > state.jobId) return;
    current = state;
    if (state.restarting || state.restartPreparing || state.restartFailure) { void follow(state); return; }
    if (Number.isSafeInteger(state.appRun)) tell('waits');
    const key = `${state.instanceId}:${state.jobId}`, noticeKey = `${key}:${state.appRun ?? 'idle'}`;
    if (shown === noticeKey) return;
    shown = noticeKey;
    if (!Number.isSafeInteger(state.appRun) || dismissed(key)) { closeNotice(); return; }
    show({ title: 'Update installed', message: 'Restarts after the app stops. Restart now stops the app.', timeoutMs: 0,
      action: { label: 'Restart now', onClick: () => { remember(key); void confirm(state); } },
      onDismiss: () => remember(key) });
  };

  return {
    observe,
    completed(jobId) {
      // A completed restart-requiring job is also evidence of activation if the update-activation event was lost.
      if (instanceId && (!completed || completed.jobId < jobId) && !following && !recovery) completed = { instanceId, jobId };
    },
    ping(ping) {
      if (following) return;
      const previous = expected(), instance = panelId(ping);
      if (instance) instanceId = instance;
      if (recovery) renderRecovery(ping);
      else if (previous && instance && instance !== previous.instanceId) void follow(previous, true);
      else observe(ping?.updateActivation);
    },
    lost() {
      if (recovery) { renderRecovery(null); return true; }
      const previous = expected();
      if (previous) { void follow(previous); return true; }
      return false;
    },
    dispose() { disposed = true; closeNotice(); },
  };
}
