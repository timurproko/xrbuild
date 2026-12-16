// An Update restart belongs to its original server. Pages observe it and only POST on explicit app-stop confirmation.
import { waitForRestart } from './restart-wait.js';
import { toast } from './toast.js';

export function observeUpdateActivation(doc, origin, reload) {
  const id = 'update-activation';
  const storageKey = 'panel.updateActivationLater';
  let current = null, shown = '', notice, following = false, disposed = false;
  const closeNotice = () => { notice?.close(true); notice = undefined; };
  const remember = key => { try { doc.defaultView.sessionStorage.setItem(storageKey, key); } catch {} };
  const dismissed = key => { try { return doc.defaultView.sessionStorage.getItem(storageKey) === key; } catch { return false; } };
  const show = options => { closeNotice(); notice = toast({ id, tone: 'info', ...options }, doc); };

  const follow = async state => {
    if (disposed || following || doc.xrbPanelRestarting) return;
    following = true;
    doc.xrbPanelRestarting = true; doc.xrbStatusBar?.syncBlocked();
    show({ title: `${state.message} Restarting…`, message: 'This page will reload when the panel is ready.', timeoutMs: 0 });
    const result = await waitForRestart(origin, state);
    if (disposed) return;
    if (result.state === 'ready') { reload(); return; }
    current = null; following = false;
    doc.xrbPanelRestarting = false; doc.xrbStatusBar?.syncBlocked();
    show({ title: 'The panel did not restart', message: result.message.replace('Close this dialog and choose Restart to try again.', 'If the panel is still running, choose Restart to try again.') });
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
    if (disposed || !state?.instanceId || following) return;
    if (current && current.instanceId !== state.instanceId) { void follow(current); return; }
    if (current && current.jobId > state.jobId) return;
    current = state;
    if (state.restarting) { void follow(state); return; }
    const key = `${state.instanceId}:${state.jobId}`, noticeKey = `${key}:${state.appRun ?? 'idle'}`;
    if (shown === noticeKey) return;
    shown = noticeKey;
    if (!Number.isSafeInteger(state.appRun) || dismissed(key)) { closeNotice(); return; }
    show({ title: 'Update installed', message: 'Restarts after the app stops. Restart now stops the app.', timeoutMs: 0,
      actions: [{ label: 'Restart now', onClick: () => { remember(key); void confirm(state); } },
        { label: 'Later', onClick: () => remember(key) }] });
  };

  return {
    observe,
    ping(ping) {
      if (current && ping?.instanceId && ping.instanceId !== current.instanceId) void follow(current);
      else observe(ping?.updateActivation);
    },
    lost() { if (current) { void follow(current); return true; } return false; },
    dispose() { disposed = true; closeNotice(); },
  };
}
