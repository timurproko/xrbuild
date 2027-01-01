import { state, projectUrl } from '../core.js';
import { api } from '../api.js';
import { redrawSettingsCard } from '../run-params/settings-card.js';
import { liveModeView } from './live-mode.ts';

type EnvironmentRequest = { requestId: string; document: string; color: string };
type LiveRun = { projectId: string; startedMs: number; phase: string; platform: string; headset?: { stage?: string; frameReady?: boolean; frameDocument?: string; mrFallback?: boolean; modeUnavailableReason?: string; modeAvailable?: boolean } };
type RuntimeSettings = { headset?: { environmentOutput?: string; environment?: EnvironmentRequest; confirmedEnvironment?: EnvironmentRequest } };
/** `key` names the headset state the form displays (page, session readiness, Output); `output` is the server's token read for exactly that state. */
type Entry = { projectId: string; startedMs: number; document: string | null; page: string | null; key: string | null; output: string | null; confirmed: string | null; pending: { requestId: string; color: string } | null; warning: string | null; timer?: ReturnType<typeof setTimeout>; expiry?: ReturnType<typeof setTimeout> };

// One deadline, from the moment the person picks: the service refuses, serves and confirms the pick only until then (ENVIRONMENT_LIFETIME_MS).
const CONFIRM_MS = 8000, READ_MS = 400;
let current: Entry | null = null, lastSent = 0;
// The send order the service checks: a delayed older pick can never replace a newer one.
const nextSent = () => (lastSent = Math.max(Date.now(), lastSent + 1));
const liveRun = () => state.run as LiveRun | null;
const active = (entry: Entry) => current === entry && liveRun()?.projectId === entry.projectId && liveRun()?.startedMs === entry.startedMs && liveRun()?.phase === 'running';
const stop = (entry: Entry) => { clearTimeout(entry.timer); clearTimeout(entry.expiry); entry.timer = entry.expiry = undefined; };
const isNative = (run: LiveRun | null) => run?.headset?.modeAvailable === false && (run.headset.modeUnavailableReason === 'recovery' || run.headset.modeUnavailableReason === 'no-ar');
const readSettings = (entry: Entry) => api<RuntimeSettings>('GET', `${projectUrl(entry.projectId)}/runtime-settings`).then(settings => settings?.headset ?? {});
const displayKey = (run: LiveRun, document: string | null) => {
  const headset = run.headset;
  return document ? [document, headset?.stage, headset?.modeAvailable, headset?.modeUnavailableReason, liveModeView({ id: run.projectId })?.confirmed ?? ''].join('|') : null;
};

/** A run that ends or starts over drops the temporary Environment with it: the saved color shows again. */
export function observeLiveEnvironment(run: LiveRun | null) {
  if (!run || run.phase === 'idle' || run.platform !== 'headset' || !run.projectId || !run.startedMs) {
    if (current) stop(current);
    current = null;
    return;
  }
  if (!current || current.projectId !== run.projectId || current.startedMs !== run.startedMs) {
    if (current) stop(current);
    current = { projectId: run.projectId, startedMs: run.startedMs, document: null, page: null, key: null, output: null, confirmed: null, pending: null, warning: null };
  }
  const document = run.headset?.frameReady ? run.headset.frameDocument ?? null : null;
  const key = displayKey(run, document);
  if (document === current.document && key === current.key) return;
  // Another page starts from the saved color; the same page keeps what it last confirmed (also between sessions) until the read answers.
  // A changed display state (another session, another Output) ends any draft made in the old one and reads its token again.
  stop(current);
  if (document && document !== current.page) current.confirmed = null;
  if (document) current.page = document;
  Object.assign(current, { document, key, output: null, pending: null, warning: null });
  if (document) void hydrate(current, document, key);
}

/** The headset may be drawing, or about to draw, a color this panel never sent (a reload, a second panel): read what the run holds for this state. */
async function hydrate(entry: Entry, document: string, key: string | null): Promise<void> {
  try {
    const held = await readSettings(entry);
    if (!active(entry) || entry.document !== document || entry.key !== key) return;
    entry.output = held.environmentOutput ?? null;
    const receipt = held.confirmedEnvironment, asked = held.environment;
    if (receipt?.document === document) entry.confirmed = receipt.color;
    if (!entry.pending && asked?.document === document && asked.requestId !== receipt?.requestId) { entry.pending = { requestId: asked.requestId, color: asked.color }; watch(entry, asked.requestId, document, asked.color); }
    redrawSettingsCard();
  } catch { /* the saved color stays shown */ }
}

/** What the Environment swatch shows while the app runs: the last color the headset confirmed, and whether it waits for the headset. */
export function liveEnvironmentView(p: { id: string }) {
  const run = liveRun();
  if (!current || current.projectId !== p.id || current.startedMs !== run?.startedMs || run?.phase === 'idle') return null;
  // The MR fallback (saved MR intent in native VR) hides the Environment; an app that opts out of background switching cannot draw one.
  const mrFallback = !!run?.headset?.mrFallback;
  return { eligible: !mrFallback && run?.headset?.modeUnavailableReason !== 'opt-out', mrFallback, native: isNative(run), confirmed: current.confirmed, pending: current.pending?.color ?? null,
    ready: run?.phase === 'running' && !!current.document && current.output !== null, warning: current.warning, document: current.document, startedMs: current.startedMs, key: current.key, output: current.output };
}

function finish(entry: Entry, requestId: string, warning: string | null, confirmed?: string) {
  if (!active(entry) || entry.pending?.requestId !== requestId) return;
  stop(entry);
  entry.pending = null;
  entry.warning = warning;
  if (confirmed) entry.confirmed = confirmed;
  redrawSettingsCard();
}

/** The deadline passed: one last read decides, so a receipt that won the race shows as confirmed, not as a warning. */
function expire(entry: Entry, requestId: string, document: string, color: string) {
  const settled = (won: boolean) => finish(entry, requestId, won ? null : 'Could not confirm Environment', won ? color : undefined);
  readSettings(entry).then(held => settled(held.confirmedEnvironment?.requestId === requestId && held.confirmedEnvironment.document === document), () => settled(false));
}

/** Follows one request's receipt until the headset confirms it or the deadline passes. */
function watch(entry: Entry, requestId: string, document: string, color: string): void {
  entry.expiry ??= setTimeout(() => expire(entry, requestId, document, color), CONFIRM_MS);
  const read = () => void readSettings(entry).then(held => {
    if (!active(entry) || entry.pending?.requestId !== requestId) return;
    if (held.confirmedEnvironment?.requestId === requestId && held.confirmedEnvironment.document === document) return finish(entry, requestId, null, color);
    entry.timer = setTimeout(read, READ_MS);
  }).catch(() => { if (active(entry) && entry.pending?.requestId === requestId) entry.timer = setTimeout(read, READ_MS); });
  read();
}

/**
 * The run's temporary Environment color; a newer pick replaces the one in flight. `output` is the token of the display state the
 * person edited (as read when it showed), never a fresh one. Returns why it cannot reach the headset now, or null when it was taken.
 */
export async function changeLiveEnvironment(p: { id: string }, color: string, output?: string | null): Promise<string | null> {
  // The deadline and the send order both start here, at the pick.
  const sent = nextSent(), entry = current, view = liveEnvironmentView(p);
  if (!entry || !view || !active(entry)) return 'The app is not running on the headset.';
  if (!view.eligible) return 'This session cannot show an Environment.';
  const made = output !== undefined ? output : view.output;
  if (!entry.document || !made) { entry.warning = 'Environment changes when the headset draws again'; redrawSettingsCard(); return entry.warning; }
  const requestId = crypto.randomUUID(), document = entry.document, key = entry.key;
  stop(entry);
  entry.pending = { requestId, color };
  entry.warning = null;
  entry.expiry = setTimeout(() => expire(entry, requestId, document, color), CONFIRM_MS);
  redrawSettingsCard();
  try {
    await api('PUT', `${projectUrl(entry.projectId)}/runtime-settings`, { run: entry.startedMs, headset: { environment: { requestId, document, sent, output: made, color } } });
    if (active(entry) && entry.pending?.requestId === requestId) watch(entry, requestId, document, color);
  } catch (error) {
    const changed = (error as { status?: number }).status === 409;
    finish(entry, requestId, changed ? 'Environment changes when the headset draws again' : 'Environment could not be changed. Check the connection and try again.');
    if (changed && active(entry) && entry.key === key) { entry.output = null; void hydrate(entry, document, key); }
  }
  return null;
}

/**
 * A color picker opened on a live run sends its drags through the live channel, one at a time with the last color always
 * landing, and its close sends nothing else. It belongs to the display state it opened in (project, run, page, session and
 * Output): once that changes it sends nothing and its close is not a change (`stillHere`).
 */
export function liveColorDrag(p: { id: string }) {
  const origin = liveEnvironmentView(p);
  if (!origin?.ready) return null;
  const stillHere = () => { const now = liveEnvironmentView(p); return !!now && now.startedMs === origin.startedMs && !!now.document && now.key === origin.key && now.output === origin.output; };
  let waiting: string | null = null, sending = false, last: string | null = null;
  const send = (color: string) => {
    if (!stillHere() || color === last) return;
    last = color;
    waiting = color;
    if (sending) return;
    sending = true;
    void (async () => {
      while (waiting && stillHere()) { const next = waiting; waiting = null; await changeLiveEnvironment(p, next, origin.output); }
      sending = false;
    })();
  };
  return { send, stillHere };
}
