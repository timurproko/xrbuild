// Update is the only action at the right. When work starts that space shows one non-interactive progress label.
// Rebuild and Restart stay in More. The background keeper shows no label and a true failure only raises a toast.
// The maintenance chips and labels sit at the right end. On the left, after More, Jobs, Logs and Debug open the console
// drawer on that tab; More's checkboxes choose which of those tabs the bar shows.
// When the panel stops answering and nothing is restarting or preparing it, the session is closed: the page shows the
// Session closed dialog (session-closed.js) and the bar stays the default one, More alone, offering no maintenance. A restart
// the panel started itself is followed instead, and shows Session closed only when it does not come back.
import { mountConsole, whenPageReady } from './console.ts';
import { mountPanelExtensions } from './panel-extensions.js';
import { openFloating, positionFloating } from '../../design-system/design-system.js';
import { menuKeyboard } from '../../design-system/enhancers/menu-keyboard.js';
import { requireConsoleViews } from './console-views.js';
import { hideSessionClosed, showSessionClosed } from './session-closed.js';
import { observeUpdateActivation } from './update-activation.js';
import { autoRestartsAfter, reviewTitle } from './rebuild-dialog.ts';
import { announceUpdateNotice, showCarriedUpdateNotice } from './update-notice.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { watchBackgroundFailures } from './background-failure.js';
import { panelAwayLabel, panelRestarting, watchingRestart } from '../shell/panel-away.js';
import { rememberUiRevision, swapPage } from '../shell/panel-swap.js';

/**
 * Maintenance actions and the hover text each shows when nothing needs it. Restart belongs to More; Update belongs to the
 * right end. An item that `idleRuns` stays available when nothing asks for it, like Rebuild: a Restart is how a person
 * gets out of a state the panel does not see as broken. Restart has no idle text, since its label already says what it does.
 */
export const STATUS_ITEMS = Object.freeze([
  Object.freeze({ id: 'restart', label: 'Restart', idle: '', idleRuns: true }),
  Object.freeze({ id: 'update', label: 'Update', idle: 'Core and workspace are up to date', idleRuns: false }),
]);
/**
 * The More menu's advanced actions; each runs `actions[id]` and is unavailable while `blockedBy` is. A row's hover text is
 * only why it is unavailable, since its label already says what it does.
 */
export const MORE_ITEMS = Object.freeze([
  Object.freeze({ id: 'rebuildAll', label: 'Rebuild', blockedBy: 'rebuild' }),
]);
/** Labels the bar shows with a spinner in the maintenance item's place while that work runs, as it shows Restarting for a restart. */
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
  'source-export': EXPORTING_LABEL, publication: 'Publishing', 'packager-setup': 'Setting up', 'tool-setup': 'Setting up', 'headset-runtime': 'Installing',
  'desktop-setup': 'Setting up', 'mesh-setup': 'Setting up', 'test-preparation': 'Preparing', 'voice-model-download': 'Downloading' });
/** The bar says what runs in one word; its tooltip names the job as Jobs does where that word alone does not. */
const PROGRESS_NAMES = Object.freeze({ 'voice-model-download': 'Downloading voice models' });
/** The job kinds that set up tools rather than build or export. */
export const SETUP_KINDS = Object.freeze(['packager-setup', 'tool-setup', 'headset-runtime', 'desktop-setup', 'mesh-setup']);
/**
 * The kinds of the jobs that block and label the bar. A background rebuild is the panel's own work: it gives way to every
 * action, so it blocks nothing and shows no Rebuilding.
 */
export const activeJobKinds = jobs => [...jobs].filter(j => ['queued', 'running'].includes(j?.state) && !j.background).map(j => j.kind);
/** A progress label occupies the same slot as Update, including while a setup runs or Update waits. */
export const chipsHiddenWhileWorking = (activeKinds = [], label = '') => !!(label || workingLabel(activeKinds));
/** The spinner label for the queued or running job kinds, or '' when none has one. */
export function workingLabel(activeKinds = []) {
  const kind = Object.keys(PROGRESS_LABELS).find(key => activeKinds.includes(key));
  return kind ? PROGRESS_LABELS[kind] : '';
}
const POLL_MS = 30000;
/** A failed read is confirmed after this pause, so a brief hiccup or the gap before a preparer is not a closed session. */
export const SESSION_CONFIRM_MS = 1500;
/** While closed, the panel is read this often; its first answer reloads the page. */
export const SESSION_RECOVER_MS = 2000;

/**
 * Why each action cannot run now, from the queued and running job kinds and the run state (the rules the panel's routes
 * refuse with). An available Update does not block Restart; a queued or running one does. Restart also waits for
 * installers, Rebuild, publications and an app that has started (`appStarted`), not one still starting or stopping: a
 * launch that hangs there is what a Restart gets out of. Rebuild waits for Update, its own run and an app in any phase
 * (`appRunning`); Update waits for Rebuild and desktop setup.
 */
export function maintenanceBlockers(activeKinds = [], { appRunning = false, appStarted = appRunning, restarting = false } = {}) {
  if (restarting) return { restart: 'Panel is restarting', rebuild: 'Panel is restarting', update: 'Panel is restarting' };
  const has = kind => activeKinds.includes(kind);
  return {
    restart: has('update') ? 'Update in progress' : has('host-rebuild') ? 'Rebuild in progress' : has('desktop-setup') ? 'Desktop setup in progress' : SETUP_KINDS.some(has) ? 'Install in progress' : has('publication') ? 'Publication in progress' : appStarted ? 'Stop the running app first' : '',
    rebuild: has('update') ? 'Update in progress' : has('host-rebuild') ? 'Rebuild in progress' : appRunning ? 'Stop the running app first' : '',
    update: has('host-rebuild') ? 'Rebuild in progress' : has('desktop-setup') ? 'Desktop setup in progress' : '',
  };
}

/** Whether each action is needed, from the panel's own status routes. Reasons are short phrases, like the tooltips. */
export const restartReason = panel => panel?.pluginRestartNeeded ? 'Restart the panel to load plugin services' : panel?.outdated ? 'Panel code changed' : '';

/** Restart availability in More does not hide Update while the panel is idle. */
export function visibleMaintenance({ update = false } = {}) { return update ? ['update'] : []; }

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
  moreMenu.addEventListener('keydown', event => menuKeyboard(event, moreMenu, () => { closeMore(); moreButton()?.focus(); }));
  // Rows reach the open menu at any time: the Screenshots tab and a plugin's console tab register once their modules load.
  // Placed again before the browser paints its new size, the menu keeps opening up from More instead of growing down over
  // the button and past the window's bottom edge.
  const resized = new ResizeObserver(() => { if (!moreMenu.hidden) positionFloating(moreMenu, { anchor: moreButton() }); });
  resized.observe(moreMenu);
  for (const item of STATUS_ITEMS) items.set(item.id, { item, inMenu: item.id === 'restart', needed: false, reason: '', blocked: '', forced: null, view: null });
  const moreEntries = new Map(MORE_ITEMS.map(entry => [entry.id, { entry, disabled: false, tooltip: '' }]));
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
  const restarting = () => panelRestarting(doc);
  /** Inline actions follow maintenance priority. Restart also describes why it cannot run while it stays listed in More. */
  const paint = (entry) => {
    const { item, needed, reason } = entry;
    const forced = entry.forced ? (entry.forced.disabled ? entry.forced.reason || 'Not available now' : '') : entry.blocked;
    const blocked = entry.inMenu && closed ? 'The panel stopped' : entry.inMenu && restarting() ? 'Panel is restarting' : forced;
    const assetsChanged = item.id === 'restart' && doc.xrbPanelAssetsChanged;
    const due = !!(needed || assetsChanged), disabled = !!blocked || (entry.inMenu && !due && !item.idleRuns);
    entry.view = { ...(entry.view ?? { hidden: true }), id: item.id, label: item.label, inMenu: entry.inMenu,
      needed: due && !blocked, disabled,
      tooltip: blocked || (assetsChanged ? 'Panel files changed' : entry.inMenu && !due ? item.idle : reason) || item.idle,
      ariaLabel: `${item.label}${disabled ? ' (unavailable)' : ''}` };
  };
  /** Draws the entries' current views. */
  function flush() {
    barView.publish({ moreExpanded, items: [...items.values()].map(entry => entry.view), reloading: { ...reloading, label: panelAwayLabel(doc) }, working: { ...working },
      moreItems: [...moreEntries.values()].map(({ entry, disabled, tooltip }) => ({ id: entry.id, label: entry.label, disabled, tooltip })) });
  }
  /** The panel stopped (Session closed): set by closeSession, cleared only when a preparation takes over. */
  let closed = false, reconnecting = null;
  const clearConnectionNotice = () => { reconnecting?.close(true); reconnecting = null; };
  /** Counts failed page requests, so a status read can tell whether one failed after it began. */
  let connectionLosses = 0;
  /** The kinds of the running jobs, as syncBlocked last read them. */
  let activeKinds = [];
  /** The panel holds an accepted Update until the running app stops. */
  let updateQueued = false;
  /** What the maintenance actions wait for, as syncBlocked last read it (Rebuild all waits as Rebuild does). */
  let blockers = {};
  /** The only inline action is Update; this never hides Restart from More. */
  const syncVisible = () => {
    const needed = Object.fromEntries([...items].map(([id, entry]) => [id, entry.needed]));
    // The bar stays More only while closed; the stopped server cannot run either menu action.
    const visible = closed ? [] : visibleMaintenance(needed);
    // The reloaded page keeps the label until it is ready (page-loading.js sets the mark before this bar exists).
    const away = restarting();
    // Running maintenance takes the bar's item place, so the bar never offers a greyed Rebuild or Update beside it. An
    // app's own build is maintenance only while Rebuild is needed: a Run builds its app too.
    let label = closed || away ? '' : workingLabel(activeKinds) || (updateQueued ? UPDATE_WAITING_LABEL : '');
    const kind = label ? Object.keys(PROGRESS_LABELS).find(key => activeKinds.includes(key)) : undefined;
    const tooltipLabel = PROGRESS_NAMES[kind] ?? label;
    if (kind === 'voice-model-download') {
      const job = [...(doc.xrbConsole?.jobs.values() ?? [])].find(item => item.kind === 'voice-model-download' && item.state === 'running');
      if (job?.progress?.total) label += ` ${Math.min(100, Math.floor(job.progress.at * 100 / job.progress.total))}%`;
    }
    const hidesChips = chipsHiddenWhileWorking(activeKinds, label);
    for (const [id, entry] of items) entry.view.hidden = !entry.inMenu && (away || hidesChips || !visible.includes(id));
    working.hidden = !label;
    if (label) Object.assign(working, { label, tooltip: tooltipLabel === UPDATE_WAITING_LABEL ? 'Update starts by itself when the running app stops' : `${tooltipLabel} is running: Jobs shows its progress` });
    reloading.hidden = !away || closed;
    if (away) reloading.tooltip = doc.xrbPanelAwayDetail || 'The page stays as it is and the panel returns in a moment';
  };
  /** More's actions are unavailable for the reason their step is (Rebuild all waits as Rebuild does). */
  const paintMore = () => {
    for (const record of moreEntries.values()) {
      const blocked = closed ? 'The panel stopped' : blockers[record.entry.blockedBy] ?? '';
      record.disabled = !!blocked;
      record.tooltip = blocked;
    }
  };
  /** Every part follows the same inputs, so any change repaints them all. */
  const repaint = () => { for (const entry of items.values()) paint(entry); syncVisible(); paintMore(); flush(); };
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
    if (restarting()) clearConnectionNotice();
    const shared = doc.xrbConsole;
    const kinds = activeJobKinds(shared?.jobs.values() ?? []);
    blockers = maintenanceBlockers(kinds, { appRunning: !!shared?.appRunning, appStarted: !!shared?.appStarted, restarting: restarting() });
    activeKinds = kinds;
    for (const [id, entry] of items) entry.blocked = blockers[id] ?? '';
    repaint();
  };
  repaint();
  let timer = 0, source = null, activation = null, updateRead = 0, titled = { offer: '', title: '' }, titleRead = 0;
  // Update's tooltip is the header its dialog opens on ("3 new changes"), from the list that dialog opens with; each offer's
  // list is read once.
  const showUpdate = status => {
    if (status?.devSnapshot) doc.xrbUpdateUnavailable = true;
    if (!status?.available) { ++titleRead; set('update', { needed: false, reason: '' }); return; }
    const offer = JSON.stringify(['core', 'workspace'].map(role => status[role]?.available ? status[role].tip ?? role : null)), known = titled.offer === offer ? titled.title : '';
    set('update', { needed: true, reason: known || reviewTitle(null) });
    if (known) return;
    const reading = ++titleRead;
    void (source ? read('/api/update/incoming') : Promise.resolve(null)).then(listed => {
      if (reading !== titleRead) return;
      if (listed?.ready) titled = { offer, title: reviewTitle(listed) };
      set('update', { needed: true, reason: reviewTitle(listed) });
    });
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
  /** Whether the closed session is a restart the panel started itself that did not come back (Session closed says so). */
  let restartFailed = false;
  /** The panel stopped: show Session closed (again, when it already is). */
  const closeSession = ({ restartFailed: failed = false } = {}) => {
    if (!source) return;
    clearConnectionNotice();
    if (!closed) {
      closed = true; doc.xrbSessionClosed = true;
      repaint();
      recoverTimer = setInterval(() => void recover(), SESSION_RECOVER_MS);
    }
    restartFailed ||= failed;
    showSessionClosed(doc, source, { restartFailed });
  };
  /** Leaves the closed state (the page is about to reload or follow a preparation). */
  const reopenSession = () => {
    clearInterval(recoverTimer); recoverTimer = 0;
    closed = false; doc.xrbSessionClosed = false; restartFailed = false;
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
  // XR Build restarting by itself (an Update, the background Rebuild, a plugin change, a full restart after its own code
  // changed) tells every open page as the old panel stops serving. A page not already following that restart (its own
  // Restart, Rebuild or Update) follows it now, so the gap while the panel starts again is never taken for a closed session.
  const followRestart = detail => {
    if (closed || busy() || !source || typeof detail?.instanceId !== 'string') return;
    // Set before the module loads, so a stream error in between does not start the closed-session check.
    following = true;
    clearConnectionNotice();
    void import('../shell/navigation.js').then(({ followPanelRestart }) => followPanelRestart(source, { instanceId: detail.instanceId }))
      .catch(() => {}).finally(() => { following = false; });
  };
  // Failed page requests share one notice and the existing connectivity check; do not retry the original action.
  const connectionLost = () => {
    if (closed || busy() || !source) return;
    connectionLosses++;
    reconnecting ??= toast({ id: 'panel-reconnecting', title: 'Panel is not reachable', message: 'Reconnecting…', timeoutMs: 0 }, doc);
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
      let detail = null;
      try { detail = JSON.parse(message.data); doc.dispatchEvent(new doc.defaultView.CustomEvent('ds-restart-transfer', { detail })); } catch {}
      // A restart this page already follows took the event above.
      followRestart(detail);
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
    const readingUpdate = ++updateRead, lossesBefore = connectionLosses;
    const [panel, update] = await Promise.all([read('/api/panel'), read('/api/update/available')]);
    if (!panel) void checkLost();
    if (panel) {
      // A page request failed after this read began, so its answer may predate the failure: Reconnecting stays until a
      // later read or ping answers.
      if (lossesBefore === connectionLosses) clearConnectionNotice();
      activation?.ping({ app: 'ds-control-panel', instanceId: panel.instanceId, updateActivation: panel.updateActivation });
      updateQueued = !!panel.updateQueued; repaint();
      set('restart', { needed: !!panel.outdated, reason: restartReason(panel) });
    }
    // A reply captured before a live availability event must not bring back its old offer.
    if (update && (update.devSnapshot || readingUpdate === updateRead)) showUpdate(update);
  };
  let drawer = null, extensions = null;
  const noteRestartingUpdate = job => { if (autoRestartsAfter(job) && !job.cancelled) activation?.completed(job.id); };
  const refreshExtensions = options => extensions?.ready(options);
  const configure = ({ actions: next = {}, origin: nextOrigin = null, console: options = {} } = {}) => {
    current = { ...current, ...next };
    // The console needs the panel: it mounts with the first known origin.
    if (nextOrigin && !drawer) {
      drawer = mountConsole(doc, { ...options, barView, origin: nextOrigin });
      extensions = mountPanelExtensions(doc, drawer, nextOrigin);
      // A finished Update changes what is needed: read the status routes again at once.
      watchBackgroundFailures(doc, drawer);
      drawer.onJob((job, previous) => {
        if (job.kind === 'update' && ['done', 'failed', 'cancelled'].includes(job.state) && previous?.state !== job.state) {
          // A finished Update with no earlier state on this page came in the catch-up a stream gets for every job when it
          // opens before the jobs read answers (console.ts connect): this page never saw it end, and its choice may be settled.
          if (job.state === 'done' && previous) announceUpdateNotice(job, { doc, origin: source });
          noteRestartingUpdate(job);
          void refresh();
        }
      });
    }
    if (nextOrigin && nextOrigin !== source) {
      source = nextOrigin; clearInterval(timer);
      activation?.dispose(); activation = observeUpdateActivation(doc, source, async ping => {
        const outcome = await swapPage(source, ping, doc, { update: true });
        // A reloaded page shows the Update's notice from its own first read below; a resumed one shows it here.
        if (outcome === 'resumed') showCarriedUpdateNotice(doc, source, { onLogged: entry => drawer?.addActivity(entry) });
        return outcome;
      });
      timer = setInterval(() => { if (!doc.hidden) void refresh(); }, POLL_MS);
      // The first read waits for the page's own content (whenPageReady): it must never queue behind these routes.
      // The panel's uiRevision at load is what a later restart compares against to decide whether this page can stay.
      void whenPageReady(doc).then(() => {
        showCarriedUpdateNotice(doc, source, { onLogged: entry => drawer?.addActivity(entry) });
        void read('/api/ping').then(ping => { rememberUiRevision(doc, ping); activation?.ping(ping); });
        return refresh();
      });
    }
  };
  let mounts = 0;
  const remove = () => { clearConnectionNotice(); clearInterval(timer); clearInterval(recoverTimer); activation?.dispose(); doc.removeEventListener('ds-events', watchStream); extensions?.dispose(); drawer?.dispose(); drawer = null; doc.removeEventListener('click', outside); doc.defaultView?.removeEventListener('resize', closeMore); resized.disconnect(); barView.dispose(); moreMenu.remove(); bar.remove(); doc.body.classList.remove('ds-has-status-bar'); delete doc.xrbStatusBar; };
  const api = { bar, set, showUpdate, refresh, configure, syncBlocked, closeSession, connectionLost, noteRestartingUpdate, refreshExtensions,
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
