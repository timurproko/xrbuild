import { state, projectUrl } from '../core.js';
import { api } from '../api.js';
import { redrawSettingsCard } from '../run-params/settings-card.js';

type EnvironmentRequest = { requestId: string; document: string; color: string };
type LiveRun = { projectId: string; startedMs: number; phase: string; platform: string; headset?: { frameReady?: boolean; frameDocument?: string; mrFallback?: boolean; modeUnavailableReason?: string; modeAvailable?: boolean } };
type RuntimeSettings = { headset?: { environmentOutput?: string; environment?: EnvironmentRequest; confirmedEnvironment?: EnvironmentRequest } };
type Entry = { projectId: string; startedMs: number; document: string | null; page: string | null; confirmed: string | null; pending: { requestId: string; color: string } | null; warning: string | null; timer?: ReturnType<typeof setTimeout>; expiry?: ReturnType<typeof setTimeout> };

const CONFIRM_MS = 8000, READ_MS = 400;
let current: Entry | null = null, lastSent = 0;
// The send order the service checks: a delayed older pick can never replace a newer one.
const nextSent = () => (lastSent = Math.max(Date.now(), lastSent + 1));
const liveRun = () => state.run as LiveRun | null;
const active = (entry: Entry) => current === entry && liveRun()?.projectId === entry.projectId && liveRun()?.startedMs === entry.startedMs && liveRun()?.phase === 'running';
const stop = (entry: Entry) => { clearTimeout(entry.timer); clearTimeout(entry.expiry); entry.timer = entry.expiry = undefined; };
const isNative = (run: LiveRun | null) => run?.headset?.modeAvailable === false && (run.headset.modeUnavailableReason === 'recovery' || run.headset.modeUnavailableReason === 'no-ar');
const readSettings = (entry: Entry) => api<RuntimeSettings>('GET', `${projectUrl(entry.projectId)}/runtime-settings`).then(settings => settings?.headset ?? {});

/** A run that ends or starts over drops the temporary Environment with it: the saved color shows again. */
export function observeLiveEnvironment(run: LiveRun | null) {
  if (!run || run.phase === 'idle' || run.platform !== 'headset' || !run.projectId || !run.startedMs) {
    if (current) stop(current);
    current = null;
    return;
  }
  if (!current || current.projectId !== run.projectId || current.startedMs !== run.startedMs) {
    if (current) stop(current);
    current = { projectId: run.projectId, startedMs: run.startedMs, document: null, page: null, confirmed: null, pending: null, warning: null };
  }
  const document = run.headset?.frameReady ? run.headset.frameDocument ?? null : null;
  if (document === current.document) return;
  // Another page starts from the saved color; the same one coming back keeps what it last confirmed until the read below answers.
  stop(current);
  const samePage = !!document && document === current.page;
  if (document) current.page = document;
  Object.assign(current, { document, pending: null, warning: null, ...(samePage ? {} : { confirmed: null }) });
  if (document) void hydrate(current, document);
}

/** The headset may be drawing, or about to draw, a color this panel never sent (a reload, a second panel): read what the run holds for this page. */
async function hydrate(entry: Entry, document: string): Promise<void> {
  try {
    const held = await readSettings(entry);
    if (!active(entry) || entry.document !== document || entry.pending) return;
    const receipt = held.confirmedEnvironment, asked = held.environment;
    if (receipt?.document === document) entry.confirmed = receipt.color;
    if (asked?.document === document && asked.requestId !== receipt?.requestId) { entry.pending = { requestId: asked.requestId, color: asked.color }; watch(entry, asked.requestId, document, asked.color); }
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
    ready: run?.phase === 'running' && !!current.document, warning: current.warning, document: current.document, startedMs: current.startedMs };
}

function finish(entry: Entry, requestId: string, warning: string | null, confirmed?: string) {
  if (!active(entry) || entry.pending?.requestId !== requestId) return;
  stop(entry);
  entry.pending = null;
  entry.warning = warning;
  if (confirmed) entry.confirmed = confirmed;
  redrawSettingsCard();
}

/** Follows one request's receipt until the headset confirms it or the wait runs out. */
function watch(entry: Entry, requestId: string, document: string, color: string): void {
  entry.expiry ??= setTimeout(() => finish(entry, requestId, 'Could not confirm Environment'), CONFIRM_MS);
  const read = () => void readSettings(entry).then(held => {
    if (!active(entry) || entry.pending?.requestId !== requestId) return;
    if (held.confirmedEnvironment?.requestId === requestId && held.confirmedEnvironment.document === document) return finish(entry, requestId, null, color);
    entry.timer = setTimeout(read, READ_MS);
  }).catch(() => { if (active(entry) && entry.pending?.requestId === requestId) entry.timer = setTimeout(read, READ_MS); });
  read();
}

/** The run's temporary Environment color; a newer pick replaces the one in flight. Returns why it cannot reach the headset now, or null when it was taken. */
export async function changeLiveEnvironment(p: { id: string }, color: string, output?: string | null): Promise<string | null> {
  const entry = current, view = liveEnvironmentView(p);
  if (!entry || !view || !active(entry)) return 'The app is not running on the headset.';
  if (!view.eligible) return 'This session cannot show an Environment.';
  if (!entry.document) { entry.warning = 'Environment changes when the headset draws again'; redrawSettingsCard(); return entry.warning; }
  const requestId = crypto.randomUUID(), document = entry.document;
  stop(entry);
  entry.pending = { requestId, color };
  entry.warning = null;
  // The wait starts with the request, not with its receipt: a slow or unanswered PUT is bounded too.
  entry.expiry = setTimeout(() => finish(entry, requestId, 'Could not confirm Environment'), CONFIRM_MS);
  redrawSettingsCard();
  try {
    // The Output and session the pick was made in: the one read when its picker opened, else now.
    const made = output !== undefined ? output : (await readSettings(entry)).environmentOutput ?? null;
    if (!active(entry) || entry.pending?.requestId !== requestId) return null;
    if (!made) return finish(entry, requestId, 'Environment changes when the headset draws again'), null;
    await api('PUT', `${projectUrl(entry.projectId)}/runtime-settings`, { run: entry.startedMs, headset: { environment: { requestId, document, sent: nextSent(), output: made, color } } });
    if (active(entry) && entry.pending?.requestId === requestId) watch(entry, requestId, document, color);
  } catch (error) {
    finish(entry, requestId, (error as { status?: number }).status === 409 ? 'Environment changes when the headset draws again' : 'Environment could not be changed. Check the connection and try again.');
  }
  return null;
}

/**
 * A color picker opened on a live run sends its drags through the live channel, one at a time with the last color always
 * landing. It belongs to the project, run and page it opened in: after a restart, Stop or a new page it sends nothing and
 * its close is not a change (`stillHere`).
 */
export function liveColorDrag(p: { id: string }) {
  const origin = liveEnvironmentView(p);
  if (!origin?.ready) return null;
  const stillHere = () => { const now = liveEnvironmentView(p); return !!now && now.startedMs === origin.startedMs && !!now.document && now.document === origin.document; };
  const entry = current;
  const opened = entry ? readSettings(entry).then(held => held.environmentOutput ?? null).catch(() => null) : Promise.resolve(null);
  let waiting: string | null = null, sending = false;
  const send = (color: string) => {
    if (!stillHere()) return;
    waiting = color;
    if (sending) return;
    sending = true;
    void (async () => {
      while (waiting && stillHere()) { const next = waiting; waiting = null; await changeLiveEnvironment(p, next, await opened); }
      sending = false;
    })();
  };
  return { send, stillHere };
}
