import { handsLog, clearHandsLog } from './hands-log.js';
import { isPanelUnavailable } from './navigation.js';
import { toast, closeToast } from './toast.js';
import { setRunButtonLabel, setPauseButton, setRunStatus, lifecycleStatusLabel } from './design-system.js';
const key = source => source ? `${source.owner}/${source.id}` : '';
/** Only acquisition controls: no source writes, status paragraphs, recorder or adjustment editor. */
export function mountHandsLiveControls({ session, view, load, provider = document.getElementById('hands-provider'), onTracking = () => {} }) {
  const root = document.getElementById('hands-session-actions') ?? document.createElement('div');
  root.id = 'hands-session-actions'; root.className = 'hands-session-actions'; root.hidden = false;
  // Adopt the page's Start and status (shown disabled before this loads) so nothing appears or disappears.
  const button = document.getElementById('hands-start-stop') ?? document.createElement('button'), state = document.getElementById('hands-live-state') ?? document.createElement('span'), diagnostic = document.getElementById('hands-log') ?? document.createElement('small');
  diagnostic.id ||= 'hands-live-diagnostic'; diagnostic.hidden = true;
  button.type = 'button'; button.id = 'hands-start-stop'; button.className = 'xrb-run-button'; state.id = 'hands-live-state'; state.className = 'xrb-run-status'; state.setAttribute('role', 'status');
  // Start/Stop and its status form the header's run control; diagnostics stay beside the provider.
  const pause = document.getElementById('hands-pause') ?? document.createElement('button'); pause.type = 'button'; pause.id = 'hands-pause'; pause.dataset.runPause = '';
  root.replaceChildren(button, pause, state); if (!root.isConnected) (provider.closest('label') ?? provider).before(root);
  if (!diagnostic.isConnected) (provider.closest('label') ?? provider).before(diagnostic);
  // Diagnostics and reasons become timestamped lines in the Log tab (newest last, bounded), never repeated back to back.
  // Diagnostics and reasons become rows in the Log tab through the shared Hands log.
  const append = (text, options = {}) => handsLog(text, { ...options, target: diagnostic });
  const logEvent = text => append(text);
  const log = (text, level = 'warn') => append(text, { source: 'session', level });
  document.getElementById('hands-log-clear')?.addEventListener('click', () => clearHandsLog(diagnostic));
  // Start and Stop share one width, the size of Reset, so the toolbar never shifts between them.
  const lockWidth = () => { if (!button.isConnected || button.style.minWidth) return; const current = button.textContent; let widest = 0;
    for (const label of ['Start', 'Stop']) { setRunButtonLabel(button, label); widest = Math.max(widest, button.getBoundingClientRect().width); }
    widest = Math.max(widest, document.getElementById('hands-view-reset')?.getBoundingClientRect().width ?? 0);
    setRunButtonLabel(button, current); if (widest) button.style.minWidth = `${widest}px`; };
  provider.title = 'Provider changes are saved for the next Start or app launch; the active session is not switched.';
  let status = { phase: 'not-started' }, data = null, supported = true, starting = false, stopping = false, closed = false, polling = false, generation = 0, lastDiagnostic = '', blockedReason = '';
  const rates = document.getElementById('hands-tracking-fps');
  // Synthetic hands' clip: shown only for that provider, remembered per browser; a change restarts a running session.
  const animation = document.getElementById('hands-animation') ?? document.createElement('select'), animationField = document.getElementById('hands-animation-field');
  try { const saved = localStorage.getItem('xrb.hands.syntheticAnimation'); if (saved && [...animation.options].some(o => o.value === saved)) animation.value = saved; } catch { /* storage unavailable */ }
  const showAnimation = () => { if (animationField) animationField.hidden = provider.value !== 'core/simulated'; };
  function render() {
    if (closed) return;
    lockWidth();
    const active = session.active || starting, phase = status.phase;
    document.body.dataset.handsSession = active ? 'live' : '';
    lastDiagnostic = status.diagnostic || lastDiagnostic;
    logLifecycle(phase);
    const failing = ['failed', 'occupied', 'cleanup'].includes(status.phase) && status.reason;
    log(failing ? status.reason : lastDiagnostic, status.phase === 'failed' ? 'err' : 'warn');
    const source = data?.providers?.find(p => key(p) === provider.value);
    const unavailable = !supported ? 'Standalone Hands currently supports Windows x64 only.' : !view?.profile ? 'Wait for the shared SDK view and valid profile.' : !source ? 'Choose an available skeleton provider.' : source.transport !== 'native' ? 'WebXR requires its explicit app XR session.' : !source.available ? source.reason : '';
    const cleanupPending = session.blocked || status.cleanupPending;
    const stoppingNow = stopping || session.stopping || phase === 'stopping';
    const buttonLabel = cleanupPending && !stopping ? 'Retry cleanup' : stoppingNow ? 'Stop' : active ? 'Stop' : status.takeoverAvailable ? 'Take over' : 'Start';
    if (button.textContent !== buttonLabel || !button.classList.contains('xrb-run-button')) setRunButtonLabel(button, buttonLabel);
    // Start stays clickable when only the provider is missing or unavailable; a click explains why instead.
    button.disabled = !!data?.runtime || stopping || !cleanupPending && (stoppingNow || !active && (!data || !view?.profile || phase === 'occupied' && !status.takeoverAvailable || !!view?.replaying));
    animation.disabled = !!data?.runtime;
    blockedReason = !active && !cleanupPending ? unavailable : '';
    if (!blockedReason) closeToast('hands-start-blocked');
    // The header is the run's lifecycle; how tracking is going (waiting, no hands, stalled, dropped) shows in Display.
    const TRACKING = { waiting: ['Waiting', 'busy'], running: ['Running', 'ok'], 'no-hands': ['No hands', 'neutral'], stalled: ['Stalled', 'busy'], rejected: ['Dropped', 'busy'], paused: ['Paused', 'busy'] };
    const tracking = active && !stoppingNow ? TRACKING[phase] : null;
    onTracking(tracking ? { text: tracking[0], tone: tracking[1] } : null);
    let label = lifecycleStatusLabel(tracking ? (phase === 'paused' ? 'paused' : 'running') : phase);
    const running = active && status.source && key(status.source) !== provider.value ? status.source.label : '';
    setRunStatus(state, label, running);
    setPauseButton(pause, { paused: !!session.paused, enabled: session.active && !stoppingNow && !cleanupPending });
    const fps = Number.isFinite(status.trackingFps) && ['running', 'no-hands'].includes(phase) ? status.trackingFps.toFixed(1) : '—';
    if (rates.textContent !== fps) rates.textContent = fps;
    globalThis.xrbRateTone?.(rates, fps, 45, 25);
    // One short fact per line (the tooltip keeps line breaks), so it reads at a glance.
    rates.parentElement.dataset.tooltip = fps === '—' ? 'Hand tracking\nNo live frames' : `Hand tracking\nAge ${status.frameAgeMs?.toFixed(1)} ± ${status.uncertaintyMs?.toFixed(1)} ms\nGaps ${status.dropped ?? 0}\nProvider ${status.reportedHz ?? '—'} Hz`;
  }
  // Why Start cannot run right now. Start stays clickable; a click shows the reason as a toast with Open Setup, which
  // closes by itself once Start can run.
  function explainBlocked() {
    const setup = document.querySelector('.hands-adjustment-tabs [data-tab="setup"]');
    toast({ id: 'hands-start-blocked', title: "Hands can't start", message: blockedReason, tone: 'warn', timeoutMs: 0,
      actions: setup ? [{ label: 'Open Setup', onClick: () => setup.click() }] : [] });
  }
  // Provider lifecycle in the Log: one line per start, start confirmation and stop, not per running/no-hands flip.
  const LIVE = ['waiting', 'running', 'no-hands', 'rejected', 'stalled', 'paused'];
  let lastPhase = 'not-started';
  function logLifecycle(phase) {
    if (phase === lastPhase) return;
    const name = status.source?.label ?? provider.selectedOptions?.[0]?.textContent ?? 'Provider', was = lastPhase; lastPhase = phase;
    if (phase === 'starting') logEvent(`Starting ${name}…`);
    else if (LIVE.includes(phase) && !LIVE.includes(was)) logEvent(`${name} started`);
    else if (phase === 'stopping') logEvent(`Stopping ${name}…`);
    else if (['stopped', 'not-started'].includes(phase) && (LIVE.includes(was) || was === 'stopping' || was === 'starting')) logEvent(`${name} stopped`);
  }
  function update(next) { status = next.phase === 'retired' ? { ...next, phase: next.reason ? 'failed' : 'stopping' } : next; render(); }
  const unsubscribe = session.subscribeLifecycle(update);
  const changed = () => render(); provider.addEventListener('change', changed);
  const click = async () => {
    if (blockedReason) { explainBlocked(); return; }
    if (status.cleanupPending && !session.active && !session.blocked) {
      generation++; stopping = true; render();
      try { update(await session.recover(status.sessionId)); } catch (error) { update({ ...status, phase: 'failed', reason: error.message, cleanupPending: true }); }
      finally { stopping = false; render(); }
      return;
    }
    if (starting || session.active || session.blocked) {
      generation++;
      stopping = true; starting = false; update({ phase: 'stopping', source: status.source });
      try { await session.stop(); } catch (error) { update({ phase: 'failed', reason: error.message }); }
      finally { stopping = false; if (status.phase === 'stopping' && !session.active && !session.stopping) update({ phase: 'stopped' }); else render(); }
      return;
    }
    const own = ++generation, takeoverSessionId = status.takeoverAvailable ? status.sessionId : undefined;
    starting = true; update({ phase: 'starting' });
    try {
      data = await load();
      if (closed || own !== generation) return;
      // Works with both reviewed source Save and immediate autosave: never starts a stale picker draft.
      if (key(data.selected) !== provider.value) throw new Error('Wait for the provider choice to save before Start.');
      if (!data.selected) throw new Error('Choose a saved provider before Start.');
      const synthetic = key(data.selected) === 'core/simulated' ? { animation: animation.value || 'still' } : {};
      await session.start({ presetId: data.presetId, provider: data.selected, revision: data.revision, registryRevision: data.registryRevision, ...synthetic, ...(takeoverSessionId ? { takeoverSessionId } : {}) });
    } catch (error) { if (!closed && own === generation) update({ phase: 'failed', reason: error.message }); }
    finally { if (own === generation) { starting = false; render(); } }
  };
  button.addEventListener('click', click);
  const animationChanged = async () => {
    try { localStorage.setItem('xrb.hands.syntheticAnimation', animation.value); } catch { /* storage unavailable */ }
    if (!session.active || status.source && key(status.source) !== 'core/simulated' || stopping || starting) return;
    await click(); if (!session.active && !closed) await click();
  };
  animation.addEventListener('change', animationChanged);
  provider.addEventListener('change', showAnimation); showAnimation();
  const togglePause = () => { if (!pause.disabled && session.active) { session.setPaused(!session.paused); render(); } };
  pause.addEventListener('click', togglePause);
  const poll = async () => {
    if (closed || polling || starting || stopping || session.active) return; polling = true; const own = generation;
    try {
      const [current, saved] = await Promise.all([session.status(), load()]);
      if (closed || own !== generation || starting || stopping || session.active) return;
      data = saved; supported = current.supported !== false;
      update(current.busy ? current.owns || current.cleanupPending
        ? { ...current, phase: 'cleanup', cleanupPending: true, reason: current.reason || 'Previous owned Hands acquisition is draining; retry cleanup before Start.' }
        : { ...current, phase: 'occupied', reason: current.reason || 'Another live Hands page owns acquisition. Take over stops it before starting here.' }
        : current.owns ? current : { phase: 'not-started', diagnostic: current.diagnostic });
    } catch (error) { if (!closed && own === generation && !starting && !session.active && !isPanelUnavailable(error)) update({ phase: 'failed', reason: error.message }); }
    finally { polling = false; }
  };
  const timer = setInterval(() => { if (session.active) render(); else void poll(); }, 1000);
  render(); void poll();
  return { update, dispose() { closed = true; generation++; clearInterval(timer); closeToast('hands-start-blocked'); unsubscribe(); provider.removeEventListener('change', changed); button.removeEventListener('click', click); pause.removeEventListener('click', togglePause); animation.removeEventListener('change', animationChanged); provider.removeEventListener('change', showAnimation); root.remove(); } };
}
