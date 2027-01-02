import { state, projectUrl } from '../core.js';
import { api } from '../api.js';
import { redrawSettingsCard } from '../run-params/settings-card.js';
import { liveModeView } from './live-mode.ts';
import { pickTint, type MrValues } from '../../../shared/models/environment-mr.ts';

type EnvironmentRequest = { requestId: string; document: string; color?: string; mr?: MrValues; sent?: number };
/** What one live change asks for: a Color (VR), an MR look, or both. */
type Look = { color?: string; mr?: MrValues };
type LiveRun = { projectId: string; startedMs: number; phase: string; platform: string; headset?: { stage?: string; frameReady?: boolean; frameDocument?: string; mrFallback?: boolean; modeUnavailableReason?: string; modeAvailable?: boolean; environmentSession?: number; mode?: { requestId?: string } } };
type RuntimeSettings = { headset?: { environmentOutput?: string; environment?: EnvironmentRequest; confirmedEnvironment?: EnvironmentRequest } };
/**
 * `key` is the headset state the form displays: page, immersive session and Output receipt (`output`, as the run state shows
 * them, which is also what the service checks a pick against). A pick, a read, an open picker and its queue each belong to one key.
 */
type Entry = { projectId: string; startedMs: number; document: string | null; page: string | null; key: string | null; output: string | null; hydrated: boolean; confirmed: string | null; confirmedMr: MrValues | null; pending: ({ requestId: string } & Look) | null; warning: string | null; warnId: string | null; latest: string | null; timer?: ReturnType<typeof setTimeout>; expiry?: ReturnType<typeof setTimeout>; retry?: ReturnType<typeof setTimeout>; idle?: ReturnType<typeof setTimeout>; reads: Promise<void> };

// One deadline, from the moment the person picks: the service refuses, serves and confirms the pick only until then (ENVIRONMENT_LIFETIME_MS).
const CONFIRM_MS = 8000, READ_MS = 400, READ_TIMEOUT_MS = 2000, RETRY_MS = 1000, IDLE_MS = 2000;
let current: Entry | null = null, lastSent = 0;
// The send order the service checks: a delayed older pick can never replace a newer one.
const nextSent = () => (lastSent = Math.max(Date.now(), lastSent + 1));
const liveRun = () => state.run as LiveRun | null;
const active = (entry: Entry) => current === entry && liveRun()?.projectId === entry.projectId && liveRun()?.startedMs === entry.startedMs && liveRun()?.phase === 'running';
const stop = (entry: Entry) => { clearTimeout(entry.timer); clearTimeout(entry.expiry); clearTimeout(entry.retry); clearTimeout(entry.idle); entry.timer = entry.expiry = entry.retry = entry.idle = undefined; };
const isNative = (run: LiveRun | null) => run?.headset?.modeAvailable === false && (run.headset.modeUnavailableReason === 'recovery' || run.headset.modeUnavailableReason === 'no-ar');
const sleep = (ms: number) => new Promise<'late'>(resolve => setTimeout(() => resolve('late'), ms));
/**
 * One read of the run's temporary settings at a time per run, each really aborted after READ_TIMEOUT_MS: a held read never
 * overlaps the next one, and the next starts as soon as the previous has ended.
 */
function readSettings(entry: Entry): Promise<NonNullable<RuntimeSettings['headset']>> {
  const run = async () => {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    try {
      const response = await fetch(`${projectUrl(entry.projectId)}/runtime-settings`, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('read failed');
      return ((await response.json()) as RuntimeSettings | null)?.headset ?? {};
    } finally { clearTimeout(timeout); }
  };
  const next = entry.reads.then(run);
  entry.reads = next.then(() => {}, () => {});
  return next;
}
// The receipt the run state shows, as the headset's own page and session count: what a pick is checked against on the server.
const runOutput = (run: LiveRun) => `${run.headset?.mode?.requestId ?? ''}:${run.headset?.environmentSession ?? 0}`;
// The receipt the Output control displays (its own reconciliation may be behind the run state); a genuine native VR session has no switchable Output to display.
const displayedOutput = (run: LiveRun, p: { id: string }) => {
  const mode = isNative(run) ? null : liveModeView(p);
  return mode && mode.document ? `${mode.receipt}:${run.headset?.environmentSession ?? 0}` : runOutput(run);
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
    current = { projectId: run.projectId, startedMs: run.startedMs, document: null, page: null, key: null, output: null, hydrated: false, confirmed: null, confirmedMr: null, pending: null, warning: null, warnId: null, latest: null, reads: Promise.resolve() };
  }
  const document = run.headset?.frameReady ? run.headset.frameDocument ?? null : null;
  const output = document ? runOutput(run) : null;
  const key = document ? [document, output, run.headset?.modeAvailable, run.headset?.modeUnavailableReason].join('|') : null;
  if (document === current.document && key === current.key) return;
  // Another page starts from the saved color; the same page keeps what it last confirmed, also while it is between sessions.
  // A changed display state (another session or Output) ends any draft made in the old one and is read again before it is used.
  stop(current);
  if (document && document !== current.page) current.confirmed = current.confirmedMr = null;
  if (document) current.page = document;
  Object.assign(current, { document, key, output, hydrated: false, pending: null, warning: null, warnId: null, latest: null });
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
    if (receipt?.document === document) adopt(entry, receipt);
    entry.hydrated = true;
    idle(entry);
    if (!entry.pending && asked?.document === document && asked.requestId !== receipt?.requestId) { entry.pending = { requestId: asked.requestId, ...look(asked) }; entry.latest = asked.requestId; watch(entry, asked.requestId, document, look(asked), CONFIRM_MS - (Date.now() - (asked.sent ?? Date.now()))); }
    redrawSettingsCard();
  } catch {
    // The confirmed color stays shown; this state is read again until it answers or the display state moves on.
    if (same()) entry.retry = setTimeout(() => { if (same()) void hydrate(entry, document, key, output); }, RETRY_MS);
  }
}

const look = (r: Look): Look => ({ ...(r.color !== undefined ? { color: r.color } : {}), ...(r.mr ? { mr: r.mr } : {}) });
/** A request the headset drew, or the host confirmed, replaces the parts of the look it names. */
function adopt(entry: Entry, confirmed: Look): boolean {
  const changed = confirmed.color !== undefined && confirmed.color !== entry.confirmed || !!confirmed.mr && JSON.stringify(confirmed.mr) !== JSON.stringify(entry.confirmedMr);
  if (confirmed.color !== undefined) entry.confirmed = confirmed.color;
  if (confirmed.mr) entry.confirmedMr = confirmed.mr;
  return changed;
}

/** What the Environment controls show while the app runs: the last color the headset confirmed, and whether it waits for the headset. */
export function liveEnvironmentView(p: { id: string }) {
  const run = liveRun();
  if (!current || current.projectId !== p.id || current.startedMs !== run?.startedMs || run?.phase === 'idle') return null;
  // The MR fallback (saved MR intent in native VR) hides the Environment; an app that opts out of background switching cannot draw one.
  const mrFallback = !!run?.headset?.mrFallback;
  return { eligible: !mrFallback && run?.headset?.modeUnavailableReason !== 'opt-out', mrFallback, native: isNative(run), confirmed: current.confirmed, confirmedMr: current.confirmedMr, pending: current.pending?.color ?? null, pendingMr: current.pending?.mr ?? null, waiting: !!current.pending,
    ready: run?.phase === 'running' && !!current.document && current.hydrated && current.output === displayedOutput(run, p), warning: current.warning, document: current.document, startedMs: current.startedMs, key: current.key, output: current.output };
}

function finish(entry: Entry, requestId: string, warning: string | null, confirmed?: Look) {
  if (!active(entry) || entry.pending?.requestId !== requestId) return;
  stop(entry);
  entry.pending = null;
  // One ownership rule: only the newest attempt (`latest`, also an adopted pick after a reload) may warn or clear its own warning; an older one leaves the newest's outcome alone.
  if (warning) { if (entry.latest === requestId) { entry.warning = warning; entry.warnId = requestId; } }
  else if (!entry.warnId || entry.warnId === requestId) { entry.warning = null; entry.warnId = null; }
  if (confirmed) adopt(entry, confirmed);
  redrawSettingsCard();
  idle(entry);
}

/**
 * While nothing of this panel waits, the color another panel (or this one, after a timed-out read) had confirmed is adopted, so the
 * swatch and any warning follow the host. One timer and one read at a time; the read is for this page, session and Output only.
 */
function idle(entry: Entry): void {
  if (entry.idle || !entry.hydrated || !entry.document) return;
  entry.idle = setTimeout(async () => {
    entry.idle = undefined;
    if (!active(entry) || entry.pending || !entry.hydrated || !entry.document) return;
    const { document, key, output } = entry;
    try {
      const held = await readSettings(entry), receipt = held.confirmedEnvironment;
      if (active(entry) && entry.document === document && entry.key === key && !entry.pending && held.environmentOutput === output && receipt?.document === document) {
        // The swatch follows the host's confirmed color; a warning goes only with the receipt of the attempt it is about.
        let changed = adopt(entry, receipt);
        if (entry.warnId === receipt.requestId) { entry.warning = null; entry.warnId = null; changed = true; }
        if (changed) redrawSettingsCard();
      }
    } catch { /* the next round reads again */ }
    if (active(entry) && entry.document === document && entry.key === key) idle(entry);
  }, IDLE_MS);
}

/** The deadline passed: one bounded last read decides, so a receipt that won the race shows as confirmed, not as a warning. */
function expire(entry: Entry, requestId: string, document: string, asked: Look) {
  const settled = (won: boolean) => finish(entry, requestId, won ? null : 'Could not confirm Environment', won ? asked : undefined);
  readSettings(entry).then(held => settled(held.confirmedEnvironment?.requestId === requestId && held.confirmedEnvironment.document === document), () => settled(false));
}

/** Follows one request's receipt until the headset confirms it or the deadline passes. */
function watch(entry: Entry, requestId: string, document: string, asked: Look, remaining = CONFIRM_MS): void {
  entry.expiry ??= setTimeout(() => expire(entry, requestId, document, asked), Math.max(0, remaining));
  const read = () => void readSettings(entry).then(held => {
    if (!active(entry) || entry.pending?.requestId !== requestId) return;
    if (held.confirmedEnvironment?.requestId === requestId && held.confirmedEnvironment.document === document) return finish(entry, requestId, null, asked);
    entry.timer = setTimeout(read, READ_MS);
  }).catch(() => { if (active(entry) && entry.pending?.requestId === requestId) entry.timer = setTimeout(read, READ_MS); });
  read();
}

/**
 * The run's temporary Environment color; a newer pick replaces the one in flight. `sent` is when the person picked it (its
 * deadline starts there, also for a pick that waited in a queue) and `output` the display state they picked in. Returns why
 * it cannot reach the headset now, or null when it was taken.
 */
export async function changeLiveEnvironment(p: { id: string }, change: string | { mr: MrValues }, at?: { sent: number; output: string | null }): Promise<string | null> {
  const asked: Look = typeof change === 'string' ? { color: change } : { mr: change.mr };
  const sent = at?.sent ?? nextSent(), entry = current, view = liveEnvironmentView(p);
  if (!entry || !view || !active(entry)) return 'The app is not running on the headset.';
  if (!view.eligible) return 'This session cannot show an Environment.';
  const made = at ? at.output : view.output;
  if (!entry.document || !made || made !== entry.output || !view.ready) { entry.warning = 'Environment changes when the headset draws again'; redrawSettingsCard(); return entry.warning; }
  const remaining = CONFIRM_MS - (Date.now() - sent);
  if (remaining <= 0) { entry.warning = 'Could not confirm Environment'; entry.warnId = entry.latest = `late:${sent}`; redrawSettingsCard(); return entry.warning; }
  const requestId = crypto.randomUUID(), document = entry.document, key = entry.key, output = entry.output!;
  stop(entry);
  entry.pending = { requestId, ...asked };
  entry.warning = null; entry.warnId = null; entry.latest = requestId;
  entry.expiry = setTimeout(() => expire(entry, requestId, document, asked), remaining);
  redrawSettingsCard();
  try {
    // A send that outlasts the pick's own deadline stops holding the queue: the deadline timer above reads the last receipt and warns, and the service refuses a late arrival.
    const put = api('PUT', `${projectUrl(entry.projectId)}/runtime-settings`, { run: entry.startedMs, headset: { environment: { requestId, document, sent, output: made, ...asked } } });
    put.catch(() => {});
    if (await Promise.race([put.then(() => 'sent' as const), sleep(remaining)]) === 'late') return null;
    if (active(entry) && entry.pending?.requestId === requestId) watch(entry, requestId, document, asked);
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
export function liveColorDrag(p: { id: string }, change: (color: string) => string | { mr: MrValues } = color => color) {
  const origin = liveEnvironmentView(p);
  if (!origin?.ready) return null;
  const stillHere = () => { const now = liveEnvironmentView(p); return !!now && now.ready && now.startedMs === origin.startedMs && !!now.document && now.key === origin.key && now.output === origin.output; };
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
        // An expired one is still answered (with the warning), never silently dropped and never sent again.
        await changeLiveEnvironment(p, change(next.color), { sent: next.sent, output: origin.output });
      }
      sending = false;
    })();
  };
  return { send, stillHere };
}

/** The MR values a live change starts from: the saved ones, then what the headset confirmed, then the change still in flight, then the edit itself. */
export function liveMrValues(p: { id: string }, saved: MrValues, patch: Partial<MrValues>): MrValues {
  const view = liveEnvironmentView(p);
  const base = { ...saved, ...(view?.confirmedMr ?? {}), ...(view?.pendingMr ?? {}) };
  return patch.tint !== undefined && patch.strength === undefined ? { ...pickTint(base, patch.tint), ...patch } : { ...base, ...patch };
}
