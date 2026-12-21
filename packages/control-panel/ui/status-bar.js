// Maintenance priority is Restart, Rebuild, then Update. Restart is a fallback under More, not a status chip.
// A failed Update does not change this order. A queued or running Update still blocks Restart and Rebuild.
// On the right, Jobs, Logs and Debug
// open the console drawer on that tab.
// When the panel stops answering and nothing is restarting or preparing it, the session is closed: the page shows the
// Session closed dialog (session-closed.js) and the bar stays the default one, More alone, offering no maintenance.
import { mountConsole, whenPageReady } from './console.js';
import { mountPanelExtensions } from './panel-extensions.js';
import { iconSvg, openFloating } from './design-system.js';
import { hideSessionClosed, showSessionClosed } from './session-closed.js';
import { observeUpdateActivation } from './update-activation.js';
import { toast } from './toast.js';
import { RELOADING_LABEL, watchingRestart } from './panel-away.js';
import { rememberUiRevision, swapPage } from './panel-swap.js';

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
  bar.className = 'xrb-status-bar';
  bar.setAttribute('aria-label', 'Status bar');
  let current = { ...actions };
  const items = new Map();
  // More: always first on the left, whatever maintenance shows after it.
  const more = doc.createElement('button');
  more.type = 'button'; more.className = 'xrb-status-item xrb-status-more'; more.dataset.statusMenu = 'more';
  more.setAttribute('aria-label', 'More actions'); more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false');
  more.dataset.tooltip = 'More actions';
  more.innerHTML = iconSvg('more-vertical');
  const moreMenu = doc.createElement('div');
  moreMenu.className = 'menu xrb-menu xrb-status-more-menu'; moreMenu.setAttribute('role', 'menu'); moreMenu.setAttribute('aria-label', 'More actions'); moreMenu.hidden = true;
  const moreButtons = new Map();
  for (const entry of MORE_ITEMS) {
    const button = doc.createElement('button');
    button.type = 'button'; button.setAttribute('role', 'menuitem'); button.dataset.statusMore = entry.id; button.textContent = entry.label; button.dataset.tooltip = entry.hint;
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-disabled') === 'true') return;
      closeMore();
      const run = current[entry.id]; if (run) void Promise.resolve(run()).catch(() => {});
    });
    moreButtons.set(entry.id, { button, entry });
    moreMenu.append(button);
  }
  const closeMore = () => { moreMenu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
  more.addEventListener('click', () => {
    if (!moreMenu.hidden) { closeMore(); return; }
    openFloating(moreMenu, { anchor: more }); more.setAttribute('aria-expanded', 'true');
  });
  moreMenu.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); closeMore(); more.focus(); } });
  const outside = event => { if (!more.contains(event.target) && !moreMenu.contains(event.target)) closeMore(); };
  doc.addEventListener('click', outside);
  doc.defaultView?.addEventListener('resize', closeMore);
  bar.append(more);
  doc.body.append(moreMenu);
  for (const item of STATUS_ITEMS) {
    const button = doc.createElement('button'), inMore = item.id === 'restart';
    button.type = 'button'; button.dataset.statusItem = item.id; button.dataset.needed = 'false';
    if (inMore) {
      button.setAttribute('role', 'menuitem');
      button.textContent = item.label;
    } else {
      button.className = 'xrb-status-item';
      const dot = doc.createElement('span'); dot.className = 'xrb-status-item-dot'; dot.setAttribute('aria-hidden', 'true');
      const label = doc.createElement('span'); label.textContent = item.label;
      button.append(dot, label);
    }
    button.dataset.tooltip = item.idle;
    button.addEventListener('click', () => {
      if (button.hidden || button.getAttribute('aria-disabled') === 'true' || (inMore && moreMenu.hidden)) return;
      if (inMore) { closeMore(); more.focus(); }
      const run = current[item.id]; if (run) void Promise.resolve(run()).catch(() => {});
    });
    items.set(item.id, { button, item, needed: false, reason: '', blocked: '', forced: null });
    (inMore ? moreMenu : bar).append(button);
  }
  const reloading = doc.createElement('span');
  reloading.className = 'xrb-status-item xrb-status-reloading'; reloading.dataset.statusReloading = ''; reloading.setAttribute('role', 'status');
  const spinner = doc.createElement('span'); spinner.className = 'xrb-status-reloading-spinner'; spinner.setAttribute('aria-hidden', 'true');
  const reloadingText = doc.createElement('span'); reloadingText.textContent = RELOADING_LABEL;
  reloading.append(spinner, reloadingText);
  reloading.hidden = true;
  bar.append(reloading);
  doc.body.append(bar);
  doc.body.classList.add('xrb-has-status-bar');
  const paint = (entry) => {
    const { button, item, needed, reason } = entry;
    // A page may force a blocker (disabled / disabledReason); otherwise it follows the console's jobs and run.
    const blocked = entry.forced ? (entry.forced.disabled ? entry.forced.reason || 'Not available now' : '') : entry.blocked;
    const assetsChanged = item.id === 'restart' && doc.xrbPanelAssetsChanged;
    button.dataset.needed = String(!!(needed || assetsChanged) && !blocked);
    button.setAttribute('aria-disabled', String(!!blocked));
    button.dataset.tooltip = blocked || (assetsChanged ? 'Panel files changed' : reason) || item.idle;
    button.setAttribute('aria-label', `${item.label}${blocked ? ' (unavailable)' : ''}`);
  };
  /** The panel stopped (Session closed): set by closeSession, cleared only when a preparation takes over. */
  let closed = false, reconnecting = null;
  const clearConnectionNotice = () => { reconnecting?.close(true); reconnecting = null; };
  /** A Rebuild, Rebuild all or app Rebuild is queued or running: it answers the need, so Rebuild hides until it ends. */
  let rebuilding = false;
  /** One just ended: Rebuild stays hidden until the status routes are read again, so the old need never flashes back. */
  let settling = false;
  /** Shows only the highest needed action. */
  const syncVisible = () => {
    const needed = Object.fromEntries([...items].map(([id, entry]) => [id, entry.needed]));
    const shared = doc.xrbConsole, last = shared?.latestMaintenance;
    const updateBlocked = !!shared?.appRunning || !!doc.xrbPanelRestarting || items.get('update').button.getAttribute('aria-disabled') === 'true';
    // A closed session offers no maintenance: the stopped server could not run it.
    // The bar stays the default one (More only) while closed. A running rebuild hides Rebuild; the refresh when its job
    // ends shows it again only if the need remains.
    const visible = closed ? [] : visibleMaintenance(needed, { panelAssetsChanged: !!doc.xrbPanelAssetsChanged,
      rebuildFailed: last?.state === 'failed' && last.kind !== 'update', updateBlocked })
      .filter(id => !((rebuilding || settling) && id === 'rebuild'));
    // The reloaded page keeps the label until it is ready (page-loading.js sets the mark before this bar exists).
    const away = !!doc.xrbPanelRestarting || doc.documentElement.hasAttribute('data-restart-handoff');
    for (const [id, entry] of items) entry.button.hidden = away || !visible.includes(id);
    reloading.hidden = !away || closed;
    if (away) reloading.dataset.tooltip = doc.xrbPanelAwayDetail || 'The page stays as it is and the panel returns in a moment';
  };
  /** A page pushes what it knows first: `needed` with its `reason`, and optionally `disabled` with `disabledReason`. */
  const set = (id, { needed = false, reason = '', disabled, disabledReason = '' } = {}) => {
    const entry = items.get(id);
    if (!entry) return;
    // An isolated development snapshot can never Update (the panel refuses it): Update is not offered there at all,
    // whatever a page or a live event pushes.
    if (id === 'update' && doc.xrbUpdateUnavailable) { needed = false; reason = ''; }
    entry.needed = !!needed; entry.reason = reason;
    if (disabled !== undefined) entry.forced = disabled === null ? null : { disabled: !!disabled, reason: disabledReason };
    paint(entry); syncVisible(); paintMore();
  };
  /** Re-reads the blockers from the console's jobs and run state (called as they change). */
  const syncBlocked = () => {
    if (doc.xrbPanelRestarting) clearConnectionNotice();
    const shared = doc.xrbConsole;
    const kinds = shared ? [...shared.jobs.values()].filter(j => ['queued', 'running'].includes(j?.state)).map(j => j.kind) : [];
    const blockers = maintenanceBlockers(kinds, { appRunning: !!shared?.appRunning, restarting: !!doc.xrbPanelRestarting });
    const now = kinds.some(kind => kind === 'host-rebuild' || kind === 'web-build');
    const ended = rebuilding && !now;
    rebuilding = now;
    // The read that settles it starts here, after the end is seen (a job-end refresh may have begun just before).
    if (ended) { settling = true; queueMicrotask(() => void refresh()); }
    for (const [id, entry] of items) { entry.blocked = blockers[id] ?? ''; paint(entry); }
    syncVisible(); paintMore();
  };
  /** More's actions are unavailable for the reason their step is (Rebuild all waits as Rebuild does). */
  const paintMore = () => {
    for (const { button, entry } of moreButtons.values()) {
      const step = items.get(entry.blockedBy);
      const blocked = closed ? 'The panel stopped' : step ? (step.forced ? (step.forced.disabled ? step.forced.reason || 'Not available now' : '') : step.blocked) : '';
      button.setAttribute('aria-disabled', String(!!blocked));
      button.dataset.tooltip = blocked || entry.hint;
    }
  };
  for (const entry of items.values()) paint(entry);
  syncVisible();
  paintMore();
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
    try { await (await import('./navigation.js')).followPanelPreparation(source, state); } catch {} finally { following = false; }
  };
  /** The page's own work (a restart or a followed preparation) owns the dialog while it runs. */
  const busy = () => following || watchingRestart(doc) || !!doc.xrbPanelRestarting;
  /** The panel stopped: show Session closed (again, when it already is). */
  const closeSession = () => {
    if (!source) return;
    clearConnectionNotice();
    if (!closed) {
      closed = true; doc.xrbSessionClosed = true;
      syncVisible(); paintMore();
      recoverTimer = setInterval(() => void recover(), SESSION_RECOVER_MS);
    }
    showSessionClosed(doc, source, { reload });
  };
  /** Leaves the closed state (the page is about to reload or follow a preparation). */
  const reopenSession = () => {
    clearInterval(recoverTimer); recoverTimer = 0;
    closed = false; doc.xrbSessionClosed = false;
    hideSessionClosed(doc); syncVisible(); paintMore();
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
        if (ping?.app === 'xrb-control-panel') { clearConnectionNotice(); activation?.ping(ping); return; }
      }
      if (!activation?.lost()) closeSession();
    } finally { checking = false; }
  };
  // Failed page requests share one notice and the existing connectivity check; do not retry the original action.
  const connectionLost = () => {
    if (closed || busy() || !source) return;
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
      try { doc.dispatchEvent(new doc.defaultView.CustomEvent('xrb-restart-transfer', { detail: JSON.parse(message.data) })); } catch {}
    });
    event.detail?.addEventListener?.('update-activation', message => {
      try { activation?.observe(JSON.parse(message.data)); } catch {}
    });
    event.detail?.addEventListener?.('remote-update', message => {
      try {
        const status = JSON.parse(message.data);
        ++updateRead;
        showUpdate(status);
      } catch {}
    });
  };
  doc.addEventListener('xrb-events', watchStream);
  const refresh = async () => {
    if (!source || closed) return;
    const wasSettling = settling, readingUpdate = ++updateRead;
    const [panel, host, update] = await Promise.all([read('/api/panel'), read('/api/host'), read('/api/update/available')]);
    // A read begun before the rebuild ended cannot settle it; one begun after (the job-end refresh) does.
    if (!panel) void checkLost();
    if (panel) {
      clearConnectionNotice();
      activation?.ping({ app: 'xrb-control-panel', instanceId: panel.instanceId, updateActivation: panel.updateActivation });
      set('restart', { needed: !!panel.outdated, reason: restartReason(panel) });
    }
    if (host) set('rebuild', { needed: rebuildNeeded(host), reason: rebuildReason(host) });
    // A reply captured before a live availability event must not bring back its old offer.
    if (update && (update.devSnapshot || readingUpdate === updateRead)) showUpdate(update);
    if (wasSettling) { settling = false; syncVisible(); }
  };
  let drawer = null, stopExtensions = null;
  const configure = ({ actions: next = {}, origin: nextOrigin = null, console: options = {} } = {}) => {
    current = { ...current, ...next };
    // The console needs the panel: it mounts with the first known origin.
    if (nextOrigin && !drawer) {
      drawer = mountConsole(doc, { ...options, bar, origin: nextOrigin });
      stopExtensions = mountPanelExtensions(doc, drawer, nextOrigin);
      // A finished Rebuild, app Rebuild (a web build) or Update changes what is needed: read the status routes again at once.
      drawer.onJob((job, previous) => { if (['host-rebuild', 'web-build', 'update'].includes(job.kind) && ['done', 'failed', 'cancelled'].includes(job.state) && previous?.state !== job.state) void refresh(); });
    }
    if (nextOrigin && nextOrigin !== source) {
      source = nextOrigin; clearInterval(timer);
      activation?.dispose(); activation = observeUpdateActivation(doc, source, ping => swapPage(source, ping, doc));
      timer = setInterval(() => { if (!doc.hidden) void refresh(); }, POLL_MS);
      // The first read waits for the page's own content (whenPageReady): it must never queue behind these routes.
      // The panel's uiRevision at load is what a later restart compares against to decide whether this page can stay.
      void whenPageReady(doc).then(() => { void read('/api/ping').then(ping => rememberUiRevision(doc, ping)); return refresh(); });
    }
  };
  let mounts = 0;
  const remove = () => { clearConnectionNotice(); clearInterval(timer); clearInterval(recoverTimer); activation?.dispose(); doc.removeEventListener('xrb-events', watchStream); stopExtensions?.(); drawer?.dispose(); drawer = null; doc.removeEventListener('click', outside); doc.defaultView?.removeEventListener('resize', closeMore); moreMenu.remove(); bar.remove(); doc.body.classList.remove('xrb-has-status-bar'); delete doc.xrbStatusBar; };
  const api = { bar, set, refresh, configure, syncBlocked, closeSession, connectionLost,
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
