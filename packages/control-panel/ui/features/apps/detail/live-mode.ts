import { state, projectUrl } from '../core.js';
import { api } from '../api.js';
import { redrawSettingsCard } from '../run-params/settings-card.js';
import { headsetStatus, watchHeadset } from '../headset-link.ts';

type Mode = 'mr' | 'vr';
type ModeReport = { mode: Mode; requestId: string; document: string };
type LiveRun = { projectId: string; startedMs: number; phase: string; platform: string; headsetStart?: boolean; headset?: { stage?: string; pageLoaded?: boolean; frameReady?: boolean; frameDocument?: string; modeAvailable?: boolean; modeUnavailableReason?: 'no-ar' | 'opt-out' | 'recovery'; vrRecovery?: boolean; enterBlocked?: boolean; mrFallback?: boolean; mode?: ModeReport } };
type RuntimeSettings = { headset?: { confirmedMode?: ModeReport; mode?: ModeReport; modeGeneration?: string } };
type Pending = { kind: 'reading' | 'probe' | 'observe' | 'request'; requestId?: string; mode?: Mode };
type Entry = { projectId: string; startedMs: number; document: string | null; confirmed: Mode | null; pending: Pending | null; warning: string | null; timer?: ReturnType<typeof setTimeout>; generation?: string; restoreMode?: Mode | null; wanted?: Mode | null; confirmedRequest?: string; lastDocument?: string; announcement?: string; readingRequest?: string | null };

const CONFIRM_MS = 5000;
let current: Entry | null = null;
let stopWatching: (() => void) | null = null;
// The same reading as the Run row's Asleep pill.
const asleep = () => !!headsetStatus()?.quest?.asleep;
const liveRun = () => state.run as LiveRun | null;

const active = (entry: Entry) => current === entry && liveRun()?.projectId === entry.projectId && liveRun()?.startedMs === entry.startedMs && liveRun()?.phase === 'running';
const redraw = () => redrawSettingsCard();

function sendProbe(entry: Entry, warning: string | null = null, supersedes?: string) {
  if (!active(entry) || !entry.document) return;
  clearTimeout(entry.timer);
  const requestId = crypto.randomUUID();
  entry.pending = { requestId, kind: 'probe' };
  entry.generation = requestId;
  entry.warning = warning;
  redraw();
  entry.timer = setTimeout(() => {
    if (!active(entry) || entry.pending?.requestId !== requestId) return;
    sendProbe(entry, 'Could not confirm Output', supersedes);
  }, CONFIRM_MS);
  void api('PUT', `${projectUrl(entry.projectId)}/runtime-settings`, { run: entry.startedMs, headset: { modeProbe: { requestId, document: entry.document, ...(supersedes ? { supersedes } : {}) } } }).catch(error => {
    if (!active(entry) || entry.pending?.requestId !== requestId) return;
    if ((error as { status?: number }).status === 409) {
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => { if (active(entry) && entry.pending?.requestId === requestId) reconcileDocument(entry); }, CONFIRM_MS);
    }
    entry.warning = 'Could not confirm Output'; redraw();
  });
}

function reconcileDocument(entry: Entry) {
  const document = entry.document, marker: Pending = { kind: 'reading' };
  entry.pending = marker;
  redraw();
  entry.timer = setTimeout(() => {
    if (!active(entry) || entry.document !== document || entry.pending !== marker) return;
    entry.warning = 'Could not confirm Output';
    reconcileDocument(entry);
  }, CONFIRM_MS);
  void api<RuntimeSettings>('GET', `${projectUrl(entry.projectId)}/runtime-settings`).then(settings => {
    if (!active(entry) || entry.document !== document || entry.pending !== marker) return;
    const headset = settings?.headset, confirmed = headset?.confirmedMode, requested = headset?.mode;
    if (!entry.restoreMode && confirmed && confirmed.document !== document && ['mr', 'vr'].includes(confirmed.mode)) entry.restoreMode = confirmed.mode;
    if (confirmed?.document === document) { entry.confirmed = confirmed.mode; entry.confirmedRequest = confirmed.requestId; }
    if (requested?.document === document && requested.requestId !== confirmed?.requestId) {
      clearTimeout(entry.timer);
      entry.generation = headset!.modeGeneration;
      entry.pending = { kind: 'observe', requestId: requested.requestId, mode: requested.mode };
      entry.timer = setTimeout(() => { if (active(entry) && entry.pending?.requestId === requested.requestId) sendProbe(entry, 'Could not confirm Output', requested.requestId); }, CONFIRM_MS * 2);
      redraw();
      return;
    }
    sendProbe(entry, entry.warning);
  }).catch(() => {
    if (!active(entry) || entry.document !== document || entry.pending !== marker) return;
    clearTimeout(entry.timer);
    entry.warning = 'Could not confirm Output';
    redraw();
    entry.timer = setTimeout(() => { if (active(entry) && entry.document === document && entry.pending === marker) reconcileDocument(entry); }, CONFIRM_MS);
  });
}

export function observeLiveMode(run: LiveRun | null) {
  if (!run || run.phase === 'idle' || run.platform !== 'headset' || !run.projectId || !run.startedMs) {
    if (current) clearTimeout(current.timer);
    current = null;
    stopWatching?.(); stopWatching = null;
    return;
  }
  // Output enables itself on waking: a change of the Quest's power redraws it.
  stopWatching ??= watchHeadset(() => { if (current) redraw(); });
  if (!current || current.projectId !== run.projectId || current.startedMs !== run.startedMs) {
    if (current) clearTimeout(current.timer);
    current = { projectId: run.projectId, startedMs: run.startedMs, document: null, confirmed: null, pending: null, warning: null };
  }
  const entry = current, headset = run.headset;
  if (run.phase === 'stopping') { clearTimeout(entry.timer); entry.pending = null; entry.document = null; return; }
  if (!headset?.frameReady || !headset.frameDocument) {
    if (entry.document) { clearTimeout(entry.timer); entry.document = null; entry.pending = null; }
    return;
  }
  if (headset.modeAvailable === false) {
    clearTimeout(entry.timer); entry.document = null; entry.pending = null;
    if (headset.modeUnavailableReason === 'no-ar' || headset.modeUnavailableReason === 'recovery') entry.confirmed = 'vr';
    return;
  }
  if (headset.modeAvailable !== true) return;
  if (entry.document !== headset.frameDocument) {
    entry.restoreMode = entry.wanted ?? (entry.lastDocument && entry.lastDocument !== headset.frameDocument ? entry.confirmed : null);
    entry.lastDocument = headset.frameDocument;
    entry.document = headset.frameDocument;
    reconcileDocument(entry);
    return;
  }
  if (entry.pending?.requestId && headset.mode?.requestId === entry.pending.requestId && (entry.pending.kind === 'probe' || headset.mode.mode === entry.pending.mode)) {
    clearTimeout(entry.timer);
    const kind = entry.pending.kind, actual = headset.mode.mode, restore = entry.restoreMode;
    entry.pending = null;
    entry.restoreMode = null;
    entry.warning = null;
    if (restore && restore !== actual) {
      entry.confirmed = restore;
      void changeLiveMode({ id: entry.projectId }, restore, entry.startedMs, entry.document, true);
      return;
    }
    entry.confirmed = actual;
    entry.confirmedRequest = headset.mode.requestId;
    entry.announcement = kind === 'request' ? `Output changed to ${actual.toUpperCase()}` : '';
  } else if (!entry.pending && headset.mode?.requestId && headset.mode.requestId !== entry.confirmedRequest && headset.mode.requestId !== entry.readingRequest) {
    const requestId = entry.readingRequest = headset.mode.requestId, document = entry.document;
    void api<RuntimeSettings>('GET', `${projectUrl(entry.projectId)}/runtime-settings`).then(settings => {
      if (!active(entry) || entry.document !== document || entry.pending || entry.readingRequest !== requestId) return;
      const confirmed = settings?.headset?.confirmedMode;
      if (confirmed?.document === document && confirmed.requestId === requestId && confirmed.mode === liveRun()?.headset?.mode?.mode) {
        entry.confirmed = confirmed.mode; entry.confirmedRequest = requestId; entry.generation = settings.headset!.modeGeneration; redraw();
      }
    }).catch(() => { if (active(entry) && entry.document === document) { entry.warning = 'Could not confirm Output'; redraw(); } })
      .finally(() => { if (entry.readingRequest === requestId) entry.readingRequest = null; });
  }
}

/** Why Output cannot be chosen now, as the dropdown's tooltip; null while it can or a choice is in flight (Refreshing says so). */
function unavailableHint(run: LiveRun | null, pending: boolean): string | null {
  const headset = run?.headset;
  if (headset?.vrRecovery) return 'Press Enter VR in the headset.';
  if (headset?.enterBlocked) return 'Press Enter in the headset.';
  if (headset?.modeUnavailableReason === 'no-ar') return headset.mrFallback ? null : 'Mixed reality is not available in this browser.';
  if (headset?.modeUnavailableReason === 'opt-out') return 'This app does not allow passthrough background switching.';
  if (headset?.modeUnavailableReason === 'recovery') return 'Output cannot be changed in this VR session. Stop and start again to use MR.';
  if (run?.phase !== 'running' || !headset) return 'Output can be changed once the app is running on the headset.';
  if (asleep()) return 'Headset is asleep.';
  if (pending) return null;
  // Once the page has loaded, a headset that does not draw has left immersive mode or lost contact with the panel.
  if (!headset.frameReady) return headset.pageLoaded ? 'The app is not in immersive mode on the headset, or the headset page lost contact with the panel. Output can be changed once it is back.' : 'Output can be changed once the headset page has loaded.';
  return headset.modeAvailable === true ? null : 'Output can be changed once the headset reports it.';
}

export function liveModeView(p: { id: string }) {
  const run = liveRun();
  if (!current || current.projectId !== p.id || current.startedMs !== run?.startedMs || run?.phase === 'idle') {
    // Play draws the run before the headset reports anything: Output waits for it, not locked as a saved setting.
    if (run?.headsetStart && run.phase === 'starting' && run.projectId === p.id) return { confirmed: null, disabled: true, refreshing: true, announcement: '', warning: null, hint: unavailableHint(run, false), document: null, startedMs: run.startedMs };
    return null;
  }
  const headset = run?.headset;
  const available = run?.phase === 'running' && headset?.frameReady && headset?.modeAvailable === true && current.document === headset.frameDocument;
  const reason = headset?.vrRecovery ? 'Press Enter VR in the headset.' : headset?.modeUnavailableReason === 'no-ar' ? (headset.mrFallback ? null : 'Mixed reality is not available in this browser.') : headset?.modeUnavailableReason === 'opt-out' ? 'This app does not allow passthrough background switching.' : headset?.modeUnavailableReason === 'recovery' ? 'Output cannot be changed in this VR session. Stop and start again to use MR.' : null;
  const disabled = !available || !!current.pending || asleep();
  return { confirmed: current.confirmed, disabled, refreshing: !!current.pending || !headset?.frameReady, announcement: current.announcement, warning: headset?.modeUnavailableReason === 'no-ar' && headset.mrFallback ? null : reason ?? current.warning, hint: disabled ? unavailableHint(run, !!current.pending) : null, document: current.document, startedMs: current.startedMs, receipt: current.confirmedRequest ?? '' };
}

/**
 * The chosen Output is the run's target, not a one-time request: the panel keeps it until the headset shows it, a newer
 * choice replaces it, or Stop clears it. Returns why the choice cannot reach the headset now, or null when it was sent.
 */
export async function changeLiveMode(p: { id: string }, mode: Mode, startedMs: number, document: string | null, restore = false): Promise<string | null> {
  const entry = current, run = liveRun();
  if (!entry || !active(entry) || entry.startedMs !== startedMs || !['mr', 'vr'].includes(mode)) return 'Output cannot be changed: the app is not running on the headset.';
  if (!restore) entry.wanted = mode;
  if (!document || entry.document !== document || run?.headset?.modeAvailable !== true || !run.headset.frameReady || run.headset.frameDocument !== document) {
    entry.warning = 'Output changes when the headset draws again'; redraw();
    return entry.warning;
  }
  if (entry.pending) { entry.restoreMode = mode; return null; }
  if (!restore && entry.confirmed === mode) return null;
  const requestId = crypto.randomUUID();
  entry.pending = { requestId, kind: 'request', mode };
  entry.warning = null;
  entry.announcement = '';
  redraw();
  entry.timer = setTimeout(() => {
    if (!active(entry) || entry.pending?.requestId !== requestId) return;
    entry.restoreMode = mode;
    sendProbe(entry, 'Could not confirm Output', requestId);
  }, CONFIRM_MS);
  try {
    await api('PUT', `${projectUrl(p.id)}/runtime-settings`, { run: startedMs, headset: { mode: { mode, requestId, document, generation: entry.generation } } });
  } catch (error) {
    if (active(entry) && entry.pending?.requestId === requestId) {
      entry.warning = (error as { status?: number }).status === 409 ? 'Output could not be changed because the headset or another window changed. Try again.' : 'Output could not be changed. Check the connection and try again.';
      entry.restoreMode = mode;
      reconcileDocument(entry);
    }
  }
  return null;
}
