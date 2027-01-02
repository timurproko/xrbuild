// The panel's console: one drawer above the status bar, with built-in and contributed tabs in the bar.
//   Jobs   the panel's jobs, newest first: state, step and time, output with copy, Cancel; Clear removes finished ones.
//   Logs   one time-ordered list from the app's run log (App, Panel and plugin debug sources), the Hands history
//          (/api/activity) and job start/finish lines (Jobs).
//   Debug  the running app's live Debug widgets (console-debug.js).
// The status bar's Jobs, Logs and Debug items open it on that tab; the checkboxes in the bar's More menu choose which of
// those items the bar shows, saved in this browser. Every chip group filters the same way: nothing
// selected shows everything; selected chips show only their items (OR within a group, AND across groups).
// The console owns the jobs store; a page (Apps) passes its own Map so both read and write one set of jobs.
import { whenShown } from '../../shared/prerender.js';
import { duration } from '../../shared/duration.ts';
import { requireConsoleViews } from './console-views.js';
import { jobLogCopyHandler, readJobLog } from '../../design-system/enhancers/job-log.js';
import { createConsoleDebug, DEBUG_IDLE_TEXT, type ConsoleDebug } from './console-debug.js';
import { JOB_STATUS } from '../../design-system/status-words.ts';
import type { ConsoleHandlers, ConsoleView } from './drawer.tsx';
import type { ConsoleTabView, StatusBarHandlers, StatusBarView } from './status-bar.tsx';
import { navigateTab } from '../../design-system/enhancers/tab-reorder.js';
import { MAX_JOB_LINES, appendJobLine, isMaintenanceAttempt, mergeJobSnapshot, pipelineStage, queuedJobText, sameJobInstance } from '../../shared/models/job-lines.ts';

/** A job as the panel sends it (see the jobs API); the console reads these fields and the page adds others. */
export interface ConsoleJob {
  id: number; title?: string; state: string; kind?: string; cancelled?: boolean; cancellable?: boolean; cancelling?: boolean; cancelBlocked?: string;
  error?: string | null; lines?: string[]; fullLog?: boolean; queuedMs?: number | null; startedMs?: number | null; endedMs?: number | null;
  instance?: unknown; background?: boolean; stage?: string | null; lineStage?: string | null; waitingFor?: string | null;
  [field: string]: unknown;
}
export interface LogEntry { at: number; source: string; badge: string; level: string; count: number; text: string; debug?: boolean; src?: string; last?: number; seq?: number }
interface RunLine { text: string; at: number | null }
interface ActivityEntry { id?: unknown; time: number; source: string; level: string; text: string }
interface MaintenanceSummary { id: number; state: string; kind?: string }
interface RunState { phase?: string; startedMs?: number; projectId?: string; [field: string]: unknown }
export interface ConsoleHooks { debugSources?(): string[]; report?(error: unknown): void; sourcePreset?: string[] | null }
type FilterGroup = 'jobStates' | 'levels' | 'sources';
type OpenOptions = { sources?: Iterable<string>; levels?: Iterable<string> };
type DocumentWithConsole = Document & { xrbConsole?: unknown; xrbStatusBar?: { syncBlocked?(): void } };
/** The API `mountConsole` returns, also `document.xrbConsole`. */
export interface ConsoleApi {
  element: HTMLElement;
  /** `waiting`: a tab that stands in for one an extension has not mounted yet, shown disabled. */
  registerTab(tab: { id: string; label: string; waiting?: boolean }): { body: HTMLElement; toolbar: HTMLElement; center: HTMLElement; strip: HTMLElement; show(): void; setWaiting(value: boolean): void; readonly inBar: boolean; dispose(options?: { replaced?: boolean }): void };
  jobs: Map<number, ConsoleJob>;
  readonly latestMaintenance: MaintenanceSummary | null;
  jobsReady: Promise<void>; runReady: Promise<void>; activityReady: Promise<void>;
  refreshData(): Promise<void>;
  readonly jobsRevision: string | null;
  startJobsNow(): void;
  addActivity(entry: ActivityEntry): void;
  debug: ConsoleDebug;
  readonly open: boolean;
  readonly tab: string;
  readonly events: EventSource | null;
  readonly appRunning: boolean;
  readonly appStarted: boolean;
  readonly filters: Record<FilterGroup, string[]>;
  show(name?: string, options?: OpenOptions): void;
  hide(): void;
  toggle(name: string): void;
  selectTab(name: string, focus?: boolean): void;
  showJob(id: number | string): boolean;
  useEvents(es: EventSource): void;
  jobsChanged(): void;
  logsChanged(): void;
  runLines(): string[];
  onJob(fn: (job: ConsoleJob, previous: ConsoleJob | undefined) => void): () => boolean;
  onRunLog(fn: (text: string | null) => void): () => boolean;
  configure(next: ConsoleHooks): void;
  dispose(): void;
}

// A list/clear reply can arrive after a newer stream event, including a later state of the same job.
const maintenanceRank = (state: string) => state === 'queued' ? 0 : state === 'running' ? 1 : 2;
const newerMaintenance = <T extends { id: number; state: string }>(current: T | null, candidate: T | null | undefined): T | null => candidate && (!current || candidate.id > current.id ||
  candidate.id === current.id && maintenanceRank(candidate.state) > maintenanceRank(current.state)) ? candidate : current;
const snapshotJob = (snapshot: ConsoleJob, live: ConsoleJob | undefined): ConsoleJob => !sameJobInstance(snapshot, live) && (live?.queuedMs ?? live?.startedMs ?? 0) > (snapshot.queuedMs ?? snapshot.startedMs ?? 0)
  ? live! : mergeJobSnapshot(snapshot, live!) as ConsoleJob;

/**
 * Resolves once the page has loaded and shown its own content (the page loader's pending mark is gone), or after
 * `fallbackMs`. The status bar and console start their requests then: a browser allows only a few connections per
 * origin, and their reads and event stream must never queue a page's own content behind them.
 */
export function whenPageReady(doc: Document = document, fallbackMs = 3000): Promise<void> {
  const win = doc.defaultView!;
  const ready = () => doc.readyState === 'complete' && !doc.body?.hasAttribute('data-page-shell-pending');
  if (ready()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    let observer: MutationObserver | null = null, timer = 0;
    const finish = () => { observer?.disconnect(); win.removeEventListener('load', check); win.clearTimeout(timer); resolve(); };
    function check() { if (ready()) finish(); }
    if (doc.body && win.MutationObserver) { observer = new win.MutationObserver(check); observer.observe(doc.body, { attributes: true, attributeFilter: ['data-page-shell-pending'] }); }
    win.addEventListener('load', check);
    timer = win.setTimeout(finish, fallbackMs);
  });
}

export const CONSOLE_TABS: readonly string[] = Object.freeze(['jobs', 'log', 'debug']);
const TAB_LABELS: Record<string, string> = { jobs: 'Jobs', log: 'Logs', debug: 'Debug' };
/**
 * Browser storage keys. The tab key predates the drawer (it chose the Apps page's Activity tab). `hidden` lists the tabs
 * the person took out of the status bar rather than those kept, so every tab, a newly contributed one too, starts shown.
 */
export const CONSOLE_KEYS = Object.freeze({ tab: 'panel.activityTab', open: 'panel.activityOpen', height: 'panel.activityHeight',
  levels: 'panel.logLevels', sources: 'panel.logSources', jobStates: 'panel.jobStates', cleared: 'panel.logsClearedAt',
  hidden: 'panel.statusHiddenTabs' });
export const CONSOLE_MIN_HEIGHT = 160;
export const CONSOLE_MAX_SHARE = 0.7;
const DEFAULT_HEIGHT = 320;
// Jobs chips follow a job's life, then end with the problem, like Logs ends with Errors: queued, running, done, cancelled, failed.
const JOB_STATES = ['queued', 'running', 'done', 'cancelled', 'failed'];
const JOB_TONES: Record<string, string> = { queued: 'warn', running: 'success', done: 'success', failed: 'error', cancelled: 'neutral' };
const JOB_LABELS: Record<string, string> = { queued: 'queued', running: 'running', done: 'completed', failed: 'failed', cancelled: 'cancelled' };
const LEVELS: Array<[string, string, string]> = [['info', '', 'messages'], ['warn', 'warn', 'warnings'], ['err', 'error', 'errors']];
/** The fixed log sources, in chip order; plugin debug output adds one chip per plugin as it appears. */
// App and Hands first (what you watch), then Jobs you started, then the panel's own lines last.
export const LOG_SOURCES: ReadonlyArray<readonly [string, string]> = Object.freeze([['app', 'App'], ['hands', 'Hands'], ['jobs', 'Jobs'], ['panel', 'Panel']] as const);
const KEEP_LINES = 1000, SHOW_ENTRIES = 300, SHOW_JOBS = 12;
const ERROR_TEXT = /\b(error|crash|failed|fail:)\b/i;
/**
 * Lines the embedded browser writes at every start on some Windows PCs, marked ERROR though neither the app nor XR Build
 * did anything wrong. Each pattern must reach the end of the text, so the same line with more output under it, or any
 * other browser error, still counts as an error.
 */
const HARMLESS_BROWSER_LINES = [
  // A key another program left for Chrome under Software\Google\Chrome\Extensions has no path; Chromium reads them at start.
  /:ERROR:chrome\\browser\\extensions\\external_registry_loader_win\.cc:\d+\] Missing value path for key Software\\Google\\Chrome\\Extensions\\[a-p]{32}\.$/,
  // A disk cache could not write its index folder; the cache rebuilds its index from its entries the next time it opens.
  /:ERROR:net\\disk_cache\\simple\\simple_index_file\.cc:\d+\] Could not create a directory to hold the index file$/,
];
/** A run log line's level: what the Logs chips count and what lights the Logs dot when it is 'err'. */
const lineLevel = (text: string) => ERROR_TEXT.test(text) && !HARMLESS_BROWSER_LINES.some(line => line.test(text)) ? 'err'
  : /\b(warn|warning)\b/i.test(text) ? 'warn' : 'info';

/** A log row's source tag: the first letter capitalised, the rest as is. */
const tagText = (badge: unknown) => { const text = String(badge); return text.charAt(0).toUpperCase() + text.slice(1); };
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour12: false });
const read = (key: string, fallback: string | null = null): string | null => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable: this page only */ } };
const readSet = (key: string): Set<string> => { try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } };
export const jobState = (job: ConsoleJob): string => (job.cancelled ? 'cancelled' : job.state);

/** A Jobs row adds detail only when it says more than the state tag. The output keeps the original text. */
function jobDetail(job: ConsoleJob, state: string) {
  // The runner records the cancellation (including whether it was before starting) in output.
  if (state === 'cancelled') return null;
  const text = String(job.error ?? '').trim();
  if (text) {
    const normalize = (value: unknown) => String(value ?? '').trim().replace(/[.!]+$/, '').toLowerCase();
    const terms = new Set([state, JOB_LABELS[state], ...(state === 'queued' ? ['waiting'] : [])]);
    const subjects = ['job', normalize(job.title), normalize(String(job.title ?? '').split(':', 1)[0])].filter(Boolean);
    const repeated = [...terms].some(term => normalize(text) === term || subjects.some(subject => normalize(text) === `${subject} ${term}`));
    if (!repeated) return { text, className: 'field-error', queued: false };
  }
  return state === 'queued' && job.waitingFor ? { text: queuedJobText(job)!, className: 'muted', queued: true } : null;
}
/** Inverted filters: an empty selection lets everything through; otherwise only selected values pass. */
export const passes = (selected: Set<string>, value: string) => selected.size === 0 || selected.has(value);

/** Log source names shown to people: the hand tracking plugin logs as "tracker" but is Hands everywhere else, and the
 *  app's dev server output is the App's. */
const LOG_SOURCE_LABELS: Record<string, string> = { tracker: 'Hands', hands: 'Hands', dev: 'App' };
/** Hand-related run log sources (the hand tracking plugin and its debug output) belong to the one Hands source. */
const isHandsSource = (src: unknown) => logSourceLabel(String(src).replace(/ debug$/, '')) === 'Hands';
const logSourceLabel = (source: string) => LOG_SOURCE_LABELS[source] ?? source;
/** A plugin's debug source ("tracker debug") as its chip label ("Hands debug"). */
const debugSourceLabel = (source: string) => { const name = logSourceLabel(source.replace(/ debug$/, '')); return `${name.charAt(0).toUpperCase()}${name.slice(1)} debug`; };

/**
 * Run log lines -> entries like a game engine's console: one entry per message, the untagged lines after a message
 * (multi-line output such as a tracker's profiling report) belong to it. Recognised:
 *   "   12.345 [host] text"                  host log: seconds since start, source
 *   "[2026-10-09 15:26:46.795] [info] text"  a display runtime: wall clock, level
 *   "[panel] text", "[dev] text"            panel and dev server (source Panel)
 *   "[69016:130648:1231/193947.714:ERROR:net\…\file.cc:311] text"  the embedded browser's own line, kept whole
 * Each line may carry `at` (when it arrived); older lines are placed by their own time or the run's start.
 */
export function logEntries(lines: Array<string | { text: string; at?: number | null }>, { startedMs = null, now = Date.now() }: { startedMs?: number | null; now?: number } = {}): LogEntry[] {
  const entries: Array<{ src: string; text: string; at?: number }> = [];
  const text = (s: string) => s.replace(/^[\t ]+/, '');
  let lastAt = startedMs ?? now;
  for (const line of lines) {
    const raw = typeof line === 'string' ? line : line.text;
    let at: number | null = typeof line === 'string' ? null : line.at ?? null;
    // Dev tools such as Vite colour terminal output; control sequences have no place in the HTML log.
    const l = String(raw).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
    let m: RegExpMatchArray | null, entry: { src: string; text: string; at?: number } | null = null;
    if ((m = l.match(/^\s*(\d+\.\d{3}) \[([^\]]+)\] ?(.*)$/))) {
      entry = { src: m[2], text: text(m[3]) };
      if (at === null && startedMs !== null) at = startedMs + Number(m[1]) * 1000;
    } else if ((m = l.match(/^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d[.\d]*)\] \[(\w+)\] ?(.*)$/))) {
      entry = { src: `runtime ${m[3]}`, text: text(m[4]) };
      if (at === null) { const parsed = Date.parse(`${m[1]}T${m[2]}`); if (Number.isFinite(parsed)) at = parsed; }
    } else if ((m = l.match(/^\[(panel|dev)\] ?(.*)$/))) entry = { src: m[1], text: text(m[2]) };
    // Chromium writes these to standard error, between the host's own lines: never more output of the line before.
    else if (/^\[\d+:\d+:\d{4}\/\d{6}\.\d{3}:[A-Z]+:[^\]]+\]/.test(l)) entry = { src: 'browser', text: text(l) };
    // A display runtime's own lines, e.g. "[client][7212][42396] send: keepalive to server"
    else if ((m = l.match(/^\[([A-Za-z][\w-]*)\]((?:\[[^\]]*\])*) ?(.*)$/))) entry = { src: `runtime ${m[1]}`, text: text(m[3]) };
    else if (entries.length) { entries[entries.length - 1].text += `\n${text(l)}`; continue; }
    else entry = { src: '', text: text(l) };
    entry.at = at ?? lastAt; lastAt = entry.at;
    entries.push(entry);
  }
  // Collapse repeats: the same message right after itself -> one row xN.
  const collapsed: Array<{ src: string; text: string; at: number; count: number; last: number; level?: string; debug?: boolean; source?: string; badge?: string }> = [];
  for (const e of entries) {
    const prev = collapsed[collapsed.length - 1];
    if (prev && prev.src === e.src && prev.text === e.text) { prev.count++; prev.last = e.at!; }
    else collapsed.push({ ...e, at: e.at!, count: 1, last: e.at! });
  }
  for (const e of collapsed) {
    e.level = lineLevel(`${e.src} ${e.text}`);
    e.debug = / debug$/.test(e.src);
    e.source = isHandsSource(e.src) ? 'hands' : e.debug ? e.src : e.src === 'panel' ? 'panel' : 'app';
    // short source badge: "tracker debug" -> "Hands", "display-runtime 2" -> "display-runtime"
    e.badge = logSourceLabel(e.src.replace(/ debug$/, '').replace(/\.dll\b.*/, '').replace(/ \d+$/, ''));
  }
  return collapsed as LogEntry[];
}

/** Job start and end as log lines, from the jobs store (so Clear finished removes their lines too). */
export function jobLogEntries(jobs: Iterable<ConsoleJob>, since = 0): LogEntry[] {
  const out: LogEntry[] = [];
  for (const j of jobs) {
    if (!j?.title) continue;
    const state = jobState(j);
    if (j.startedMs && j.startedMs >= since) out.push({ at: j.startedMs, source: 'jobs', badge: 'Jobs', level: 'info', count: 1, text: `Started: ${j.title}` });
    if (j.endedMs && j.endedMs >= since && ['done', 'failed', 'cancelled'].includes(state)) out.push({ at: j.endedMs, source: 'jobs', badge: 'Jobs', count: 1,
      level: state === 'failed' ? 'err' : state === 'cancelled' ? 'warn' : 'info',
      text: state === 'done' ? `Finished: ${j.title}` : state === 'failed' ? `Failed: ${j.title}${j.error ? ` — ${j.error}` : ''}` : `Cancelled: ${j.title}` });
  }
  return out;
}

/**
 * Mounts the console once per document beside the status bar. Options: `barView` (the bar's view, which draws the
 * console's tabs), `jobs` (a Map to share as the jobs store), `events` (false: the page hands over its own EventSource
 * with useEvents). Returns the console API, also available as `document.xrbConsole`.
 */
export function mountConsole(target: Document = document, { barView = null, origin = location.origin, jobs = new Map<number, ConsoleJob>(), events = true }: { barView?: StatusBarView | null; origin?: string; jobs?: Map<number, ConsoleJob>; events?: boolean } = {}): ConsoleApi {
  const doc: DocumentWithConsole = target;
  if (doc.xrbConsole) return doc.xrbConsole as ConsoleApi;
  // Only panel pages that mount the drawer need this layout; keep it out of packaged setup's audited cascade.
  if (!doc.head.querySelector('link[data-ds-console-layout]')) {
    const layout = doc.createElement('link');
    layout.rel = 'stylesheet'; layout.href = new URL('./console-layout.css', import.meta.url).href;
    layout.setAttribute('data-ds-console-layout', ''); doc.head.append(layout);
  }
  const win = doc.defaultView!;
  const tabs: string[] = [...CONSOLE_TABS], labels: Record<string, string> = { ...TAB_LABELS }, contributions = new Set<string>(), waiting = new Set<string>();
  const drawer = doc.createElement('section');
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => drawer.querySelector<T>(sel)!;
  const tabButton = (id: string) => doc.getElementById(`activity-${id}-tab`);
  drawer.id = 'ds-console'; drawer.className = 'ds-console'; drawer.hidden = true;
  drawer.setAttribute('aria-label', 'Console');
  drawer.setAttribute('data-react-root', '');
  doc.body.append(drawer);

  // ---- state ------------------------------------------------------------------------------------------------------
  // A contributed tab can be absent during startup, refresh or page teardown. Logs is only a display fallback.
  let preferredTab = read(CONSOLE_KEYS.tab);
  let tab = preferredTab && tabs.includes(preferredTab) ? preferredTab : 'log';
  let open = false, height = Number(read(CONSOLE_KEYS.height)) || DEFAULT_HEIGHT;
  const filters: Record<FilterGroup, Set<string>> = { levels: readSet(CONSOLE_KEYS.levels), sources: readSet(CONSOLE_KEYS.sources), jobStates: readSet(CONSOLE_KEYS.jobStates) };
  // A page may preset the source chips for each opening (Hands: its own lines). That selection is temporary: it is
  // never saved, and closing the console returns to the saved selection.
  let sourcePreset: string[] | null = null, sourcesTemporary = false;
  let runLines: RunLine[] = [], activity: ActivityEntry[] = [], run: RunState | null = null, cleared = Number(read(CONSOLE_KEYS.cleared)) || 0;
  /** A Debug test holds the host from its preparation to its end; the panel says so on connect and on each change. */
  let testHeld = false;
  let openJob: number | null = null, jobsScroll = 0, jobsAtEnd = true, logAlert = false, hooks: ConsoleHooks = {};
  const hiddenTabs = readSet(CONSOLE_KEYS.hidden);
  const cancelPending = new Set<number>();
  const jobListeners = new Set<(job: ConsoleJob, previous: ConsoleJob | undefined) => void>(), runLogListeners = new Set<(text: string | null) => void>();
  let jobsPart: ReturnType<typeof buildJobs> | null = null, logsPart: ReturnType<typeof buildLogs> | null = null;
  let debug: ConsoleDebug;

  // ---- view -------------------------------------------------------------------------------------------------------
  const maxHeight = () => Math.max(CONSOLE_MIN_HEIGHT, Math.round(win.innerHeight * CONSOLE_MAX_SHARE));
  /** Everything the drawer shows; the Jobs and Logs parts are rebuilt only by their own render. */
  function publish() {
    view.publish({ tab, title: labels[tab], heightMin: CONSOLE_MIN_HEIGHT, heightMax: maxHeight(), heightNow: height,
      extensions: [...contributions].map(id => ({ id, labelledBy: `activity-${id}-tab` })),
      jobs: jobsPart!, logs: logsPart!, debugIdleText: DEBUG_IDLE_TEXT });
  }
  const handlers: ConsoleHandlers = {
    hide: () => hide(),
    chip(group, id) { toggleChip(group, id); if (group === 'jobStates') renderJobs(); else renderLogs(); },
    clearLogs: () => clearLogs(),
    clearJobs: () => clearJobs(),
    async cancelJob(id) {
      cancelPending.add(id); renderJobs();
      try { await post(`/api/jobs/${id}/cancel`); } catch (error) { cancelPending.delete(id); renderJobs(); report(error); return; }
      cancelPending.delete(id);
    },
    jobToggled(id, isOpen) {
      if (!isOpen) return;
      openJob = id;
      // The jobs list sends each job's last lines only: an opened card reads its whole log once.
      const job = jobs.get(id); if (!job || job.fullLog) return;
      readJobLog(origin, job).then((text) => {
        const current = jobs.get(id);
        if (current && text.split('\n').length >= (current.lines?.length ?? 0)) { jobs.set(id, { ...current, lines: text.split('\n'), fullLog: true }); jobsChanged(); }
      }).catch(() => { /* the card keeps the lines it has */ });
    },
    copyJob: (button, event, id) => jobLogCopyHandler(button, () => readJobLog(origin, jobs.get(id)))(event),
    resizeStart(e) {
      if (e.button !== 0) return;
      e.preventDefault();
      const handle = e.currentTarget as HTMLElement;
      try { handle.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
      const startY = e.clientY, startHeight = height;
      doc.body.classList.add('ds-console-resizing');
      const move = (ev: PointerEvent) => applyHeight(startHeight + (startY - ev.clientY));
      const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); doc.body.classList.remove('ds-console-resizing'); applyHeight(height, true); };
      handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
    },
    resizeKey(e) {
      const step = { ArrowUp: 16, ArrowDown: -16, PageUp: 80, PageDown: -80 }[e.key];
      if (step) { e.preventDefault(); applyHeight(height + step, true); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); applyHeight(e.key === 'Home' ? maxHeight() : CONSOLE_MIN_HEIGHT, true); }
    },
    resizeReset: () => applyHeight(DEFAULT_HEIGHT, true),
  };
  const view: ConsoleView = requireConsoleViews().drawConsole(drawer, handlers);

  // ---- status bar items -------------------------------------------------------------------------------------------
  const barHandlers: Partial<StatusBarHandlers> = {
    tab: (id) => toggle(id),
    tabKey(event, button) {
      const next = navigateTab(event, button);
      if (!next) return;
      if (open) selectTab(next.dataset.tab!); else show(next.dataset.tab);
      next.focus();
    },
    showTab: (id, inBar) => showInBar(id, inBar),
  };
  /** More's checkbox for a tab. Hiding the tab the drawer shows closes the drawer, which would otherwise stay open with no bar item for its view. */
  function showInBar(id: string, inBar: boolean) {
    if (!tabs.includes(id) || inBar === !hiddenTabs.has(id)) return;
    if (inBar) hiddenTabs.delete(id); else hiddenTabs.add(id);
    write(CONSOLE_KEYS.hidden, JSON.stringify([...hiddenTabs]));
    if (!inBar && open && tab === id) hide(); else syncItems();
    doc.dispatchEvent(new win.CustomEvent('ds-console-tab-shown', { detail: { id, inBar } }));
  }
  function syncItems() {
    const busy = [...jobs.values()].filter(j => ['queued', 'running'].includes(j.state)).length;
    barView?.publishTabs(tabs.map((id): ConsoleTabView => {
      const shown = open && tab === id;
      return { id, label: labels[id], shown: !hiddenTabs.has(id), selected: shown, current: tab === id, tooltip: waiting.has(id) ? 'Refreshing' : `${shown ? 'Hide' : 'Show'} ${labels[id].toLowerCase()}`, disabled: waiting.has(id),
        ariaLabel: id === 'jobs' ? (busy ? `Jobs (${busy} active)` : 'Jobs') : id === 'log' ? (logAlert ? 'Logs (new errors)' : 'Logs') : undefined,
        busy: id === 'jobs' ? busy : undefined, alert: id === 'log' ? logAlert : undefined };
    }));
    // Maintenance items are disabled while a job or the running app blocks them.
    doc.xrbStatusBar?.syncBlocked?.();
  }
  /** An error arrived: the Logs item shows a red dot until the Logs tab is seen. */
  function alertError() { if (open && tab === 'log') return; logAlert = true; syncItems(); }

  // ---- drawer: open, close, tabs, height --------------------------------------------------------------------------
  function applyHeight(value: number, save = false) {
    height = Math.round(Math.min(maxHeight(), Math.max(CONSOLE_MIN_HEIGHT, value)));
    doc.documentElement.style.setProperty('--ds-console-h', `${height}px`);
    publish();
    if (save) write(CONSOLE_KEYS.height, String(height));
  }
  function selectTab(name: string, focus = false) {
    if (!tabs.includes(name)) return;
    preferredTab = name;
    write(CONSOLE_KEYS.tab, name);
    displayTab(name, focus);
  }
  function displayTab(name: string, focus = false) {
    if (tab === 'jobs' && open) jobsScroll = $('#activity-jobs').scrollTop;
    tab = name;
    publish();
    if (name === 'log') { logAlert = false; renderLogs(); }
    if (name === 'jobs') { renderJobs(); $('#activity-jobs').scrollTop = jobsAtEnd ? 0 : jobsScroll; }
    if (name === 'debug') { void debug?.ensure(); debug?.render(); }
    syncItems();
    if (focus) tabButton(name)?.focus();
  }
  function setWorkspaceScroll(opening: boolean) {
    if (doc.body.classList.contains('ds-console-open') === opening) return;
    const workspace = doc.body.querySelector<HTMLElement>(':scope > .ds-workspace-layout:not([hidden]), :scope > #hands-app > .ds-workspace-layout:not([hidden])');
    const page = doc.scrollingElement;
    const top = (opening ? page : workspace)?.scrollTop ?? 0;
    doc.body.classList.toggle('ds-console-open', opening);
    // The drawer switches the scrollport, not the reader's place in the workspace.
    if (workspace && page) (opening ? workspace : page).scrollTop = top;
  }
  function openDrawer({ sources = undefined, levels = undefined }: OpenOptions = {}) {
    const opening = !open;
    if (opening) {
      open = true; drawer.hidden = false; write(CONSOLE_KEYS.open, '1');
      applyHeight(height);
      setWorkspaceScroll(true);
      if (sources === undefined && sourcePreset) { filters.sources = new Set(sourcePreset); sourcesTemporary = true; }
    }
    if (sources !== undefined) { filters.sources = new Set(sources); sourcesTemporary = false; write(CONSOLE_KEYS.sources, JSON.stringify([...filters.sources])); }
    if (levels !== undefined) { filters.levels = new Set(levels); write(CONSOLE_KEYS.levels, JSON.stringify([...filters.levels])); }
  }
  function show(name = tab, options: OpenOptions = {}) {
    openDrawer(options);
    selectTab(name);
    renderLogs();
  }
  function hide() {
    if (!open) return;
    if (tab === 'jobs') jobsScroll = $('#activity-jobs').scrollTop;
    const restoreFocus = drawer.contains(doc.activeElement);
    open = false; drawer.hidden = true; write(CONSOLE_KEYS.open, '0');
    setWorkspaceScroll(false);
    // A temporary (page preset) source selection ends with this opening.
    if (sourcesTemporary) { filters.sources = readSet(CONSOLE_KEYS.sources); sourcesTemporary = false; }
    syncItems();
    if (restoreFocus) tabButton(tab)?.focus();
  }
  /** A status item: opens on its tab, or closes when its tab is already open. */
  function toggle(name: string) { if (open && tab === name) hide(); else show(name); }

  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    // Esc belongs to an open dialog, menu or dropdown first. A floating dialog, a running Debug test's, ignores Esc and
    // leaves the drawer beside it in use, so Esc still closes the drawer.
    if (doc.querySelector('dialog[open]:not(.ds-dialog-floating), .dropdown-list:not([hidden]), [role="menu"]:not([hidden])')) return;
    e.preventDefault(); hide();
  });
  win.addEventListener('resize', () => { if (open) applyHeight(height); else publish(); });

  // ---- filter chips -----------------------------------------------------------------------------------------------
  /** One click toggles a chip in or out of its group's selection, which is saved (unless a page preset is active). */
  function toggleChip(group: FilterGroup, value: string) {
    const set = filters[group];
    if (set.has(value)) set.delete(value); else set.add(value);
    if (group === 'sources' && sourcesTemporary) return;
    write(CONSOLE_KEYS[group], JSON.stringify([...set]));
  }

  // ---- Jobs -------------------------------------------------------------------------------------------------------
  function buildJobs() {
    const all = [...jobs.values()].filter(j => j && Number.isFinite(j.id)).sort((a, b) => b.id - a.id);
    const states = JOB_STATES.map((status) => ({ id: status, tone: JOB_TONES[status], ariaLabel: `Only ${JOB_LABELS[status]} jobs`, tooltip: `Only ${JOB_LABELS[status]} jobs`,
      count: all.filter((j) => jobState(j) === status).length, pressed: filters.jobStates.has(status) }));
    const shown = all.filter((j) => passes(filters.jobStates, jobState(j))).slice(0, SHOW_JOBS);
    const tone: Record<string, string> = { queued: 'warn', running: 'ok', done: 'ok', failed: 'err', cancelled: 'neutral' };
    const cards = shown.map((j) => {
      const state = jobState(j), active = ['running', 'queued'].includes(j.state);
      return {
        id: j.id, tone: tone[state], title: String(j.title ?? ''), open: j.id === openJob, stateClass: JOB_STATUS[state as keyof typeof JOB_STATUS].tone, stateText: JOB_STATUS[state as keyof typeof JOB_STATUS].word,
        detail: jobDetail(j, state),
        // Every running or queued job offers Cancel (the server's cancel contract); a job that cannot stop says why.
        cancel: active ? { disabled: !(j.cancellable && !j.cancelling) || cancelPending.has(j.id),
          tooltip: j.cancelling ? 'Cancelling…' : j.cancellable ? 'Cancel' : j.cancelBlocked || 'This job cannot be cancelled' } : null,
        note: j.startedMs ? duration((j.endedMs ?? Date.now()) - (j.state === 'queued' ? j.queuedMs ?? j.startedMs : j.startedMs)) : '',
        lines: (j.lines ?? []).join('\n'),
      };
    });
    return { states, cards, emptyText: all.length ? 'No jobs match these filters.' : 'No jobs yet.', clearDisabled: !all.some((j) => ['done', 'failed', 'cancelled'].includes(j.state)) };
  }
  function renderJobs() {
    // Each tab's panel is its one scroll container, between the toolbar and the status bar.
    const scroller = $('#activity-jobs');
    const visible = open && tab === 'jobs';
    const scroll = visible ? scroller.scrollTop : jobsScroll;
    const atEnd = visible ? scroll <= 4 : jobsAtEnd;
    jobsPart = buildJobs();
    if (!logsPart) logsPart = buildLogs();
    publish();
    // Newest first: a list scrolled to its top stays there as new jobs arrive.
    if (visible) scroller.scrollTop = atEnd ? 0 : scroll;
    jobsScroll = visible ? scroller.scrollTop : scroll; jobsAtEnd = atEnd;
    syncItems();
  }
  let jobsFrame = 0;
  /** Repaints Jobs (and the job lines in Logs) on the next frame; job output arrives many times a second. */
  function jobsChanged() { if (!jobsFrame) jobsFrame = win.requestAnimationFrame(() => { jobsFrame = 0; renderJobs(); renderLogs(); }); }
  let maintenance: MaintenanceSummary | null = null, clearGeneration = 0;
  /** The jobs revision of the last jobs read, null before it answers (see missedJobs in the panel). */
  let jobsRevision: string | null = null;
  const rememberMaintenance = (summary: MaintenanceSummary | null | undefined) => { maintenance = newerMaintenance(maintenance, summary); };
  async function clearJobs() {
    try {
      const r = await post('/api/jobs/clear');
      clearGeneration++;
      rememberMaintenance(r.latestMaintenance);
      // The store is shared with the page: replace its contents, never the Map itself.
      const keep = new Map<number, ConsoleJob>(r.jobs.map((j: ConsoleJob) => [j.id, snapshotJob(j, jobs.get(j.id))]));
      jobs.clear(); for (const [id, job] of keep) jobs.set(id, job);
      renderJobs(); renderLogs();
    } catch (error) { report(error); }
  }
  /** Shows the console on Jobs with that job's output open, scrolled into view. */
  function showJob(id: number | string) {
    const job = jobs.get(Number(id));
    if (!job) return false;
    openJob = job.id;
    // A state filter that hides the job lets its state through too.
    const state = jobState(job);
    if (!passes(filters.jobStates, state)) { filters.jobStates.add(state); write(CONSOLE_KEYS.jobStates, JSON.stringify([...filters.jobStates])); }
    show('jobs'); renderJobs();
    win.requestAnimationFrame(() => {
      const list = $('#activity-jobs'), card = list.querySelector(`details[data-job="${job.id}"]`)?.closest('.item');
      if (!card) return;
      list.scrollTop += card.getBoundingClientRect().top - list.getBoundingClientRect().top;
      jobsScroll = list.scrollTop; jobsAtEnd = jobsScroll <= 4;
      card.scrollIntoView({ block: 'nearest' });
    });
    return true;
  }

  // ---- Logs -------------------------------------------------------------------------------------------------------
  function allLogEntries() {
    const app = logEntries(runLines, { startedMs: run?.startedMs ?? null });
    const hands = activity.map(e => ({ at: e.time, source: e.source, badge: e.source === 'hands' ? 'Hands' : 'Panel', level: e.level, count: 1, text: e.text }));
    const merged: LogEntry[] = [...app, ...hands, ...jobLogEntries(jobs.values(), cleared)];
    merged.forEach((e, i) => { e.seq = i; });
    return merged.sort((a, b) => a.at - b.at || a.seq! - b.seq!);
  }
  function buildLogs() {
    const all = allLogEntries();
    // Keep a configured input plugin's chip visible even before it emits anything (e.g. display startup failed).
    // Hand-related plugins log under the one Hands chip; other plugins' debug output gets a chip each.
    const configured = (hooks.debugSources?.() ?? []).filter(name => !isHandsSource(name)).map(name => `${name} debug`);
    const observed = all.filter((e) => e.debug && e.source !== 'hands').map((e) => e.source);
    const debugSources = [...new Set([...configured, ...observed])];
    // Counts follow the other group's selection, so each chip says how many lines it would show.
    const byLevel = all.filter((e) => passes(filters.sources, e.source)), bySource = all.filter((e) => passes(filters.levels, e.level));
    const sourceCount = (id: string) => bySource.reduce((n, e) => n + (e.source === id ? e.count : 0), 0);
    const entries = all.filter((e) => passes(filters.levels, e.level) && passes(filters.sources, e.source)).slice(-SHOW_ENTRIES);
    return {
      sources: LOG_SOURCES.map(([id, label]) => ({ id, label, ariaLabel: `Only ${label}`, tooltip: `Only ${label}`, count: sourceCount(id), pressed: filters.sources.has(id) })),
      debugSources: debugSources.map((id) => ({ id, label: debugSourceLabel(id), ariaLabel: `Only ${debugSourceLabel(id)}`,
        tooltip: `Only ${debugSourceLabel(id)}${observed.includes(id) ? '' : ' (none yet; the host must start successfully)'}`, count: sourceCount(id), pressed: filters.sources.has(id) })),
      levels: LEVELS.map(([id, tone, name]) => ({ id, tone: tone || undefined, ariaLabel: `Only ${name}`, tooltip: `Only ${name}`,
        count: byLevel.reduce((n, e) => n + (e.level === id ? e.count : 0), 0), pressed: filters.levels.has(id) })),
      // Row tags start with a capital letter (Host, Panel, Dev, Hands, Jobs), the rest kept as the source names it.
      rows: entries.map((e) => ({ level: e.level, source: e.source, badge: e.badge ? tagText(e.badge) : '', text: e.text, count: e.count, time: clock(e.last ?? e.at) })),
      emptyText: all.length ? 'No log entries match these filters.' : 'No logs yet.',
      // Clear stays in place and is disabled while there is nothing to clear, so the toolbar never shifts.
      clearDisabled: all.length === 0,
    };
  }
  function renderLogs() {
    const scroller = $('#activity-log');
    // Logs stays pinned to its newest line while it was already at the end.
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 20;
    logsPart = buildLogs();
    // The dot points at the log list, so it goes out once the list is empty: a clear, a new run or a restart can empty it
    // while Logs is not the open tab.
    if (logAlert && logsPart.clearDisabled) { logAlert = false; syncItems(); }
    if (!jobsPart) jobsPart = buildJobs();
    publish();
    if (atEnd) scroller.scrollTop = scroller.scrollHeight;
  }
  async function clearLogs() {
    // Clears at once; the server is told afterwards and the lines come back only if that fails.
    const previous = { runLines, activity, cleared };
    runLines = []; activity = []; cleared = Date.now(); write(CONSOLE_KEYS.cleared, String(cleared));
    renderLogs();
    try { await Promise.all([post('/api/run/clear-log'), post('/api/activity/clear')]); }
    catch (error) { runLines = [...previous.runLines, ...runLines]; activity = [...previous.activity, ...activity]; renderLogs(); report(error); }
  }

  // The first drawing exists before the Debug tab adopts its nodes.
  jobsPart = buildJobs(); logsPart = buildLogs();
  publish();
  debug = createConsoleDebug({ origin, elements: { box: $('#run-debug'), profile: $('#run-debug-profile'), empty: $('#run-debug-empty'), card: $('#run-card'), none: $('#run-debug-none'), warn: $('#run-warning'), note: $('#run-note') } });
  barView?.setHandlers?.(barHandlers);


  // ---- data and live events ---------------------------------------------------------------------------------------
  async function get(route: string) { const r = await fetch(new URL(route, origin), { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
  async function post(route: string, body = {}) {
    const r = await fetch(new URL(route, origin), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
    return data;
  }
  function report(error: unknown) { hooks.report ? hooks.report(error) : console.warn(error); }
  const pageReady = whenPageReady(doc);
  const readJobs = async () => {
    const generation = clearGeneration;
    const { jobs: list, latestMaintenance, revision } = await get('/api/jobs');
    // Clear removed the terminal rows against which a stale running snapshot would otherwise be compared.
    if (clearGeneration !== generation) return;
    jobsRevision = revision ?? null;
    rememberMaintenance(latestMaintenance);
    for (const j of list) jobs.set(j.id, snapshotJob(j, jobs.get(j.id)));
    renderJobs(); renderLogs();
  };
  const readRun = () => get('/api/run').then(({ state, log }) => {
    run = state; debug.setRun(state); syncItems();
    // Lines that arrived over the stream while this read was in flight stay after the retained ones.
    runLines = [...(log ?? []).map((text: string) => ({ text, at: null })), ...runLines];
    for (const fn of runLogListeners) fn(null);
    renderLogs();
  });
  function addActivity(entry: ActivityEntry) {
    if (activity.some(e => e.id === entry.id)) return;
    activity.push(entry);
    if (activity.length > KEEP_LINES) activity.splice(0, activity.length - KEEP_LINES);
    if (entry.level === 'err') alertError();
    renderLogs();
  }
  const readActivity = () => get('/api/activity').then(({ entries }: { entries: ActivityEntry[] }) => { activity = [...entries, ...activity.filter(e => !entries.some(x => x.id === e.id))]; renderLogs(); });
  // A page whose own content needs the jobs (Apps) starts that read itself instead of waiting for the page to be shown:
  // waiting on each other ended only when the fallback timer fired. The run log, activity and event stream still wait.
  let startJobsNow: () => void = () => {};
  const jobsReady = Promise.race([pageReady, new Promise<void>(resolve => { startJobsNow = resolve; })]).then(readJobs);
  jobsReady.catch(() => {});
  const runReady = pageReady.then(readRun).catch(() => {});
  const activityReady = pageReady.then(readActivity).catch(() => {});
  /**
   * Reads jobs, the run log and activity again after the panel restarted without the page reloading. The old process's
   * log lines are dropped: the new panel starts with none, and its own lines arrive over the reopened stream.
   */
  async function refreshData() {
    runLines = []; jobs.clear();
    await Promise.all([readJobs(), readRun(), readActivity()]);
  }

  let detach = () => {}, own: EventSource | null = null, disposed = false, current: EventSource | null = null;
  /** Listens to a live event stream (the console's own, or the page's when it has one). */
  function useEvents(es: EventSource) {
    detach();
    if (own && own !== es) { own.close(); own = null; }
    // Other page modules (the development reload) listen on this same stream instead of opening one more connection.
    current = es;
    doc.dispatchEvent(new win.CustomEvent('ds-events', { detail: es }));
    const ctl = new AbortController();
    const on = <T = unknown>(type: string, fn: (data: T) => void) => es.addEventListener(type, (e) => { try { fn(JSON.parse((e as MessageEvent).data) as T); } catch (error) { console.warn(error); } }, { signal: ctl.signal });
    on('job', (j: ConsoleJob) => {
      if (isMaintenanceAttempt(j)) rememberMaintenance({ id: j.id, kind: j.kind, state: j.state });
      const previous = jobs.get(j.id), prev = sameJobInstance(j, previous) ? previous : undefined;
      // A reconnect snapshot can bring its own lines. Never inherit lines from the preceding panel's reused ID.
      const job = { ...j, lines: Array.isArray(j.lines) ? j.lines : prev?.lines ?? [] };
      jobs.set(j.id, job);
      if (!job.background && job.state === 'failed' && prev?.state !== 'failed') alertError();
      for (const fn of jobListeners) fn(job, prev);
      jobsChanged();
    });
    on('job-line', ({ id, instance, text }: { id: number; instance?: unknown; text: string }) => {
      // A first line can arrive before the request returns. Keep it only for the job instance that produced it.
      let j = jobs.get(id);
      if (!j || instance && instance !== j.instance) { j = { id, instance, state: 'running', lines: [] }; jobs.set(id, j); }
      if (!Array.isArray(j.lines)) j.lines = [];
      // The server's rules: per-file output never pushes out the plan, warnings, measurements or the final error, and a
      // packager's per-entry lines keep one per whole percent. The stage comes from the lines themselves, as they arrive.
      const stage = pipelineStage(text);
      if (stage) j.lineStage = stage;
      appendJobLine(j.lines!, text, j.lineStage ?? j.stage ?? null, MAX_JOB_LINES);
      jobsChanged();
    });
    on('run-log', (text: string) => {
      runLines.push({ text, at: Date.now() });
      if (runLines.length > KEEP_LINES) runLines.splice(0, runLines.length - KEEP_LINES);
      if (lineLevel(text) === 'err') alertError();
      for (const fn of runLogListeners) fn(text);
      renderLogs();
    });
    on('activity', addActivity);
    on('run', (r: RunState) => {
      // A new run starts with an empty log, as the host does.
      if (r.phase === 'starting' && r.startedMs !== run?.startedMs) runLines = [];
      run = r; debug.setRun(r); renderLogs(); syncItems();
    });
    on('debug-test-hold', ({ held }: { held?: unknown }) => { testHeld = !!held; syncItems(); });
    on('run-settings-changed', ({ projectId }: { projectId?: string }) => debug.settingsChanged(projectId));
    on('plugins-changed', () => debug.pluginsChanged());
    detach = () => ctl.abort();
  }
  function connect() {
    if (!events) return;
    own?.close();
    const url = new URL('/api/events', origin);
    // Before the jobs read answers, an empty revision: the stream opens without waiting for the read, so the panel
    // cannot know which of the two it served first and sends every job.
    url.searchParams.set('jobs', jobsRevision ?? '');
    own = new win.EventSource(url);
    useEvents(own);
    own.onerror = () => { /* EventSource reconnects by itself */ };
  }
  win.addEventListener('pagehide', () => { if (own) { own.close(); } });
  win.addEventListener('pageshow', (event: PageTransitionEvent) => { if (event.persisted && own) connect(); });
  // The stream also waits for a page loaded out of sight to be shown, so a prerendered page holds no connection.
  // What was sent while it waited is read again, as after a restart.
  const loadedHidden = !!doc.prerendering;
  void pageReady.then(() => whenShown(doc)).then(() => {
    if (disposed) return;
    connect();
    // After the first reads settle: a read-again beside them would add the server's run log to the page twice.
    if (loadedHidden) void Promise.allSettled([jobsReady, runReady, activityReady]).then(() => { if (!disposed) return refreshData().catch(() => {}); });
  });

  // ---- start ------------------------------------------------------------------------------------------------------
  if (read(CONSOLE_KEYS.open) === '1') openDrawer(); else applyHeight(height);
  displayTab(tab);
  const api: Omit<ConsoleApi, 'dispose'> & Partial<Pick<ConsoleApi, 'dispose'>> = {
    element: drawer,
    /** Owned contribution mounts; only core controls drawer state and focus. */
    registerTab({ id, label, waiting: standsIn = false }: { id: string; label: string; waiting?: boolean }) {
      if (!/^[a-z][a-z0-9-]{0,80}$/.test(id) || tabs.includes(id) || typeof label !== 'string' || !label.trim() || label.length > 60) throw new Error('Invalid or duplicate console tab');
      tabs.push(id); labels[id] = label; contributions.add(id);
      if (standsIn) waiting.add(id);
      publish();
      const panel = $(`#activity-${id}`), actions = $(`#activity-${id}-actions`), center = $(`#activity-${id}-center`), strip = $(`[data-console-strip="${id}"]`);
      // A stand-in opens too: a page a restart reloaded keeps the tab the drawer showed instead of falling back to Logs.
      if (preferredTab === id) displayTab(id); else syncItems();
      return { body: panel, toolbar: actions, center, strip, show: () => show(id),
        setWaiting(value: boolean) { if (value) waiting.add(id); else waiting.delete(id); syncItems(); },
        get inBar() { return !hiddenTabs.has(id); },
        dispose({ replaced = false }: { replaced?: boolean } = {}) {
        if (!contributions.has(id)) return;
        // A stand-in replaced by the extension's own tab keeps the view: the new tab registers at once.
        if (tab === id && !replaced) displayTab('log', doc.activeElement === tabButton(id) || drawer.contains(doc.activeElement));
        tabs.splice(tabs.indexOf(id), 1); delete labels[id]; contributions.delete(id); waiting.delete(id);
        publish(); syncItems();
      } };
    },
    /** The jobs store, shared with the page that passed it. */
    jobs,
    get latestMaintenance() {
      // Apps also inserts job status directly from action responses, sometimes before its stream connects.
      let latest = maintenance;
      for (const j of jobs.values()) if (isMaintenanceAttempt(j)) latest = newerMaintenance(latest, j);
      return latest;
    },
    jobsReady, runReady, activityReady, refreshData,
    /** The jobs revision of the last jobs read; a page that opens its own stream names it as `jobs` (see connect). */
    get jobsRevision() { return jobsRevision; },
    /** Starts the jobs read now; the page asks when its own content needs it before the page is shown. */
    startJobsNow: () => startJobsNow(),
    /** Lists a line this page just added to /api/activity: it can land between the first read and the stream's connection. */
    addActivity,
    debug,
    get open() { return open; },
    get tab() { return tab; },
    /** The event stream the console listens to (its own or the page's), or null before it connects. */
    get events() { return current; },
    /** Whether an app runs (or is starting or stopping) or a Debug test holds the host: Rebuild waits, Update queues. */
    get appRunning() { return testHeld || !!run && run.phase !== 'idle'; },
    /** Whether an app has started and not begun stopping, or a Debug test holds the host: only then does Restart wait. */
    get appStarted() { return testHeld || run?.phase === 'running'; },
    get filters() { return { levels: [...filters.levels], sources: [...filters.sources], jobStates: [...filters.jobStates] }; },
    /** Shows the console on a tab; `levels` / `sources` set those chips (and save them). */
    show, hide, toggle, selectTab, showJob, useEvents,
    jobsChanged,
    /** Repaints Logs (a page's configured debug sources changed). */
    logsChanged: renderLogs,
    /** The raw run log lines, oldest first. */
    runLines: () => runLines.map(line => line.text),
    /** `fn(job, previous)` after each live job update. */
    onJob(fn: (job: ConsoleJob, previous: ConsoleJob | undefined) => void) { jobListeners.add(fn); return () => jobListeners.delete(fn); },
    /** `fn(text)` after each live run log line; `fn(null)` once the retained log has loaded. */
    onRunLog(fn: (text: string | null) => void) { runLogListeners.add(fn); return () => runLogListeners.delete(fn); },
    /**
     * Page hooks: `debugSources()` (plugin names whose debug chips show before they log), `report(error)`,
     * `sourcePreset` (source chips selected for each opening on this page, never saved).
     */
    configure(next: ConsoleHooks) {
      hooks = { ...hooks, ...next };
      if ('sourcePreset' in next) {
        sourcePreset = next.sourcePreset?.length ? [...next.sourcePreset] : null;
        // Already shown (it was open when the page loaded): this showing counts as an opening on this page.
        if (open && sourcePreset) { filters.sources = new Set(sourcePreset); sourcesTemporary = true; }
      }
      renderLogs();
    },
  };
  api.dispose = () => {
    disposed = true;
    detach(); own?.close(); own = null; drawer.remove();
    setWorkspaceScroll(false);
    view.dispose();
    barView?.publishTabs(null);
    delete doc.xrbConsole;
  };
  doc.xrbConsole = api;
  return api as ConsoleApi;
}
