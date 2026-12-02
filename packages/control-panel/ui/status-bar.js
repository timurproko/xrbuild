// The panel's maintenance status bar: Restart, Rebuild and Update along the bottom of every page. Each is grey while
// not needed and shown in its own colour when it is, with the reason on hover; clicking runs the action either way.

/** In bar order, with the colour each takes when needed. */
export const STATUS_ITEMS = Object.freeze([
  Object.freeze({ id: 'restart', label: 'Restart', idle: 'Restart the panel' }),
  Object.freeze({ id: 'rebuild', label: 'Rebuild', idle: 'Rebuild the host, plugins and application components' }),
  Object.freeze({ id: 'update', label: 'Update', idle: 'Fetch and update the core and the workspace' }),
]);
const POLL_MS = 30000;

/** Whether each action is needed, from the panel's own status routes (the same rules the Apps page uses). */
export const rebuildNeeded = host => !!host && (!!host.componentsNeedRebuild || !host.exists || !!host.outdated);
export function rebuildReason(host) {
  if (!host) return '';
  if (host.componentsNeedRebuild) return 'Application components changed: Rebuild prepares them';
  if (!host.exists) return host.hostProblem ?? 'The host is not built yet';
  if (host.outdated) return `Host sources or plugins changed${host.newestSource ? ` (${host.newestSource})` : ''}`;
  return '';
}
export const restartReason = panel => panel?.outdated ? `${panel.newestSource ?? 'Panel code'} changed after the panel started: Restart loads it` : '';
export function updateReason(status) {
  if (!status?.available) return '';
  const roles = ['core', 'workspace'].filter(role => status[role]?.available);
  return `New commits on ${roles.map(role => `${role} (origin/${status[role].branch})`).join(' and ') || 'the remote'}`;
}

/**
 * Mounts the bar once per document. `actions` run on click; with `origin` the bar keeps itself current from the panel's
 * status routes. `set(id, { needed, reason })` lets a page push a state it learns first (the Apps page's live events).
 */
export function mountStatusBar(doc = document, { actions = {}, origin = null } = {}) {
  // One bar per document, shared by every mount; it goes away only when its last mount is disposed.
  if (doc.xrbStatusBar) { doc.xrbStatusBar.configure({ actions, origin }); return doc.xrbStatusBar.share(); }
  const bar = doc.createElement('footer');
  bar.className = 'xrb-status-bar';
  bar.setAttribute('aria-label', 'Maintenance');
  let current = { ...actions };
  const items = new Map();
  for (const item of STATUS_ITEMS) {
    const button = doc.createElement('button');
    button.type = 'button'; button.className = 'xrb-status-item'; button.dataset.statusItem = item.id; button.dataset.needed = 'false';
    const dot = doc.createElement('span'); dot.className = 'xrb-status-item-dot'; dot.setAttribute('aria-hidden', 'true');
    const label = doc.createElement('span'); label.textContent = item.label;
    button.append(dot, label);
    button.dataset.tooltip = item.idle;
    button.addEventListener('click', () => { const run = current[item.id]; if (run) void Promise.resolve(run()).catch(() => {}); });
    items.set(item.id, { button, item });
    bar.append(button);
  }
  doc.body.append(bar);
  doc.body.classList.add('xrb-has-status-bar');
  const set = (id, { needed = false, reason = '' } = {}) => {
    const entry = items.get(id);
    if (!entry) return;
    entry.button.dataset.needed = String(!!needed);
    entry.button.dataset.tooltip = needed && reason ? reason : entry.item.idle;
    entry.button.setAttribute('aria-label', `${entry.item.label}${needed ? ' (needed)' : ''}`);
  };
  let timer = 0, source = null;
  const read = route => fetch(new URL(route, source), { cache: 'no-store' }).then(response => response.ok ? response.json() : null).catch(() => null);
  const refresh = async () => {
    if (!source) return;
    const [panel, host, update] = await Promise.all([read('/api/panel'), read('/api/host'), read('/api/update/available')]);
    if (panel) set('restart', { needed: !!panel.outdated, reason: restartReason(panel) });
    if (host) set('rebuild', { needed: rebuildNeeded(host), reason: rebuildReason(host) });
    if (update) set('update', { needed: !!update.available, reason: updateReason(update) });
  };
  const configure = ({ actions: next = {}, origin: nextOrigin = null } = {}) => {
    current = { ...current, ...next };
    if (nextOrigin && nextOrigin !== source) {
      source = nextOrigin; clearInterval(timer);
      timer = setInterval(() => { if (!doc.hidden) void refresh(); }, POLL_MS);
      void refresh();
    }
  };
  let mounts = 0;
  const remove = () => { clearInterval(timer); bar.remove(); doc.body.classList.remove('xrb-has-status-bar'); delete doc.xrbStatusBar; };
  const api = { bar, set, refresh, configure,
    /** A handle for one more mount: its dispose releases only that mount. */
    share() { mounts++; let released = false; return { ...api, dispose() { if (released) return; released = true; if (--mounts === 0) remove(); } }; } };
  doc.xrbStatusBar = api;
  configure({ origin });
  return api.share();
}
