// The panel's console: one drawer above the status bar on every page, with three tabs.
//   Jobs   the panel's jobs, newest first: state, step and time, output with copy, Cancel; Clear removes finished ones.
//   Logs   one time-ordered list from the app's run log (App, Panel and plugin debug sources), the Hands history
//          (/api/activity) and job start/finish lines (Jobs).
//   Debug  the running app's live Debug widgets (console-debug.js).
// The status bar's Jobs, Logs and Debug items open it on that tab. Every chip group filters the same way: nothing
// selected shows everything; selected chips show only their items (OR within a group, AND across groups).
// The console owns the jobs store; a page (Apps) passes its own Map so both read and write one set of jobs.
import { iconSvg } from './design-system.js';
import { followLog, installJobLogCopy, readJobLog } from './job-log.js';
import { createConsoleDebug, DEBUG_IDLE_TEXT } from './console-debug.js';
import { applyTabOrder } from './tab-reorder.js';
import { MAX_JOB_LINES, appendJobLine, isMaintenanceAttempt, pipelineStage, queuedJobText } from './job-lines.js';

// A list/clear reply can arrive after a newer stream event, including a later state of the same job.
const maintenanceRank = state => state === 'queued' ? 0 : state === 'running' ? 1 : 2;
const newerMaintenance = (current, candidate) => candidate && (!current || candidate.id > current.id ||
  candidate.id === current.id && maintenanceRank(candidate.state) > maintenanceRank(current.state)) ? candidate : current;
const snapshotJob = (snapshot, live) => ({
  ...(live?.kind && maintenanceRank(live.state) > maintenanceRank(snapshot.state) ? live : snapshot),
  lines: live?.lines?.length ? live.lines : snapshot.lines ?? [],
});

/**
 * Resolves once the page has loaded and shown its own content (the page loader's pending mark is gone), or after
 * `fallbackMs`. The status bar and console start their requests then: a browser allows only a few connections per
 * origin, and their reads and event stream must never queue a page's own content behind them.
 */
export function whenPageReady(doc = document, fallbackMs = 3000) {
  const win = doc.defaultView;
  const ready = () => doc.readyState === 'complete' && !doc.body?.hasAttribute('data-page-shell-pending');
  if (ready()) return Promise.resolve();
  return new Promise((resolve) => {
    let observer = null, timer = 0;
    const finish = () => { observer?.disconnect(); win.removeEventListener('load', check); win.clearTimeout(timer); resolve(); };
    function check() { if (ready()) finish(); }
    if (doc.body && win.MutationObserver) { observer = new win.MutationObserver(check); observer.observe(doc.body, { attributes: true, attributeFilter: ['data-page-shell-pending'] }); }
    win.addEventListener('load', check);
    timer = win.setTimeout(finish, fallbackMs);
  });
}

export const CONSOLE_TABS = Object.freeze(['jobs', 'log', 'debug']);
const TAB_LABELS = { jobs: 'Jobs', log: 'Logs', debug: 'Debug' };
/** Browser storage keys. The tab key predates the drawer (it chose the Apps page's Activity tab). */
export const CONSOLE_KEYS = Object.freeze({ tab: 'panel.activityTab', open: 'panel.activityOpen', height: 'panel.activityHeight',
  levels: 'panel.logLevels', sources: 'panel.logSources', jobStates: 'panel.jobStates', cleared: 'panel.logsClearedAt' });
export const CONSOLE_MIN_HEIGHT = 160;
export const CONSOLE_MAX_SHARE = 0.7;
const DEFAULT_HEIGHT = 320;
// Jobs chips follow a job's life, then end with the problem, like Logs ends with Errors: queued, running, done, cancelled, failed.
const JOB_STATES = ['queued', 'running', 'done', 'cancelled', 'failed'];
const JOB_TONES = { queued: 'warn', running: 'accent', done: 'success', failed: 'error', cancelled: 'neutral' };
const JOB_LABELS = { queued: 'queued', running: 'running', done: 'completed', failed: 'failed', cancelled: 'cancelled' };
const LEVELS = [['info', '', 'messages'], ['warn', 'warn', 'warnings'], ['err', 'error', 'errors']];
/** The fixed log sources, in chip order; plugin debug output adds one chip per plugin as it appears. */
// App and Hands first (what you watch), then Jobs you started, then the panel's own lines last.
export const LOG_SOURCES = Object.freeze([['app', 'App'], ['hands', 'Hands'], ['jobs', 'Jobs'], ['panel', 'Panel']]);
const KEEP_LINES = 1000, SHOW_ENTRIES = 300, SHOW_JOBS = 12;
const ERROR_TEXT = /\b(error|crash|failed|fail:)\b/i;

/** A log row's source tag: the first letter capitalised, the rest as is. */
const tagText = (badge) => { const text = String(badge); return text.charAt(0).toUpperCase() + text.slice(1); };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dur = (ms) => (ms < 60000 ? `${(ms / 1000).toFixed(0)} s` : `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s`);
const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour12: false });
const read = (key, fallback = null) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable: this page only */ } };
const readSet = (key) => { try { const v = JSON.parse(localStorage.getItem(key) ?? '[]'); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } };
/** Sets a chip's count, keeping room for the most digits it has shown so the chip row never shifts. */
function setCount(element, value) {
  const text = String(value), digits = Math.max(Number(element.dataset.digits) || 1, text.length);
  element.textContent = text; element.dataset.digits = String(digits); element.style.minWidth = `${digits}ch`;
}
export const jobState = (job) => (job.cancelled ? 'cancelled' : job.state);
/** Inverted filters: an empty selection lets everything through; otherwise only selected values pass. */
export const passes = (selected, value) => selected.size === 0 || selected.has(value);

/** Log source names shown to people: the hand tracking plugin logs as "tracker" but is Hands everywhere else, and the
 *  app's dev server output is the App's. */
const LOG_SOURCE_LABELS = { tracker: 'Hands', hands: 'Hands', dev: 'App' };
/** Hand-related run log sources (the hand tracking plugin and its debug output) belong to the one Hands source. */
const isHandsSource = (src) => logSourceLabel(String(src).replace(/ debug$/, '')) === 'Hands';
const logSourceLabel = (source) => LOG_SOURCE_LABELS[source] ?? source;
/** A plugin's debug source ("tracker debug") as its chip label ("Hands debug"). */
const debugSourceLabel = (source) => `${logSourceLabel(source.replace(/ debug$/, ''))} debug`;

/**
 * Run log lines -> entries like a game engine's console: one entry per message, the untagged lines after a message
 * (multi-line output such as a tracker's profiling report) belong to it. Recognised:
 *   "   12.345 [host] text"                  host log: seconds since start, source
 *   "[2026-10-09 15:26:46.795] [info] text"  a display runtime: wall clock, level
 *   "[panel] text", "[dev] text"            panel and dev server (source Panel)
 * Each line may carry `at` (when it arrived); older lines are placed by their own time or the run's start.
 */
export function logEntries(lines, { startedMs = null, now = Date.now() } = {}) {
  const entries = [];
  const text = (s) => s.replace(/^[\t ]+/, '');
  let lastAt = startedMs ?? now;
  for (const line of lines) {
    const raw = typeof line === 'string' ? line : line.text;
    let at = typeof line === 'string' ? null : line.at ?? null;
    // Dev tools such as Vite colour terminal output; control sequences have no place in the HTML log.
    const l = String(raw).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
    let m, entry = null;
    if ((m = l.match(/^\s*(\d+\.\d{3}) \[([^\]]+)\] ?(.*)$/))) {
      entry = { src: m[2], text: text(m[3]) };
      if (at === null && startedMs !== null) at = startedMs + Number(m[1]) * 1000;
    } else if ((m = l.match(/^\[(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d[.\d]*)\] \[(\w+)\] ?(.*)$/))) {
      entry = { src: `runtime ${m[3]}`, text: text(m[4]) };
      if (at === null) { const parsed = Date.parse(`${m[1]}T${m[2]}`); if (Number.isFinite(parsed)) at = parsed; }
    } else if ((m = l.match(/^\[(panel|dev)\] ?(.*)$/))) entry = { src: m[1], text: text(m[2]) };
    // A display runtime's own lines, e.g. "[client][7212][42396] send: keepalive to server"
    else if ((m = l.match(/^\[([A-Za-z][\w-]*)\]((?:\[[^\]]*\])*) ?(.*)$/))) entry = { src: `runtime ${m[1]}`, text: text(m[3]) };
    else if (entries.length) { entries[entries.length - 1].text += `\n${text(l)}`; continue; }
    else entry = { src: '', text: text(l) };
    entry.at = at ?? lastAt; lastAt = entry.at;
    entries.push(entry);
  }
  // Collapse repeats: the same message right after itself -> one row xN.
  const collapsed = [];
  for (const e of entries) {
    const prev = collapsed[collapsed.length - 1];
    if (prev && prev.src === e.src && prev.text === e.text) { prev.count++; prev.last = e.at; }
    else collapsed.push({ ...e, count: 1, last: e.at });
  }
  for (const e of collapsed) {
    const s = `${e.src} ${e.text}`;
    e.level = ERROR_TEXT.test(s) ? 'err' : /\b(warn|warning)\b/i.test(s) ? 'warn' : 'info';
    e.debug = / debug$/.test(e.src);
    e.source = isHandsSource(e.src) ? 'hands' : e.debug ? e.src : e.src === 'panel' ? 'panel' : 'app';
    // short source badge: "tracker debug" -> "Hands", "display-runtime 2" -> "display-runtime"
    e.badge = logSourceLabel(e.src.replace(/ debug$/, '').replace(/\.dll\b.*/, '').replace(/ \d+$/, ''));
  }
  return collapsed;
}

/** Job start and end as log lines, from the jobs store (so Clear finished removes their lines too). */
export function jobLogEntries(jobs, since = 0) {
  const out = [];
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
 * The list item every job uses: a coloured stripe, a title with a small detail line under it, the state with Cancel
 * and the time on the right, and the output below (HTML strings, already escaped by the caller).
 */
function item({ tone, title, detail = '', value = '', note = '', body = '' }) {
  return `<div class="item tone-${tone}">
      <span class="stripe"></span>
      <div class="main"><div class="title">${title}</div>${detail ? `<div class="detail">${detail}</div>` : ''}</div>
      <div class="aside">${value ? `<div class="value">${value}</div>` : ''}${note ? `<div class="detail">${note}</div>` : ''}</div>
      ${body ? `<div class="body">${body}</div>` : ''}
    </div>`;
}

/**
 * Reconciles the job list with new markup, keyed by job id: unchanged parts stay the same elements, changed text is
 * replaced in place, and a log follows new output only while it was already scrolled to its end. Returns the
 * elements that are new (cards, or a card's replaced action buttons) so their handlers are wired once.
 */
function patchJobCards(list, markup) {
  const template = list.ownerDocument.createElement('template');
  template.innerHTML = markup;
  const next = [...template.content.children], wire = [];
  const key = el => el.querySelector?.('details[data-job]')?.dataset.job ?? null;
  const old = new Map([...list.children].map(el => [key(el), el]).filter(([k]) => k));
  const swap = (a, b) => { a.replaceWith(b); wire.push(b); };
  const kept = next.map(card => {
    const previous = old.get(key(card));
    if (!previous || previous.className !== card.className) {
      wire.push(card);
      const pre = card.querySelector('pre.log'); if (pre) requestAnimationFrame(() => followLog(pre).toEnd());
      return card;
    }
    const main = [previous.querySelector('.main'), card.querySelector('.main')];
    if (main[0].innerHTML !== main[1].innerHTML) swap(...main);
    const aside = [previous.querySelector('.aside'), card.querySelector('.aside')];
    const value = [aside[0].querySelector('.value'), aside[1].querySelector('.value')];
    const pill = value.map(v => v?.querySelector('.state')?.outerHTML), x = value.map(v => v?.querySelector('[data-job-cancel]'));
    if (pill[0] !== pill[1] || !!x[0] !== !!x[1]) swap(aside[0], aside[1]);
    else {
      // Same status: keep the cancel button element (and its hover); copy its state; update the duration text.
      if (x[0] && x[1]) { x[0].disabled = x[1].disabled; x[0].dataset.tooltip = x[1].dataset.tooltip; }
      const note = [aside[0].querySelector(':scope > .detail'), aside[1].querySelector(':scope > .detail')];
      if (note[0] && note[1] && note[0].textContent !== note[1].textContent) note[0].textContent = note[1].textContent;
    }
    const pre = previous.querySelector('pre.log'), text = card.querySelector('pre.log')?.textContent ?? '';
    // New output is followed only while the log is at its end; scrolled up, its arrow jumps back to the latest line.
    if (pre && pre.textContent !== text) followLog(pre).show(text);
    return previous;
  });
  if (!next.length) { list.innerHTML = markup; return { querySelectorAll: () => [] }; }
  // Put the cards in order without moving the ones already in place.
  kept.forEach((card, index) => { if (list.children[index] !== card) list.insertBefore(card, list.children[index] ?? null); });
  while (list.children.length > kept.length) list.lastElementChild.remove();
  return { querySelectorAll: selector => wire.flatMap(el => [...(el.matches(selector) ? [el] : []), ...el.querySelectorAll(selector)]) };
}

const chip = (attrs, inner, kind = '') => `<button type="button" class="log-filter ${kind}xrb-filter-chip" aria-pressed="false" ${attrs}>${inner}</button>`;
const counted = (label = '') => `${label ? `<span class="xrb-filter-label">${label}</span>` : '<span class="ico xrb-filter-indicator" aria-hidden="true"></span>'}<span class="n xrb-filter-count">0</span>`;
// Logs chips: the sources first, then a wider gap, then Messages, Warnings and Errors.
const levelChips = levels => levels.map(([level, tone, name]) => chip(`data-level="${level}"${tone ? ` data-tone="${tone}"` : ''} aria-label="Only ${name}" data-tooltip="Only ${name}"`, counted())).join('');
function drawerMarkup() {
  const tab = (id, selected) => `<button type="button" class="activity-tab" role="tab" id="activity-${id}-tab" data-tab="${id}" aria-controls="activity-${id}" aria-selected="${selected}" tabindex="${selected ? 0 : -1}">${TAB_LABELS[id]}</button>`;
  return `<div class="xrb-console-resize" role="separator" aria-orientation="horizontal" aria-label="Resize console" tabindex="0"></div>
    <div class="xrb-tab-toolbar">
      <div class="activity-tabs" role="tablist" aria-label="Console" data-xrb-tabs-order="console" data-xrb-tabs-order-shared>${CONSOLE_TABS.map((id, i) => tab(id, i === 0)).join('')}</div>
      <div class="xrb-tab-toolbar-center">
        <div id="activity-log-filters" class="log-filters xrb-console-filters" hidden>
          <div id="log-sources" class="xrb-filter-group" role="group" aria-label="Log sources">${LOG_SOURCES.map(([id, label]) => chip(`data-source="${id}" aria-label="Only ${label}" data-tooltip="Only ${label}"`, counted(label))).join('')}<span id="log-debug" class="log-debug" role="group" aria-label="Plugin debug messages" hidden></span></div>
          <div class="xrb-filter-group" role="group" aria-label="Log levels">${levelChips(LEVELS)}</div>
        </div>
        <div id="activity-debug-filters" class="log-filters xrb-console-filters" hidden><span id="run-debug-profile"></span></div>
        <div id="activity-jobs-filters" class="log-filters xrb-filter-group" role="group" aria-label="Jobs by status" hidden>${JOB_STATES.map(s => chip(`data-state="${s}" data-tone="${JOB_TONES[s]}" aria-label="Only ${JOB_LABELS[s]} jobs" data-tooltip="Only ${JOB_LABELS[s]} jobs"`, counted(), 'job-filter ')).join('')}</div>
      </div>
      <div class="xrb-tab-toolbar-end">
        <span id="activity-log-actions" hidden><button type="button" class="xrb-icon-button xrb-console-clear log-clear" id="log-clear" aria-label="Clear logs" data-tooltip="Clear" aria-disabled="true">${iconSvg('close')}</button></span>
        <span id="activity-debug-actions" hidden></span>
        <span id="activity-jobs-actions" hidden><button type="button" class="xrb-icon-button xrb-console-clear" id="jobs-clear" aria-label="Clear jobs" data-tooltip="Clear">${iconSvg('close')}</button></span>
        <button type="button" class="xrb-icon-button card-collapse xrb-console-close" aria-label="Hide console" data-tooltip="Hide"><span class="card-chevron" aria-hidden="true"></span></button>
      </div>
    </div>
    <div class="xrb-console-body">
      <div id="activity-jobs" role="tabpanel" aria-labelledby="activity-jobs-tab" hidden><div id="jobs" class="list"></div></div>
      <div id="activity-log" role="tabpanel" aria-labelledby="activity-log-tab" hidden>
        <div id="run-log" class="console" role="log" aria-live="off" hidden></div>
        <div id="log-empty" class="empty-note">No logs yet.</div>
      </div>
      <div id="activity-debug" role="tabpanel" aria-labelledby="activity-debug-tab" hidden>
        <div id="run-card" class="xrb-console-debug-card" hidden>
          <div id="run-warning" class="warning" hidden></div>
          <p id="run-note" class="empty-note" hidden></p>
          <div id="run-debug" class="run-debug app-debug-grid"></div>
          <p id="run-debug-empty" class="empty-note" hidden></p>
        </div>
        <section id="run-hand-timeline" class="xrb-console-debug-card xrb-stack" aria-label="Hand timeline" hidden></section>
        <p id="run-debug-none" class="empty-note">${DEBUG_IDLE_TEXT}</p>
      </div>
    </div>`;
}

/**
 * Mounts the console once per document beside the status bar `bar`. Options: `jobs` (a Map to share as the jobs
 * store), `events` (false: the page hands over its own EventSource with useEvents). Returns the console API, also
 * available as `document.xrbConsole`.
 */
export function mountConsole(doc = document, { bar = null, origin = location.origin, jobs = new Map(), events = true } = {}) {
  if (doc.xrbConsole) return doc.xrbConsole;
  // Only panel pages that mount the drawer need this layout; keep it out of packaged setup's audited cascade.
  if (!doc.head.querySelector('link[data-xrb-console-layout]')) {
    const layout = doc.createElement('link');
    layout.rel = 'stylesheet'; layout.href = new URL('./console-layout.css', import.meta.url).href;
    layout.setAttribute('data-xrb-console-layout', ''); doc.head.append(layout);
  }
  const win = doc.defaultView;
  const tabs = [...CONSOLE_TABS], labels = { ...TAB_LABELS }, contributions = new Map();
  const $ = (sel) => drawer.querySelector(sel);
  const drawer = doc.createElement('section');
  drawer.id = 'xrb-console'; drawer.className = 'xrb-console'; drawer.hidden = true;
  drawer.setAttribute('aria-label', 'Console');
  drawer.innerHTML = drawerMarkup();
  doc.body.append(drawer);

  // ---- state ------------------------------------------------------------------------------------------------------
  const saved = read(CONSOLE_KEYS.tab);
  let tab = tabs.includes(saved) ? saved : 'log';
  let open = false, height = Number(read(CONSOLE_KEYS.height)) || DEFAULT_HEIGHT;
  const filters = { levels: readSet(CONSOLE_KEYS.levels), sources: readSet(CONSOLE_KEYS.sources), jobStates: readSet(CONSOLE_KEYS.jobStates) };
  // A page may preset the source chips for each opening (Hands: its own lines). That selection is temporary: it is
  // never saved, and closing the console returns to the saved selection.
  let sourcePreset = null, sourcesTemporary = false;
  let runLines = [], activity = [], run = null, cleared = Number(read(CONSOLE_KEYS.cleared)) || 0;
  let openJob = null, jobsScroll = 0, jobsAtEnd = true, logAlert = false, hooks = {};
  const jobListeners = new Set(), runLogListeners = new Set();
  const debug = createConsoleDebug({ origin, elements: { box: $('#run-debug'), profile: $('#run-debug-profile'), empty: $('#run-debug-empty'), card: $('#run-card'), none: $('#run-debug-none'), warn: $('#run-warning'), note: $('#run-note'), timeline: $('#run-hand-timeline') } });

  // ---- status bar items -------------------------------------------------------------------------------------------
  const items = new Map();
  if (bar) {
    const spacer = doc.createElement('span'); spacer.className = 'xrb-status-spacer'; spacer.setAttribute('aria-hidden', 'true');
    bar.append(spacer);
    for (const id of tabs) {
      const button = doc.createElement('button');
      button.type = 'button'; button.className = 'xrb-status-item xrb-console-item'; button.dataset.consoleItem = id;
      button.setAttribute('aria-controls', 'xrb-console'); button.setAttribute('aria-pressed', 'false');
      const label = doc.createElement('span'); label.textContent = TAB_LABELS[id];
      button.append(label);
      if (id === 'jobs') { const count = doc.createElement('span'); count.className = 'xrb-console-count'; count.hidden = true; button.append(count); }
      if (id === 'log') { const dot = doc.createElement('span'); dot.className = 'xrb-console-alert'; dot.hidden = true; dot.setAttribute('aria-hidden', 'true'); button.append(dot); }
      button.addEventListener('click', () => toggle(id));
      items.set(id, button); bar.append(button);
    }
  }
  function syncItems() {
    for (const [id, button] of items) {
      const shown = open && tab === id;
      button.setAttribute('aria-pressed', String(shown));
      button.dataset.tooltip = `${shown ? 'Hide' : 'Show'} ${labels[id].toLowerCase()}`;
    }
    const busy = [...jobs.values()].filter(j => ['queued', 'running'].includes(j.state)).length, count = items.get('jobs')?.querySelector('.xrb-console-count');
    if (count) { count.hidden = !busy; count.textContent = String(busy); }
    items.get('jobs')?.setAttribute('aria-label', busy ? `Jobs (${busy} active)` : 'Jobs');
    const dot = items.get('log')?.querySelector('.xrb-console-alert');
    if (dot) dot.hidden = !logAlert;
    items.get('log')?.setAttribute('aria-label', logAlert ? 'Logs (new errors)' : 'Logs');
    // Maintenance items are disabled while a job or the running app blocks them.
    doc.xrbStatusBar?.syncBlocked?.();
  }
  /** An error arrived: the Logs item shows a red dot until the Logs tab is seen. */
  function alertError() { if (open && tab === 'log') return; logAlert = true; syncItems(); }

  // ---- drawer: open, close, tabs, height --------------------------------------------------------------------------
  const maxHeight = () => Math.max(CONSOLE_MIN_HEIGHT, Math.round(win.innerHeight * CONSOLE_MAX_SHARE));
  function applyHeight(value, save = false) {
    height = Math.round(Math.min(maxHeight(), Math.max(CONSOLE_MIN_HEIGHT, value)));
    doc.documentElement.style.setProperty('--xrb-console-h', `${height}px`);
    $('.xrb-console-resize').setAttribute('aria-valuenow', String(height));
    if (save) write(CONSOLE_KEYS.height, String(height));
  }
  function selectTab(name, focus = false) {
    if (!tabs.includes(name)) return;
    if (tab === 'jobs' && open) jobsScroll = $('#activity-jobs').scrollTop;
    tab = name; write(CONSOLE_KEYS.tab, name);
    for (const id of tabs) {
      const button = $(`#activity-${id}-tab`);
      button.setAttribute('aria-selected', String(id === name)); button.tabIndex = id === name ? 0 : -1;
      $(`#activity-${id}`).hidden = id !== name;
      const group = $(`#activity-${id}-filters`); if (group) group.hidden = id !== name;
      $(`#activity-${id}-actions`).hidden = id !== name;
      if (contributions.has(id)) contributions.get(id).strip.hidden = id !== name;
    }
    if (name === 'log') { logAlert = false; renderLogs(); }
    if (name === 'jobs') { renderJobs(); $('#activity-jobs').scrollTop = jobsAtEnd ? 0 : jobsScroll; }
    if (name === 'debug') { void debug.ensure(); debug.render(); }
    if (focus) $(`#activity-${name}-tab`).focus();
    syncItems();
  }
  function setWorkspaceScroll(opening) {
    if (doc.body.classList.contains('xrb-console-open') === opening) return;
    const workspace = doc.body.querySelector(':scope > .xrb-workspace-layout:not([hidden])');
    const page = doc.scrollingElement;
    const top = (opening ? page : workspace)?.scrollTop ?? 0;
    doc.body.classList.toggle('xrb-console-open', opening);
    // The drawer switches the scrollport, not the reader's place in the workspace.
    if (workspace && page) (opening ? workspace : page).scrollTop = top;
  }
  function show(name = tab, { sources = undefined, levels = undefined } = {}) {
    const opening = !open;
    if (opening) {
      open = true; drawer.hidden = false; write(CONSOLE_KEYS.open, '1');
      applyHeight(height);
      setWorkspaceScroll(true);
      if (sources === undefined && sourcePreset) { filters.sources = new Set(sourcePreset); sourcesTemporary = true; }
    }
    if (sources !== undefined) { filters.sources = new Set(sources); sourcesTemporary = false; write(CONSOLE_KEYS.sources, JSON.stringify([...filters.sources])); }
    if (levels !== undefined) { filters.levels = new Set(levels); write(CONSOLE_KEYS.levels, JSON.stringify([...filters.levels])); }
    selectTab(name);
    renderLogs();
  }
  function hide() {
    if (!open) return;
    if (tab === 'jobs') jobsScroll = $('#activity-jobs').scrollTop;
    open = false; drawer.hidden = true; write(CONSOLE_KEYS.open, '0');
    setWorkspaceScroll(false);
    // A temporary (page preset) source selection ends with this opening.
    if (sourcesTemporary) { filters.sources = readSet(CONSOLE_KEYS.sources); sourcesTemporary = false; }
    if (drawer.contains(doc.activeElement)) items.get(tab)?.focus();
    syncItems();
  }
  /** A status item: opens on its tab, or closes when its tab is already open. */
  function toggle(name) { if (open && tab === name) hide(); else show(name); }

  function wireTab(id) {
    const button = $(`#activity-${id}-tab`);
    // Selecting a tab shows the console (a tab is only reachable while it is shown, except from scripts).
    button.addEventListener('click', () => (open ? selectTab(id) : show(id)));
    button.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      // Arrows follow the visible order, which the user may have changed by dragging the tabs.
      const order = Array.from(drawer.querySelectorAll('.activity-tabs [role="tab"]'), (b) => b.dataset.tab);
      const at = order.indexOf(id), n = order.length;
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (at + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      selectTab(order[next], true);
    });
  }
  for (const id of tabs) wireTab(id);
  $('.xrb-console-close').addEventListener('click', hide);
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !open || e.defaultPrevented) return;
    // Esc belongs to an open dialog, menu or dropdown first.
    if (doc.querySelector('dialog[open], .dropdown-list:not([hidden]), [role="menu"]:not([hidden])')) return;
    e.preventDefault(); hide();
  });
  // Drag the top edge to resize; arrows resize from the keyboard. The height is remembered.
  const handle = $('.xrb-console-resize');
  handle.setAttribute('aria-valuemin', String(CONSOLE_MIN_HEIGHT));
  handle.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); try { handle.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
    const startY = e.clientY, startHeight = height;
    doc.body.classList.add('xrb-console-resizing');
    const move = (ev) => applyHeight(startHeight + (startY - ev.clientY));
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); doc.body.classList.remove('xrb-console-resizing'); applyHeight(height, true); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
  handle.addEventListener('keydown', (e) => {
    const step = { ArrowUp: 16, ArrowDown: -16, PageUp: 80, PageDown: -80 }[e.key];
    if (step) { e.preventDefault(); applyHeight(height + step, true); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); applyHeight(e.key === 'Home' ? maxHeight() : CONSOLE_MIN_HEIGHT, true); }
  });
  handle.addEventListener('dblclick', () => applyHeight(DEFAULT_HEIGHT, true));
  win.addEventListener('resize', () => { handle.setAttribute('aria-valuemax', String(maxHeight())); if (open) applyHeight(height); });
  handle.setAttribute('aria-valuemax', String(maxHeight()));

  // ---- filter chips -----------------------------------------------------------------------------------------------
  /** One click toggles a chip in or out of its group's selection, which is saved (unless a page preset is active). */
  function toggleChip(group, value) {
    const set = filters[group];
    if (set.has(value)) set.delete(value); else set.add(value);
    if (group === 'sources' && sourcesTemporary) return;
    write(CONSOLE_KEYS[group], JSON.stringify([...set]));
  }
  drawer.addEventListener('click', (e) => {
    const button = e.target.closest('.log-filter');
    if (!button || !drawer.contains(button)) return;
    if (button.dataset.state) { toggleChip('jobStates', button.dataset.state); renderJobs(); }
    else if (button.dataset.level) { toggleChip('levels', button.dataset.level); renderLogs(); }
    else if (button.dataset.source) { toggleChip('sources', button.dataset.source); renderLogs(); }
  });

  // ---- Jobs -------------------------------------------------------------------------------------------------------
  function renderJobs() {
    // Each tab's panel is its one scroll container, between the toolbar and the status bar.
    const list = $('#jobs'), scroller = $('#activity-jobs');
    const visible = open && tab === 'jobs';
    const scroll = visible ? scroller.scrollTop : jobsScroll;
    const atEnd = visible ? scroll <= 4 : jobsAtEnd;
    const all = [...jobs.values()].filter(j => j && Number.isFinite(j.id)).sort((a, b) => b.id - a.id);
    for (const button of drawer.querySelectorAll('.job-filter[data-state]')) {
      const status = button.dataset.state;
      setCount(button.querySelector('.n'), all.filter((j) => jobState(j) === status).length);
      button.setAttribute('aria-pressed', String(filters.jobStates.has(status)));
    }
    const shown = all.filter((j) => passes(filters.jobStates, jobState(j))).slice(0, SHOW_JOBS);
    const pill = { queued: 'busy', running: 'live', done: 'ok', failed: 'err', cancelled: 'neutral' };
    const tone = { queued: 'warn', running: 'accent', done: 'ok', failed: 'err', cancelled: 'neutral' };
    const markup = shown.length ? shown.map((j) => item({
      tone: tone[jobState(j)],
      title: esc(j.title),
      // One short line on the card; the whole message is the tooltip and the end of the output below.
      detail: j.error ? `<span class="job-error ${jobState(j) === 'cancelled' ? 'muted' : 'field-error'}" title="${esc(j.error)}">${esc(j.error)}</span>`
        // A queued job names the job it waits for.
        : j.state === 'queued' ? `<span class="job-error muted" data-job-queued title="${esc(queuedJobText(j))}">${esc(queuedJobText(j))}</span>` : '',
      // Every running or queued job offers Cancel (the server's cancel contract); a job that cannot stop says why.
      value: `<span class="state ${pill[jobState(j)]}">${jobState(j)}</span>${['running', 'queued'].includes(j.state) ? `<button type="button" class="xrb-icon-button job-cancel" data-job-cancel="${j.id}" aria-label="Cancel ${esc(j.title)}" data-tooltip="${esc(j.cancelling ? 'Cancelling…' : j.cancellable ? 'Cancel' : j.cancelBlocked || 'This job cannot be cancelled')}" ${j.cancellable && !j.cancelling ? '' : 'disabled'}>${iconSvg('close')}</button>` : ''}`,
      note: j.startedMs ? dur((j.endedMs ?? Date.now()) - (j.state === 'queued' ? j.queuedMs ?? j.startedMs : j.startedMs)) : '',
      body: `<details ${j.id === openJob ? 'open' : ''} data-job="${j.id}"><summary>output</summary>
        <div class="xrb-copy-block"><button type="button" class="xrb-icon-button xrb-copy-action job-copy" aria-label="Copy job log">${iconSvg('copy')}</button>
        <pre class="log">${esc((j.lines ?? []).join('\n'))}</pre></div></details>`,
    })).join('') : `<div class="empty-note">${all.length ? 'No jobs match these filters.' : 'No jobs yet.'}</div>`;
    // Update cards in place: output arrives many times a second, and rebuilding every card would reset hovers (the
    // cancel X flickers), tooltips, and each log's scroll position.
    const fresh = patchJobCards(list, markup);
    const clear = $('#jobs-clear'), none = !all.some((j) => ['done', 'failed', 'cancelled'].includes(j.state));
    clear.disabled = none; clear.setAttribute('aria-disabled', String(none));
    // Newest first: a list scrolled to its top stays there as new jobs arrive.
    if (visible) scroller.scrollTop = atEnd ? 0 : scroll;
    jobsScroll = visible ? scroller.scrollTop : scroll; jobsAtEnd = atEnd;
    fresh.querySelectorAll('[data-job-cancel]').forEach((button) => button.addEventListener('click', async (event) => {
      event.stopPropagation();
      button.disabled = true;
      try { await post(`/api/jobs/${button.dataset.jobCancel}/cancel`); } catch (error) { report(error); }
    }));
    fresh.querySelectorAll('details').forEach((d) => {
      d.addEventListener('toggle', async () => {
        if (!d.open) return;
        const id = openJob = Number(d.dataset.job);
        // The jobs list sends each job's last lines only: an opened card reads its whole log once.
        const job = jobs.get(id); if (!job || job.fullLog) return;
        try {
          const text = await readJobLog(origin, job);
          const current = jobs.get(id);
          if (current && text.split('\n').length >= (current.lines?.length ?? 0)) { jobs.set(id, { ...current, lines: text.split('\n'), fullLog: true }); jobsChanged(); }
        } catch { /* the card keeps the lines it has */ }
      });
      installJobLogCopy(d.querySelector('.job-copy'), () => readJobLog(origin, jobs.get(Number(d.dataset.job))));
    });
    syncItems();
  }
  let jobsFrame = 0;
  /** Repaints Jobs (and the job lines in Logs) on the next frame; job output arrives many times a second. */
  function jobsChanged() { if (!jobsFrame) jobsFrame = win.requestAnimationFrame(() => { jobsFrame = 0; renderJobs(); renderLogs(); }); }
  let maintenance = null, clearGeneration = 0;
  const rememberMaintenance = summary => { maintenance = newerMaintenance(maintenance, summary); };
  $('#jobs-clear').addEventListener('click', async (e) => {
    e.preventDefault();
    if (e.currentTarget.disabled) return;
    try {
      const r = await post('/api/jobs/clear');
      clearGeneration++;
      rememberMaintenance(r.latestMaintenance);
      // The store is shared with the page: replace its contents, never the Map itself.
      const keep = new Map(r.jobs.map(j => [j.id, snapshotJob(j, jobs.get(j.id))]));
      jobs.clear(); for (const [id, job] of keep) jobs.set(id, job);
      renderJobs(); renderLogs();
    } catch (error) { report(error); }
  });
  /** Shows the console on Jobs with that job's output open, scrolled into view. */
  function showJob(id) {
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
    const merged = [...app, ...hands, ...jobLogEntries(jobs.values(), cleared)];
    merged.forEach((e, i) => { e.seq = i; });
    return merged.sort((a, b) => a.at - b.at || a.seq - b.seq);
  }
  function renderLogs() {
    const el = $('#run-log'), scroller = $('#activity-log');
    // Logs stays pinned to its newest line while it was already at the end.
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 20;
    const all = allLogEntries();
    // Keep a configured input plugin's chip visible even before it emits anything (e.g. display startup failed).
    // Hand-related plugins log under the one Hands chip; other plugins' debug output gets a chip each.
    const configured = (hooks.debugSources?.() ?? []).filter(name => !isHandsSource(name)).map(name => `${name} debug`);
    const observed = all.filter((e) => e.debug && e.source !== 'hands').map((e) => e.source);
    const debugSources = [...new Set([...configured, ...observed])];
    const group = $('#log-debug');
    group.hidden = debugSources.length === 0;
    for (const button of group.querySelectorAll('button')) if (!debugSources.includes(button.dataset.source)) button.remove();
    for (const source of debugSources) {
      if ([...group.querySelectorAll('button')].some((b) => b.dataset.source === source)) continue;
      group.insertAdjacentHTML('beforeend', chip(`data-source="${esc(source)}" aria-label="Only ${esc(debugSourceLabel(source))}"`, counted(esc(debugSourceLabel(source)))));
      const added = group.lastElementChild;
      added.dataset.tooltip = `Only ${debugSourceLabel(source)}${observed.includes(source) ? '' : ' (none yet; the host must start successfully)'}`;
    }
    // Counts follow the other group's selection, so each chip says how many lines it would show.
    const byLevel = all.filter((e) => passes(filters.sources, e.source)), bySource = all.filter((e) => passes(filters.levels, e.level));
    for (const b of drawer.querySelectorAll('.log-filter[data-level]')) {
      setCount(b.querySelector('.n'), byLevel.reduce((n, e) => n + (e.level === b.dataset.level ? e.count : 0), 0));
      b.setAttribute('aria-pressed', String(filters.levels.has(b.dataset.level)));
    }
    for (const b of drawer.querySelectorAll('.log-filter[data-source]')) {
      setCount(b.querySelector('.n'), bySource.reduce((n, e) => n + (e.source === b.dataset.source ? e.count : 0), 0));
      b.setAttribute('aria-pressed', String(filters.sources.has(b.dataset.source)));
    }
    const entries = all.filter((e) => passes(filters.levels, e.level) && passes(filters.sources, e.source)).slice(-SHOW_ENTRIES);
    // Row tags start with a capital letter (Host, Panel, Dev, Hands, Jobs), the rest kept as the source names it.
    el.innerHTML = entries.map((e) => `<div class="entry ${e.level}" data-source="${esc(e.source)}">
      <span class="src">${e.badge ? `<span class="badge">${esc(tagText(e.badge))}</span>` : ''}</span>
      <span class="msg">${esc(e.text)}${e.count > 1 ? ` <span class="count">×${e.count}</span>` : ''}</span>
      <span class="time">${esc(clock(e.last ?? e.at))}</span>
    </div>`).join('');
    el.hidden = entries.length === 0;
    $('#log-empty').hidden = entries.length > 0;
    $('#log-empty').textContent = all.length ? 'No log entries match these filters.' : 'No logs yet.';
    // Clear stays in place and is disabled while there is nothing to clear, so the toolbar never shifts.
    const empty = all.length === 0, clear = $('#log-clear');
    clear.disabled = empty; clear.setAttribute('aria-disabled', String(empty));
    if (atEnd) scroller.scrollTop = scroller.scrollHeight;
  }
  $('#log-clear').addEventListener('click', async (e) => {
    e.preventDefault();
    if (e.currentTarget.getAttribute('aria-disabled') === 'true') return;
    // Clears at once; the server is told afterwards and the lines come back only if that fails.
    const previous = { runLines, activity, cleared };
    runLines = []; activity = []; cleared = Date.now(); write(CONSOLE_KEYS.cleared, String(cleared));
    renderLogs();
    try { await Promise.all([post('/api/run/clear-log'), post('/api/activity/clear')]); }
    catch (error) { runLines = [...previous.runLines, ...runLines]; activity = [...previous.activity, ...activity]; renderLogs(); report(error); }
  });

  // ---- data and live events ---------------------------------------------------------------------------------------
  async function get(route) { const r = await fetch(new URL(route, origin), { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
  async function post(route, body = {}) {
    const r = await fetch(new URL(route, origin), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
    return data;
  }
  function report(error) { hooks.report ? hooks.report(error) : console.warn(error); }
  const pageReady = whenPageReady(doc);
  const jobsReady = pageReady.then(async () => {
    const generation = clearGeneration;
    const { jobs: list, latestMaintenance } = await get('/api/jobs');
    // Clear removed the terminal rows against which a stale running snapshot would otherwise be compared.
    if (clearGeneration !== generation) return;
    rememberMaintenance(latestMaintenance);
    for (const j of list) jobs.set(j.id, snapshotJob(j, jobs.get(j.id)));
    renderJobs(); renderLogs();
  });
  jobsReady.catch(() => {});
  const runReady = pageReady.then(() => get('/api/run')).then(({ state, log }) => {
    run = state; debug.setRun(state); syncItems();
    // Lines that arrived over the stream while this read was in flight stay after the retained ones.
    runLines = [...(log ?? []).map(text => ({ text, at: null })), ...runLines];
    for (const fn of runLogListeners) fn(null);
    renderLogs();
  }).catch(() => {});
  const activityReady = pageReady.then(() => get('/api/activity')).then(({ entries }) => { activity = [...entries, ...activity.filter(e => !entries.some(x => x.id === e.id))]; renderLogs(); }).catch(() => {});

  let detach = () => {}, own = null, disposed = false, current = null;
  /** Listens to a live event stream (the console's own, or the page's when it has one). */
  function useEvents(es) {
    detach();
    if (own && own !== es) { own.close(); own = null; }
    // Other page modules (the development reload) listen on this same stream instead of opening one more connection.
    current = es;
    doc.dispatchEvent(new win.CustomEvent('xrb-events', { detail: es }));
    const ctl = new AbortController();
    const on = (type, fn) => es.addEventListener(type, (e) => { try { fn(JSON.parse(e.data)); } catch (error) { console.warn(error); } }, { signal: ctl.signal });
    on('job', (j) => {
      if (isMaintenanceAttempt(j)) rememberMaintenance({ id: j.id, kind: j.kind, state: j.state });
      const prev = jobs.get(j.id);
      jobs.set(j.id, { ...j, lines: prev?.lines ?? [] });
      if (j.state === 'failed' && prev?.state !== 'failed') alertError();
      for (const fn of jobListeners) fn(j, prev);
      jobsChanged();
    });
    on('job-line', ({ id, text }) => {
      // A job's first lines can arrive before the request that started it returns: keep them for when it does.
      let j = jobs.get(id);
      if (!j) { j = { id, state: 'running', lines: [] }; jobs.set(id, j); }
      if (!Array.isArray(j.lines)) j.lines = [];
      // The server's rules: per-file output never pushes out the plan, warnings, measurements or the final error, and a
      // packager's per-entry lines keep one per whole percent. The stage comes from the lines themselves, as they arrive.
      const stage = pipelineStage(text);
      if (stage) j.lineStage = stage;
      appendJobLine(j.lines, text, j.lineStage ?? j.stage ?? null, MAX_JOB_LINES);
      jobsChanged();
    });
    on('run-log', (text) => {
      runLines.push({ text, at: Date.now() });
      if (runLines.length > KEEP_LINES) runLines.splice(0, runLines.length - KEEP_LINES);
      if (ERROR_TEXT.test(text)) alertError();
      for (const fn of runLogListeners) fn(text);
      renderLogs();
    });
    on('activity', (entry) => {
      if (activity.some(e => e.id === entry.id)) return;
      activity.push(entry);
      if (activity.length > KEEP_LINES) activity.splice(0, activity.length - KEEP_LINES);
      if (entry.level === 'err') alertError();
      renderLogs();
    });
    on('run', (r) => {
      // A new run starts with an empty log, as the host does.
      if (r.phase === 'starting' && r.startedMs !== run?.startedMs) runLines = [];
      run = r; debug.setRun(r); renderLogs(); syncItems();
    });
    // A plugin change may add or remove the Debug module; reload it if this page already uses it.
    on('run-settings-changed', ({ projectId }) => debug.settingsChanged(projectId));
    on('plugins-changed', () => { if (debug.loaded) void debug.load().catch(() => {}); });
    detach = () => ctl.abort();
  }
  function connect() {
    if (!events) return;
    own?.close();
    own = new win.EventSource(new URL('/api/events', origin));
    useEvents(own);
    own.onerror = () => { /* EventSource reconnects by itself */ };
  }
  win.addEventListener('pagehide', () => { if (own) { own.close(); } });
  win.addEventListener('pageshow', (event) => { if (event.persisted && own) connect(); });
  void pageReady.then(() => { if (!disposed) connect(); });

  // ---- tab order --------------------------------------------------------------------------------------------------
  // Dragging the console's tabs reorders them (tab-reorder.js, one order for every page); the status bar's Jobs, Logs
  // and Debug follow the same order, live and after a reload.
  const tablist = $('.activity-tabs');
  function syncItemOrder() {
    const order = Array.from(tablist.querySelectorAll(':scope > [role="tab"]'), (t) => t.dataset.tab);
    for (const id of order) { const button = items.get(id); if (button) bar?.append(button); }
  }
  applyTabOrder(tablist);
  new win.MutationObserver(syncItemOrder).observe(tablist, { childList: true });
  if (bar) syncItemOrder();

  // ---- start ------------------------------------------------------------------------------------------------------
  selectTab(tab);
  applyHeight(height);
  if (read(CONSOLE_KEYS.open) === '1') show(tab);
  syncItems();
  const api = {
    element: drawer,
    /** Owned contribution mounts; only core controls drawer state and focus. */
    registerTab({ id, label }) {
      if (!/^[a-z][a-z0-9-]{0,80}$/.test(id) || tabs.includes(id) || typeof label !== 'string' || !label.trim() || label.length > 60) throw new Error('Invalid or duplicate console tab');
      tabs.push(id); labels[id] = label;
      const button = doc.createElement('button'); button.type = 'button'; button.className = 'activity-tab'; button.id = `activity-${id}-tab`; button.dataset.tab = id; button.setAttribute('role', 'tab'); button.textContent = label; button.setAttribute('aria-controls', `activity-${id}`);
      tablist.append(button);
      const panel = doc.createElement('div'); panel.id = `activity-${id}`; panel.className = 'xrb-extension-panel'; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', button.id); $('.xrb-console-body').append(panel);
      const actions = doc.createElement('span'); actions.id = `activity-${id}-actions`; $('.xrb-console-close').before(actions);
      const strip = doc.createElement('div'); strip.className = 'xrb-extension-strip'; $('.xrb-console-body').before(strip);
      const item = doc.createElement('button'); item.type = 'button'; item.className = 'xrb-status-item xrb-console-item'; item.dataset.consoleItem = id; item.textContent = label; item.setAttribute('aria-controls', 'xrb-console'); item.onclick = () => toggle(id); items.set(id, item); bar?.append(item);
      contributions.set(id, { strip }); wireTab(id); applyTabOrder(tablist); syncItemOrder();
      if (saved === id) selectTab(id); else selectTab(tab);
      return { body: panel, toolbar: actions, strip, show: () => show(id), dispose() {
        if (!contributions.has(id)) return;
        if (tab === id) selectTab('log');
        tabs.splice(tabs.indexOf(id), 1); delete labels[id]; contributions.delete(id); items.delete(id);
        button.remove(); panel.remove(); actions.remove(); strip.remove(); item.remove(); syncItems();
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
    jobsReady, runReady, activityReady,
    debug,
    get open() { return open; },
    get tab() { return tab; },
    /** The event stream the console listens to (its own or the page's), or null before it connects. */
    get events() { return current; },
    /** Whether an app runs (or is starting or stopping): Rebuild waits for it. */
    get appRunning() { return !!run && run.phase !== 'idle'; },
    get filters() { return { levels: [...filters.levels], sources: [...filters.sources], jobStates: [...filters.jobStates] }; },
    /** Shows the console on a tab; `levels` / `sources` set those chips (and save them). */
    show, hide, toggle, selectTab, showJob, useEvents,
    jobsChanged,
    /** Repaints Logs (a page's configured debug sources changed). */
    logsChanged: renderLogs,
    /** The raw run log lines, oldest first. */
    runLines: () => runLines.map(line => line.text),
    /** `fn(job, previous)` after each live job update. */
    onJob(fn) { jobListeners.add(fn); return () => jobListeners.delete(fn); },
    /** `fn(text)` after each live run log line; `fn(null)` once the retained log has loaded. */
    onRunLog(fn) { runLogListeners.add(fn); return () => runLogListeners.delete(fn); },
    /**
     * Page hooks: `debugSources()` (plugin names whose debug chips show before they log), `report(error)`,
     * `sourcePreset` (source chips selected for each opening on this page, never saved).
     */
    configure(next) {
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
    for (const button of items.values()) button.remove();
    bar?.querySelector(':scope > .xrb-status-spacer')?.remove();
    delete doc.xrbConsole;
  };
  doc.xrbConsole = api;
  return api;
}
