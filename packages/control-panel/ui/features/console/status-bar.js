// Maintenance priority is Restart, Rebuild, then Update. Restart is a fallback under More, not a status chip.
// A failed Update does not change this order. A queued or running Update still blocks Restart and Rebuild.
// The maintenance chips and labels sit at the right end. On the left, after More, Jobs, Logs and Debug open the console
// drawer on that tab; More's checkboxes choose which of those tabs the bar shows.
// When the panel stops answering and nothing is restarting or preparing it, the session is closed: the page shows the
// Session closed dialog (session-closed.js) and the bar stays the default one, More alone, offering no maintenance.
import { mountConsole, whenPageReady } from './console.js';
import { mountPanelExtensions } from './panel-extensions.js';
import { openFloating } from '../../design-system/design-system.js';
import { requireConsoleViews } from './console-views.js';
import { hideSessionClosed, showSessionClosed } from './session-closed.js';
import { observeUpdateActivation } from './update-activation.js';
import { showCarriedUpdateNotice } from './update-notice.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { RELOADING_LABEL, watchingRestart } from '../shell/panel-away.js';
import { rememberUiRevision, swapPage } from '../shell/panel-swap.js';

/** In bar order, with the colour each takes when needed. */
export const STATUS_ITEMS = Object.freeze([
  Object.freeze({ id: 'restart', label: 'Restart', idle: 'Panel is up to date', idleRuns: false }),
  Object.freeze({ id: 'rebuild', label: 'Rebuild', idle: 'Host is up to date', idleRuns: false }),
  Object.freeze({ id: 'update', label: 'Update', idle: 'Core and workspace are up to date', idleRuns: false }),
]);
/** The More menu's advanced actions; each runs `actions[id]` and is unavailable while `blockedBy` is. */
export const MORE_ITEMS = Object.freeze([
  Object.freeze({ id: 'rebuildAll', label: 'Rebuild all', hint: 'Prepare every host entry from zero, then rebuild the apps that are out of date', blockedBy: 'rebuild' }),
]);
/** Labels the bar shows with a spinner in the maintenance item's place while that work runs, as it shows Reloading for a restart. */
export const REBUILDING_LABEL = 'Rebuilding';
export const UPDATING_LABEL = 'Updating';
/** An Update pressed while an app runs: accepted, fetched, and finishing by itself once the app stops. */
export const UPDATE_WAITING_LABEL = 'Update waiting';
/** A source export shows the same way, so the bar still says it runs after its dialog is closed; it takes no item's place. */
export const EXPORTING_LABEL = 'Exporting';
/**
 * The bar's spinner label for each running job kind, shared by every progress dialog job: the verb its dialog shows. The
 * order is the priority when several run at once (Update first, as before).
 */
export const PROGRESS_LABELS = Object.freeze({ update: UPDATING_LABEL, 'host-rebuild': REBUILDING_LABEL, package: 'Building',
  'source-export': EXPORTING_LABEL, publication: 'Publishing', 'packager-setup': 'Setting up', 'tool-setup': 'Setting up',
  'desktop-setup': 'Setting up', 'mesh-setup': 'Setting up' });
/** The job kinds that set up tools rather than build or export; the bar keeps its chips beside them. */
export const SETUP_KINDS = Object.freeze(['packager-setup', 'tool-setup', 'desktop-setup', 'mesh-setup']);
/**
 * The kinds of the jobs that block and label the bar. A background rebuild is the panel's own work: it gives way to every
 * action, so it blocks nothing and shows no Rebuilding.
 */
export const activeJobKinds = jobs => [...jobs].filter(j => ['queued', 'running'].includes(j?.state) && !j.background).map(j => j.kind);
/** Whether the chips (Rebuild, Update) are hidden while work runs: any progress job but setup, or Rebuilding or Updating. */
export const chipsHiddenWhileWorking = (activeKinds = [], label = '') => activeKinds.some(kind => kind in PROGRESS_LABELS && !SETUP_KINDS.includes(kind)) || [REBUILDING_LABEL, UPDATING_LABEL, UPDATE_WAITING_LABEL].includes(label);
/** The spinner label for the queued or running job kinds, or '' when none has one; a Rebuild need while a web build runs shows Rebuilding. */
export function workingLabel(activeKinds = [], rebuildingNeeded = false) {
  const kind = Object.keys(PROGRESS_LABELS).find(key => activeKinds.includes(key));
  return kind ? PROGRESS_LABELS[kind] : rebuildingNeeded ? REBUILDING_LABEL : '';
}
const POLL_MS = 30000;
/** A failed read is confirmed after this pause, so a brief hiccup or the gap before a preparer is not a closed session. */
export const SESSION_CONFIRM_MS = 1500;
/** While closed, the panel is read this often; its first answer reloads the page. */
export const SESSION_RECOVER_MS = 2000;

/**
 * Why each action cannot run now, from the queued and running job kinds and the run state (the rules the panel's routes
 * refuse with). An available Update does not block Restart; a queued or running one does. Restart also waits for
 * installers, Rebuild and publications. Rebuild waits for Update and a running app; Update waits for Rebuild and desktop setup.
 * An action's own job (and desktop setup for Rebuild) opens progress instead of blocking the action.
 */
export function maintenanceBlockers(activeKinds = [], { appRunning = false, restarting = false } = {}) {
  if (restarting) return { restart: 'Panel is restarting', rebuild: 'Panel is restarting', update: 'Panel is restarting' };
  const has = kind => activeKinds.includes(kind);
  return {
    restart: has('update') ? 'Update in progress' : has('host-rebuild') ? 'Rebuild in progress' : has('desktop-setup') ? 'Desktop setup in progress' : has('mesh-setup') ? 'Install in progress' : has('publication') ? 'Publication in progress' : '',
    rebuild: has('update') ? 'Update in progress' : appRunning ? 'Stop the running app first' : '',
    update: has('host-rebuild') ? 'Rebuild in progress' : has('desktop-setup') ? 'Desktop setup in progress' : '',
  };
}

/** Whether each action is needed, from the panel's own status routes (the same rules the Apps page uses). Reasons are short phrases, like the tooltips. */
export const rebuildNeeded = host => !!host && (!!host.componentsNeedRebuild || !host.exists || !!host.outdated || !!host.appsNeedRebuild?.length);
export function rebuildReason(host) {
  if (!host) return '';
  if (host.componentsNeedRebuild) return host.rebuildReasons?.length ? `Components changed: ${host.rebuildReasons.join(', ')}` : 'Components changed';
  if (!host.exists) return 'Host not built';
  if (host.outdated) return 'Host sources changed';
  if (host.appsNeedRebuild?.length) return `Apps out of date: ${host.appsNeedRebuild.join(', ')}`;
  return '';
}
export const restartReason = panel => panel?.outdated ? 'Panel code changed' : '';
export function updateReason(status) {
  if (!status?.available) return '';
  const roles = ['core', 'workspace'].filter(role => status[role]?.available);
  return `New commits on ${roles.join(' and ') || 'the remote'}`;
}

/** A failed Rebuild may need an upstream fix. Keep Restart first and never hide Rebuild for a blocked Update. */
export function visibleMaintenance({ restart = false, rebuild = false, update = false } = {}, { panelAssetsChanged = false, rebuildFailed = false, updateBlocked = false } = {}) {
  if (restart || panelAssetsChanged) return ['restart'];
  if (rebuildFailed && update && !updateBlocked) return ['update'];
  return rebuild ? ['rebuild'] : update ? ['update'] : [];
}

/** Browser assets stay stale for this document, independent of server freshness polls or Apps state pushes.
 * A full document load (including the existing Restart action) clears the flag; no persistent storage is needed.
 * Recording it on the document also handles a file change before the status bar mounts.
 */
export function requirePanelAssetsRestart(doc = document) {
  doc.xrbPanelAssetsChanged = true;
  doc.xrbStatusBar?.syncBlocked();
}

/**
 * Mounts the bar once per document. `actions` run on click; with `origin` the bar keeps itself current from the panel's
 * status routes and carries the console. `set(id, { needed, reason })` lets a page push a state it learns first (the
 * Apps page's live events). `console` passes options to the console's first mount (mountConsole).
 */
export function mountStatusBar(doc = document, { actions = {}, origin = null, console: consoleOptions = {} } = {}) {
  // One bar per document, shared by every mount; it goes away only when its last mount is disposed.
  if (doc.xrbStatusBar) { doc.xrbStatusBar.configure({ actions, origin, console: consoleOptions }); return doc.xrbStatusBar.share(); }
  doc.querySelector('[data-status-bar-handoff]')?.remove();
  const bar = doc.createElement('footer');
  bar.className = 'ds-status-bar';
  bar.setAttribute('aria-label', 'Status bar');
  bar.setAttribute('data-react-root', '');
  let current = { ...actions };
  const items = new Map();
  const moreMenu = doc.createElement('div');
  moreMenu.className = 'menu ds-menu ds-status-more-menu'; moreMenu.setAttribute('role', 'menu'); moreMenu.setAttribute('aria-label', 'More actions'); moreMenu.hidden = true;
  moreMenu.setAttribute('data-react-root', '');
  let moreExpanded = false;
  const closeMore = () => { moreMenu.hidden = true; moreExpanded = false; flush(); };
  const moreButton = () => bar.querySelector('[data-status-menu="more"]');
  const outside = event => { const more = moreButton(); if (!more?.contains(event.target) && !moreMenu.contains(event.target)) closeMore(); };
  doc.addEventListener('click', outside);
  doc.defaultView?.addEventListener('resize', closeMore);
  moreMenu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); closeMore(); moreButton()?.focus(); } });
  for (const item of STATUS_ITEMS) items.set(item.id, { item, inMenu: item.id === 'restart', needed: false, reason: '', blocked: '', forced: null, view: null });
  const moreEntries = new Map(MORE_ITEMS.map(entry => [entry.id, { entry, disabled: false, tooltip: entry.hint }]));
  const reloading = { hidden: true, tooltip: undefined };
  const working = { hidden: true, label: REBUILDING_LABEL, tooltip: undefined };
  const runAction = id => { const run = current[id]; if (run) void Promise.resolve(run()).catch(() => {}); };
  const barView = requireConsoleViews().drawStatusBar(bar, moreMenu, {
    more() {
      if (!moreMenu.hidden) { closeMore(); return; }
      moreMenu.hidden = false; moreExpanded = true; flush();
      openFloating(moreMenu, { anchor: moreButton() });
    },
    item(id) {
      const entry = items.get(id);
      if (!entry || entry.view.hidden || entry.view.disabled || (entry.inMenu && moreMenu.hidden)) return;
      if (entry.inMenu) { closeMore(); moreButton()?.focus(); }
      runAction(id);
    },
    moreItem(id) {
      if (moreEntries.get(id).disabled) return;
      closeMore();
      runAction(id);
    },
    tab() {}, tabKey() {}, showTab() {},
  });
  doc.body.append(moreMenu);
  doc.body.append(bar);
  doc.body.classList.add('ds-has-status-bar');
  /** What each item shows; a page may force a blocker (disabled / disabledReason), otherwise it follows the console's jobs and run. */
  const paint = (entry) => {
    const { item, needed, reason } = entry;
    const blocked = entry.forced ? (entry.forced.disabled ? entry.forced.reason || 'Not available now' : '') : entry.blocked;
    const assetsChanged = item.id === 'restart' && doc.xrbPanelAssetsChanged;
    entry.view = { ...(entry.view ?? { hidden: true }), id: item.id, label: item.label, inMenu: entry.inMenu,
      needed: !!(needed || assetsChanged) && !blocked, disabled: !!blocked,
      tooltip: blocked || (assetsChanged ? 'Panel files changed' : reason) || item.idle,
      ariaLabel: `${item.label}${blocked ? ' (unavailable)' : ''}` };
  };
  /** Draws the entries' current views. */
  function flush() {
    barView.publish({ moreExpanded, items: [...items.values()].map(entry => entry.view), reloading: { ...reloading, label: RELOADING_LABEL }, working: { ...working },
      moreItems: [...moreEntries.values()].map(({ entry, disabled, tooltip }) => ({ id: entry.id, label: entry.label, disabled, tooltip })) });
  }
  /** The panel stopped (Session closed): set by closeSession, cleared only when a preparation takes over. */
  let closed = false, reconnecting = null;
  const clearConnectionNotice = () => { reconnecting?.close(true); reconnecting = null; };
  /** Counts failed page requests, so a status read can tell whether one failed after it began. */
  let connectionLosses = 0;
  /** A Rebuild, Rebuild all or app Rebuild is queued or running: it answers the need, so Rebuild hides until it ends. */
  let rebuilding = false;
  /** The kinds of the running jobs, as syncBlocked last read them. */
  let activeKinds = [];
  /** The panel holds an accepted Update until the running app stops. */
  let updateQueued = false;
  /** One just ended: Rebuild stays hidden until the status routes are read again, so the old need never flashes back. */
  let settling = false;
  /** Shows only the highest needed action. */
  const syncVisible = () => {
    const needed = Object.fromEntries([...items].map(([id, entry]) => [id, entry.needed]));
    const shared = doc.xrbConsole, last = shared?.latestMaintenance;
    const updateBlocked = !!shared?.appRunning || !!doc.xrbPanelRestarting || items.get('update').view.disabled;
    // A closed session offers no maintenance: the stopped server could not run it.
    // The bar stays the default one (More only) while closed. A running rebuild hides Rebuild (Rebuilding shows); the
    // refresh when its job ends shows it again only if the need remains.
    const visible = closed ? [] : visibleMaintenance(needed, { panelAssetsChanged: !!doc.xrbPanelAssetsChanged,
      rebuildFailed: last?.state === 'failed' && last.kind !== 'update', updateBlocked })
      .filter(id => !((rebuilding || settling) && id === 'rebuild'));
    // The reloaded page keeps the label until it is ready (page-loading.js sets the mark before this bar exists).
    const away = !!doc.xrbPanelRestarting || doc.documentElement.hasAttribute('data-restart-handoff');
    // Running maintenance takes the bar's item place, so the bar never offers a greyed Rebuild or Update beside it. An
    // app's own build is maintenance only while Rebuild is needed: a Run builds its app too.
    const label = closed || away ? '' : workingLabel(activeKinds, rebuilding && needed.rebuild) || (updateQueued ? UPDATE_WAITING_LABEL : '');
    // While a progress job runs, the bar shows only its spinner and label: the chips (Rebuild, Update) wait until it ends.
    // Setup jobs keep the chips, so Rebuild stays available while desktop setup runs.
    const hidesChips = chipsHiddenWhileWorking(activeKinds, label);
    for (const [id, entry] of items) entry.view.hidden = away || (hidesChips && !entry.inMenu) || !visible.includes(id);
    working.hidden = !label;
    if (label) Object.assign(working, { label, tooltip: label === UPDATE_WAITING_LABEL ? 'Update starts by itself when the running app stops' : `${label} is running: Jobs shows its progress` });
    reloading.hidden = !away || closed;
    if (away) reloading.tooltip = doc.xrbPanelAwayDetail || 'The page stays as it is and the panel returns in a moment';
  };
  /** More's actions are unavailable for the reason their step is (Rebuild all waits as Rebuild does). */
  const paintMore = () => {
    for (const record of moreEntries.values()) {
      const step = items.get(record.entry.blockedBy);
      const blocked = closed ? 'The panel stopped' : step ? (step.forced ? (step.forced.disabled ? step.forced.reason || 'Not available now' : '') : step.blocked) : '';
      record.disabled = !!blocked;
      record.tooltip = blocked || record.entry.hint;
    }
  };
  /** Every part follows the same inputs, so any change repaints them all. */
  const repaint = () => { for (const entry of items.values()) paint(entry); syncVisible(); paintMore(); flush(); announceShown(); };
  /** Whether the bar shows this item now (drawn already: the bar draws synchronously). */
  const shows = id => !!items.get(id) && !items.get(id).view.hidden;
  /**
   * After the bar starts or stops showing an item, the document hears `ds-status-shown`, so a notice that must not come
   * before its label (the Rebuild needed toast) can wait for it.
   */
  let shown = '';
  function announceShown() {
    const now = [...items.keys()].filter(shows).join();
    if (now === shown) return;
    shown = now;
    doc.dispatchEvent(new Event('ds-status-shown'));
  }
  /** A page pushes what it knows first: `needed` with its `reason`, and optionally `disabled` with `disabledReason`. */
  const set = (id, { needed = false, reason = '', disabled, disabledReason = '' } = {}) => {
    const entry = items.get(id);
    if (!entry) return;
    // An isolated development snapshot can never Update (the panel refuses it): Update is not offered there at all,
    // whatever a page or a live event pushes.
    if (id === 'update' && doc.xrbUpdateUnavailable) { needed = false; reason = ''; }
    entry.needed = !!needed; entry.reason = reason;
    if (disabled !== undefined) entry.forced = disabled === null ? null : { disabled: !!disabled, reason: disabledReason };
    repaint();
  };
  /** Re-reads the blockers from the console's jobs and run state (called as they change). */
  const syncBlocked = () => {
    if (doc.xrbPanelRestarting) clearConnectionNotice();
    const shared = doc.xrbConsole;
    const kinds = activeJobKinds(shared?.jobs.values() ?? []);
    const blockers = maintenanceBlockers(kinds, { appRunning: !!shared?.appRunning, restarting: !!doc.xrbPanelRestarting });
    const now = kinds.some(kind => kind === 'host-rebuild' || kind === 'web-build');
    const ended = rebuilding && !now;
    rebuilding = now;
    activeKinds = kinds;
    // The read that settles it starts here, after the end is seen (a job-end refresh may have begun just before).
    if (ended) { settling = true; queueMicrotask(() => void refresh()); }
    for (const [id, entry] of items) entry.blocked = blockers[id] ?? '';
    repaint();
  };
  repaint();
  let timer = 0, source = null, activation = null, updateRead = 0;
  const showUpdate = status => {
    if (status.devSnapshot) doc.xrbUpdateUnavailable = true;
    set('update', { needed: !!status.available, reason: updateReason(status) });
  };
  const read = (route, signal) => fetch(new URL(route, source), { cache: 'no-store', signal }).then(response => response.ok ? response.json() : null).catch(() => null);
  const readSession = (route, timeoutMs) => Promise.all([
    read(route, AbortSignal.timeout(timeoutMs)), read('/api/preparing', AbortSignal.timeout(timeoutMs)),
  ]);
  // A server that went away into preparation (a launcher refresh or relaunch) is followed, not offered a Restart.
  let following = false, lostChecked = 0, checking = false, recoverTimer = 0, recovering = false;
  const reload = () => { const view = doc.defaultView; view.location.replace(view.location.href); };
  const follow = async state => {
    following = true;
    try { await (await import('../shell/navigation.js')).followPanelPreparation(source, state); } catch {} finally { following = false; }
  };
  /** The page's own work (a restart or a followed preparation) owns the dialog while it runs. */
  const busy = () => following || watchingRestart(doc) || !!doc.xrbPanelRestarting;
  /** The panel stopped: show Session closed (again, when it already is). */
  const closeSession = () => {
    if (!source) return;
    clearConnectionNotice();
    if (!closed) {
      closed = true; doc.xrbSessionClosed = true;
      repaint();
      recoverTimer = setInterval(() => void recover(), SESSION_RECOVER_MS);
    }
    showSessionClosed(doc, source, { reload });
  };
  /** Leaves the closed state (the page is about to reload or follow a preparation). */
  const reopenSession = () => {
    clearInterval(recoverTimer); recoverTimer = 0;
    closed = false; doc.xrbSessionClosed = false;
    hideSessionClosed(doc); repaint();
  };
  // A page-status response, not a ping, permits recovery. A preparation response still takes priority.
  const recover = async () => {
    if (!closed || recovering || !source) return;
    recovering = true;
    try {
      const [panel, state] = await readSession('/api/panel', SESSION_RECOVER_MS);
      if (!closed) return;
      if (state?.preparing === true) { reopenSession(); void follow(state); return; }
      if (panel) { clearInterval(recoverTimer); recoverTimer = 0; reload(); }
    } finally { recovering = false; }
  };
  // After a lost stream or a failed poll: a preparation that answers is followed; a panel that answers is fine; neither,
  // twice with a pause between, and no restart or preparation under way, means the session is closed.
  const checkLost = async () => {
    if (!source || checking || closed || busy()) return;
    checking = true;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt) await new Promise(resolve => setTimeout(resolve, SESSION_CONFIRM_MS));
        if (busy() || closed) return;
        const [ping, state] = await readSession('/api/ping', 5000);
        if (busy() || closed) return;
        if (state?.preparing === true) { void follow(state); return; }
        if (ping?.app === 'ds-control-panel') { clearConnectionNotice(); activation?.ping(ping); return; }
      }
      if (!activation?.lost()) closeSession();
    } finally { checking = false; }
  };
  // Failed page requests share one notice and the existing connectivity check; do not retry the original action.
  const connectionLost = () => {
    if (closed || busy() || !source) return;
    connectionLosses++;
    reconnecting ??= toast({ id: 'panel-reconnecting', title: 'Panel is not reachable', message: 'Reconnecting…', timeoutMs: 0, dismissible: false }, doc);
    void checkLost();
  };
  // The page's live stream drops as soon as the server goes: check then (at most every two seconds) as well as on polls.
  // A page that is leaving (a reload or a navigation) drops its own stream: that is not the panel going away.
  let leaving = false;
  doc.defaultView?.addEventListener('pagehide', () => { leaving = true; });
  doc.defaultView?.addEventListener('pageshow', () => { leaving = false; });
  const onLost = () => { if (leaving) return; const now = Date.now(); if (now - lostChecked < 2000) return; lostChecked = now; void checkLost(); };
  const watchStream = event => {
    event.detail?.addEventListener?.('error', onLost);
    event.detail?.addEventListener?.('restart-transfer', message => {
      try { doc.dispatchEvent(new doc.defaultView.CustomEvent('ds-restart-transfer', { detail: JSON.parse(message.data) })); } catch {}
    });
    event.detail?.addEventListener?.('update-activation', message => {
      try { activation?.observe(JSON.parse(message.data)); } catch {}
    });
    event.detail?.addEventListener?.('update-queued', message => {
      try { updateQueued = !!JSON.parse(message.data).queued; repaint(); } catch {}
    });
    event.detail?.addEventListener?.('remote-update', message => {
      try {
        const status = JSON.parse(message.data);
        ++updateRead;
        showUpdate(status);
      } catch {}
    });
  };
  doc.addEventListener('ds-events', watchStream);
  const refresh = async () => {
    if (!source || closed) return;
    const wasSettling = settling, readingUpdate = ++updateRead, lossesBefore = connectionLosses;
    const [panel, host, update] = await Promise.all([read('/api/panel'), read('/api/host'), read('/api/update/available')]);
    // A read begun before the rebuild ended cannot settle it; one begun after (the job-end refresh) does.
    if (!panel) void checkLost();
    if (panel) {
      // A page request failed after this read began, so its answer may predate the failure: Reconnecting stays until a
      // later read or ping answers.
      if (lossesBefore === connectionLosses) clearConnectionNotice();
      activation?.ping({ app: 'ds-control-panel', instanceId: panel.instanceId, updateActivation: panel.updateActivation });
      updateQueued = !!panel.updateQueued; repaint();
      set('restart', { needed: !!panel.outdated, reason: restartReason(panel) });
    }
    if (host) set('rebuild', { needed: rebuildNeeded(host), reason: rebuildReason(host) });
    // A reply captured before a live availability event must not bring back its old offer.
    if (update && (update.devSnapshot || readingUpdate === updateRead)) showUpdate(update);
    if (wasSettling) { settling = false; repaint(); }
  };
  let drawer = null, stopExtensions = null;
  const configure = ({ actions: next = {}, origin: nextOrigin = null, console: options = {} } = {}) => {
    current = { ...current, ...next };
    // The console needs the panel: it mounts with the first known origin.
    if (nextOrigin && !drawer) {
      drawer = mountConsole(doc, { ...options, barView, origin: nextOrigin });
      stopExtensions = mountPanelExtensions(doc, drawer, nextOrigin);
      // A finished Rebuild, app Rebuild (a web build) or Update changes what is needed: read the status routes again at once.
      drawer.onJob((job, previous) => { if (['host-rebuild', 'web-build', 'update'].includes(job.kind) && ['done', 'failed', 'cancelled'].includes(job.state) && previous?.state !== job.state) void refresh(); });
    }
    if (nextOrigin && nextOrigin !== source) {
      source = nextOrigin; clearInterval(timer);
      activation?.dispose(); activation = observeUpdateActivation(doc, source, async ping => {
        const outcome = await swapPage(source, ping, doc);
        // A reloaded page shows the Update's notice from its own first read below; a resumed one shows it here.
        if (outcome === 'resumed') showCarriedUpdateNotice(doc, source, { onLogged: entry => drawer?.addActivity(entry) });
        return outcome;
      });
      timer = setInterval(() => { if (!doc.hidden) void refresh(); }, POLL_MS);
      // The first read waits for the page's own content (whenPageReady): it must never queue behind these routes.
      // The panel's uiRevision at load is what a later restart compares against to decide whether this page can stay.
      void whenPageReady(doc).then(() => { showCarriedUpdateNotice(doc, source, { onLogged: entry => drawer?.addActivity(entry) }); void read('/api/ping').then(ping => rememberUiRevision(doc, ping)); return refresh(); });
    }
  };
  let mounts = 0;
  const remove = () => { clearConnectionNotice(); clearInterval(timer); clearInterval(recoverTimer); activation?.dispose(); doc.removeEventListener('ds-events', watchStream); stopExtensions?.(); drawer?.dispose(); drawer = null; doc.removeEventListener('click', outside); doc.defaultView?.removeEventListener('resize', closeMore); barView.dispose(); moreMenu.remove(); bar.remove(); doc.body.classList.remove('ds-has-status-bar'); delete doc.xrbStatusBar; };
  const api = { bar, set, shows, refresh, configure, syncBlocked, closeSession, connectionLost,
    /** Whether the panel stopped and the page shows Session closed. */
    get sessionClosed() { return closed; },
    /** The console mounted with this bar (null until the bar knows the panel's origin). */
    get console() { return drawer; },
    /** A handle for one more mount: its dispose releases only that mount. */
    share() { mounts++; let released = false; return { ...api, dispose() { if (released) return; released = true; if (--mounts === 0) remove(); } }; } };
  doc.xrbStatusBar = api;
  configure({ origin, console: consoleOptions });
  return api.share();
}
