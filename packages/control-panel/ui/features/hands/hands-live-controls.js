import { whenShown } from '../../shared/prerender.js';
import { handsActivity } from './hands-activity.js';
import { IDLE_RATE, headerRateText } from '../apps/header-rates.js';
import { isPanelUnavailable } from '../shell/navigation.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { setRunButtonLabel, setPauseButton, lifecycleStatusLabel } from '../../design-system/design-system.js';
import { setHeaderRunStatus as setRunStatus } from '../shell/run-status.js';
import { setRunControlTarget } from '../../shared/models/run-control-target.js';
const key = source => source ? `${source.owner}/${source.id}` : '';
/** Only acquisition controls: no source writes, status paragraphs, recorder or adjustment editor. */
/**
 * `page` is how the controls reach the Hands page's model: `animationValues`, the clips the field offers; `patchAnimation(patch)`,
 * the clip field's visibility, value and lock; `openSetup()`, the Setup tab. Without a page (a bare fixture) they do nothing.
 */
export function mountHandsLiveControls({ session, view, load, provider = document.getElementById('hands-provider'), onTracking = () => {}, page = {} }) {
  const root = document.getElementById('hands-session-actions') ?? document.createElement('div');
  root.id = 'hands-session-actions'; root.className = 'hands-session-actions'; root.hidden = false;
  // Adopt the page's Start and status (shown disabled before this loads) so nothing appears or disappears.
  const button = document.getElementById('hands-start-stop') ?? document.createElement('button'), state = document.getElementById('hands-live-state') ?? document.createElement('span');
  button.type = 'button'; button.id = 'hands-start-stop'; button.className = 'xrb-run-button'; state.id = 'hands-live-state'; state.className = 'xrb-run-status'; state.setAttribute('role', 'status');
  // Start/Stop and its status form the header's run control.
  const pause = document.getElementById('hands-pause') ?? document.createElement('button'); pause.type = 'button'; pause.id = 'hands-pause'; pause.dataset.runPause = '';
  root.replaceChildren(button, pause, state); if (!root.isConnected) (provider.closest('label') ?? provider).before(root);
  root.dataset.panelRunControl = '';
  document.dispatchEvent(new CustomEvent('xrb-run-control-mounted'));
  // The session's start, running provider, diagnostics and stop reasons are recorded by the panel for the console's
  // Logs (source Hands). Only what this page alone learns is sent from here: another page owning acquisition, or
  // cleanup that is still pending.
  const log = (text, level = 'warn') => handsActivity(text, { subject: 'Session', level });
  // Start and Stop share one width, the size of Reset, so the toolbar never shifts between them.
  const lockWidth = () => { if (!button.isConnected || button.style.minWidth) return; const current = button.textContent; let widest = 0;
    for (const label of ['Start', 'Stop']) { setRunButtonLabel(button, label); widest = Math.max(widest, button.getBoundingClientRect().width); }
    widest = Math.max(widest, document.getElementById('hands-view-reset')?.getBoundingClientRect().width ?? 0);
    setRunButtonLabel(button, current); if (widest) button.style.minWidth = `${widest}px`; };
  let status = { phase: 'not-started' }, data = null, supported = true, starting = false, stopping = false, closed = false, polling = false, generation = 0, blockedReason = '', pausing = false;
  const rates = document.getElementById('hands-tracking-fps');
  // Synthetic hands' clip: shown only for that provider, remembered per browser; a change restarts a running session.
  const animation = document.getElementById('hands-animation') ?? document.createElement('input');
  const patchAnimation = patch => page.patchAnimation?.(patch);
  try { const saved = localStorage.getItem('xrb.hands.syntheticAnimation'); if (saved && page.animationValues?.includes(saved)) { animation.value = saved; patchAnimation({ value: saved }); } } catch { /* storage unavailable */ }
  const showAnimation = () => patchAnimation({ visible: provider.value === 'core/simulated' });
  function render() {
    if (closed) return;
    lockWidth();
    const active = session.active || starting, phase = status.phase;
    document.body.dataset.handsSession = active ? 'live' : '';
    if (['occupied', 'cleanup'].includes(phase) && status.reason) log(status.reason);
    const source = data?.providers?.find(p => key(p) === provider.value);
    const unavailable = !supported ? 'Standalone Hands currently supports Windows x64 only.' : !view?.profile ? 'Wait for the shared SDK view and valid profile.' : !source ? 'Choose an available skeleton provider.' : source.transport !== 'native' ? 'WebXR requires its explicit app XR session.' : !source.available ? source.reason : '';
    const cleanupPending = session.blocked || status.cleanupPending;
    const stoppingNow = stopping || session.stopping || phase === 'stopping';
    const buttonLabel = cleanupPending && !stopping ? 'Retry cleanup' : stoppingNow ? 'Stop' : active ? 'Stop' : status.takeoverAvailable ? 'Take over' : 'Start';
    if (button.textContent !== buttonLabel || !button.classList.contains('xrb-run-button')) setRunButtonLabel(button, buttonLabel);
    // Start stays clickable when only the provider is missing or unavailable; a click explains why instead.
    button.disabled = !!data?.runtime || stopping || !cleanupPending && (stoppingNow || !active && (!data || !view?.profile || phase === 'occupied' && !status.takeoverAvailable || !!view?.replaying));
    patchAnimation({ disabled: !!data?.runtime });
    blockedReason = !active && !cleanupPending ? unavailable : '';
    if (!blockedReason) closeToast('hands-start-blocked');
    // The header is the run's lifecycle; how tracking is going (waiting, no hands, stalled, dropped) shows in Display.
    const TRACKING = { waiting: ['Waiting', 'busy'], running: ['Running', 'ok'], 'no-hands': ['No hands', 'neutral'], stalled: ['Stalled', 'busy'], rejected: ['Dropped', 'busy'], replay: ['Recorded input', 'neutral'], paused: ['Paused', 'busy'] };
    const tracking = active && !stoppingNow ? TRACKING[phase] : null;
    onTracking(tracking ? { text: tracking[0], tone: tracking[1] } : null);
    let label = lifecycleStatusLabel(tracking ? (phase === 'paused' ? 'paused' : 'running') : phase);
    const running = active && status.source && key(status.source) !== provider.value ? status.source.label : '';
    setRunControlTarget(root, status.sessionId ? `hands:${status.sessionId}` : null, session.active && !stoppingNow && !cleanupPending);
    setRunStatus(state, label, running);
    setPauseButton(pause, { paused: !!session.paused, enabled: session.active && !stoppingNow && !cleanupPending && !pausing });
    const fps = Number.isFinite(status.trackingFps) && ['running', 'no-hands'].includes(phase) ? headerRateText(status.trackingFps) : IDLE_RATE;
    if (rates.textContent !== fps) rates.textContent = fps;
    globalThis.xrbRateTone?.(rates, fps, 45, 25);
    // One short fact per line (the tooltip keeps line breaks), so it reads at a glance.
    rates.parentElement.dataset.tooltip = fps === IDLE_RATE ? 'Hand tracking\nNo live frames' : `Hand tracking\nAge ${status.frameAgeMs?.toFixed(1)} ± ${status.uncertaintyMs?.toFixed(1)} ms\nGaps ${status.dropped ?? 0}\nProvider ${status.reportedHz ?? '—'} fps`;
  }
  // Why Start cannot run right now. Start stays clickable; a click shows the reason as a toast with Open Setup, which
  // closes by itself once Start can run.
  function explainBlocked() {
    toast({ id: 'hands-start-blocked', title: "Hands can't start", message: blockedReason, tone: 'warn', timeoutMs: 0,
      actions: [{ label: 'Open Setup', onClick: () => page.openSetup?.() }] });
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
  const togglePause = async () => {
    if(pause.disabled||!session.active||pausing)return;pausing=true;render();
    try{await session.setPaused(!session.paused);}catch(error){toast({id:'hands-pause-error',title:'Hands',message:error.message,tone:'err'});}
    finally{pausing=false;render();}
  };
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
  // A page loaded out of sight asks the session routes (which register this page as a Hands page) once shown.
  render(); void whenShown().then(poll);
  return { update, dispose() { closed = true; generation++; clearInterval(timer); closeToast('hands-start-blocked'); unsubscribe(); provider.removeEventListener('change', changed); button.removeEventListener('click', click); pause.removeEventListener('click', togglePause); animation.removeEventListener('change', animationChanged); provider.removeEventListener('change', showAnimation); root.remove(); } };
}
