import { state, projectUrl } from '../core.js';
import { api } from '../api.js';
import { redrawSettingsCard } from '../run-params/settings-card.js';

type EnvironmentRequest = { requestId: string; document: string; color: string };
type LiveRun = { projectId: string; startedMs: number; phase: string; platform: string; headset?: { stage?: string; frameReady?: boolean; frameDocument?: string; mrFallback?: boolean; modeUnavailableReason?: string; modeAvailable?: boolean; environmentSession?: number; mode?: { requestId?: string } } };
type RuntimeSettings = { headset?: { environmentOutput?: string; environment?: EnvironmentRequest; confirmedEnvironment?: EnvironmentRequest } };
/**
 * `key` is the headset state the form displays: page, immersive session and Output receipt (`output`, as the run state shows
 * them, which is also what the service checks a pick against). A pick, a read, an open picker and its queue each belong to one key.
 */
type Entry = { projectId: string; startedMs: number; document: string | null; page: string | null; key: string | null; output: string | null; hydrated: boolean; confirmed: string | null; pending: { requestId: string; color: string } | null; warning: string | null; timer?: ReturnType<typeof setTimeout>; expiry?: ReturnType<typeof setTimeout>; retry?: ReturnType<typeof setTimeout> };

// One deadline, from the moment the person picks: the service refuses, serves and confirms the pick only until then (ENVIRONMENT_LIFETIME_MS).
const CONFIRM_MS = 8000, READ_MS = 400, READ_TIMEOUT_MS = 2000, RETRY_MS = 1000;
let current: Entry | null = null, lastSent = 0;
// The send order the service checks: a delayed older pick can never replace a newer one.
const nextSent = () => (lastSent = Math.max(Date.now(), lastSent + 1));
const liveRun = () => state.run as LiveRun | null;
const active = (entry: Entry) => current === entry && liveRun()?.projectId === entry.projectId && liveRun()?.startedMs === entry.startedMs && liveRun()?.phase === 'running';
const stop = (entry: Entry) => { clearTimeout(entry.timer); clearTimeout(entry.expiry); clearTimeout(entry.retry); entry.timer = entry.expiry = entry.retry = undefined; };
const isNative = (run: LiveRun | null) => run?.headset?.modeAvailable === false && (run.headset.modeUnavailableReason === 'recovery' || run.headset.modeUnavailableReason === 'no-ar');
const bounded = <T>(read: Promise<T>) => Promise.race([read, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), READ_TIMEOUT_MS))]);
const readSettings = (entry: Entry) => bounded(api<RuntimeSettings>('GET', `${projectUrl(entry.projectId)}/runtime-settings`)).then(settings => settings?.headset ?? {});
const displayOutput = (run: LiveRun) => `${run.headset?.mode?.requestId ?? ''}:${run.headset?.environmentSession ?? 0}`;

/** A run that ends or starts over drops the temporary Environment with it: the saved color shows again. */
export function observeLiveEnvironment(run: LiveRun | null) {
  if (!run || run.phase === 'idle' || run.platform !== 'headset' || !run.projectId || !run.startedMs) {
    if (current) stop(current);
    current = null;
    return;
  }
  if (!current || current.projectId !== run.projectId || current.startedMs !== run.startedMs) {
    if (current) stop(current);
    current = { projectId: run.projectId, startedMs: run.startedMs, document: null, page: null, key: null, output: null, hydrated: false, confirmed: null, pending: null, warning: null };
  }
  const document = run.headset?.frameReady ? run.headset.frameDocument ?? null : null;
  const output = document ? displayOutput(run) : null;
  const key = document ? [document, output, run.headset?.modeAvailable, run.headset?.modeUnavailableReason].join('|') : null;
  if (document === current.document && key === current.key) return;
  // Another page starts from the saved color; the same page keeps what it last confirmed, also while it is between sessions.
  // A changed display state (another session or Output) ends any draft made in the old one and is read again before it is used.
  stop(current);
  if (document && document !== current.page) current.confirmed = null;
  if (document) current.page = document;
  Object.assign(current, { document, key, output, hydrated: false, pending: null, warning: null });
  if (document) void hydrate(current, document, key, output!);
}

/**
 * The headset may be drawing, or about to draw, a color this panel never sent (a reload, a second panel): read what the run holds.
 * A reply counts only for the display state it describes; one for another state (older or newer) is dropped and the read retried.
 */
async function hydrate(entry: Entry, document: string, key: string | null, output: string): Promise<void> {
  const same = () => active(entry) && entry.document === document && entry.key === key;
  try {
    const held = await readSettings(entry);
    if (!same()) return;
    if (held.environmentOutput !== output) throw new Error('another display state');
    const receipt = held.confirmedEnvironment, asked = held.environment;
    if (receipt?.document === document) entry.confirmed = receipt.color;
    entry.hydrated = true;
    if (!entry.pending && asked?.document === document && asked.requestId !== receipt?.requestId) { entry.pending = { requestId: asked.requestId, color: asked.color }; watch(entry, asked.requestId, document, asked.color); }
    redrawSettingsCard();
  } catch {
    // The confirmed color stays shown; this state is read again until it answers or the display state moves on.
    if (same()) entry.retry = setTimeout(() => { if (same()) void hydrate(entry, document, key, output); }, RETRY_MS);
  }
}

/** What the Environment swatch shows while the app runs: the last color the headset confirmed, and whether it waits for the headset. */
export function liveEnvironmentView(p: { id: string }) {
  const run = liveRun();
  if (!current || current.projectId !== p.id || current.startedMs !== run?.startedMs || run?.phase === 'idle') return null;
  // The MR fallback (saved MR intent in native VR) hides the Environment; an app that opts out of background switching cannot draw one.
  const mrFallback = !!run?.headset?.mrFallback;
  return { eligible: !mrFallback && run?.headset?.modeUnavailableReason !== 'opt-out', mrFallback, native: isNative(run), confirmed: current.confirmed, pending: current.pending?.color ?? null,
    ready: run?.phase === 'running' && !!current.document && current.hydrated, warning: current.warning, document: current.document, startedMs: current.startedMs, key: current.key, output: current.output };
}

function finish(entry: Entry, requestId: string, warning: string | null, confirmed?: string) {
  if (!active(entry) || entry.pending?.requestId !== requestId) return;
  stop(entry);
  entry.pending = null;
  entry.warning = warning;
  if (confirmed) entry.confirmed = confirmed;
  redrawSettingsCard();
}

/** The deadline passed: one bounded last read decides, so a receipt that won the race shows as confirmed, not as a warning. */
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
 * The run's temporary Environment color; a newer pick replaces the one in flight. `sent` is when the person picked it (its
 * deadline starts there, also for a pick that waited in a queue) and `output` the display state they picked in. Returns why
 * it cannot reach the headset now, or null when it was taken.
 */
export async function changeLiveEnvironment(p: { id: string }, color: string, at?: { sent: number; output: string | null }): Promise<string | null> {
  const sent = at?.sent ?? nextSent(), entry = current, view = liveEnvironmentView(p);
  if (!entry || !view || !active(entry)) return 'The app is not running on the headset.';
  if (!view.eligible) return 'This session cannot show an Environment.';
  const made = at ? at.output : view.output;
  if (!entry.document || !made || made !== entry.output || !view.ready) { entry.warning = 'Environment changes when the headset draws again'; redrawSettingsCard(); return entry.warning; }
  const remaining = CONFIRM_MS - (Date.now() - sent);
  if (remaining <= 0) return null;
  const requestId = crypto.randomUUID(), document = entry.document, key = entry.key, output = entry.output!;
  stop(entry);
  entry.pending = { requestId, color };
  entry.warning = null;
  entry.expiry = setTimeout(() => expire(entry, requestId, document, color), remaining);
  redrawSettingsCard();
  try {
    await api('PUT', `${projectUrl(entry.projectId)}/runtime-settings`, { run: entry.startedMs, headset: { environment: { requestId, document, sent, output: made, color } } });
    if (active(entry) && entry.pending?.requestId === requestId) watch(entry, requestId, document, color);
  } catch (error) {
    const changed = (error as { status?: number }).status === 409;
    finish(entry, requestId, changed ? 'Environment changes when the headset draws again' : 'Environment could not be changed. Check the connection and try again.');
    if (changed && active(entry) && entry.key === key) { entry.hydrated = false; void hydrate(entry, document, key, output); }
  }
  return null;
}

/**
 * A color picker opened on a live run sends its drags through the live channel, one at a time with the last color always
 * landing, and its close sends nothing else. It belongs to the display state it opened in (project, run, page, session and
 * Output): once that changes it sends nothing and its close is not a change (`stillHere`). Each drag keeps the time it was
 * made, so one that waited behind a slow send is dropped when its own deadline passed, never renewed.
 */
export function liveColorDrag(p: { id: string }) {
  const origin = liveEnvironmentView(p);
  if (!origin?.ready) return null;
  const stillHere = () => { const now = liveEnvironmentView(p); return !!now && now.startedMs === origin.startedMs && !!now.document && now.key === origin.key && now.output === origin.output; };
  let waiting: { color: string; sent: number } | null = null, sending = false, last: string | null = null;
  const send = (color: string) => {
    if (!stillHere() || color === last) return;
    last = color;
    waiting = { color, sent: nextSent() };
    if (sending) return;
    sending = true;
    void (async () => {
      while (waiting && stillHere()) {
        const next = waiting; waiting = null;
        if (Date.now() - next.sent < CONFIRM_MS) await changeLiveEnvironment(p, next.color, { sent: next.sent, output: origin.output });
      }
      sending = false;
    })();
  };
  return { send, stillHere };
}
