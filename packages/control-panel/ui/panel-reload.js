// Only a development panel emits browser asset changes on the page's existing stream.
import { requirePanelAssetsRestart } from './status-bar.js';
import { beginAway } from './panel-away.js';
import { saveView } from './view-state.js';
import { markRestartHandoff } from './page-loading.js';

const idleStates = new WeakMap();
function idleState(doc) {
  let state = idleStates.get(doc);
  if (!state) {
    state = { pending: false, pointer: new Set(), lastAction: 0, timer: null, writes: 0, preparing: false };
    idleStates.set(doc, state);
    const win = doc.defaultView, fetch = win.fetch;
    win.fetch = function(input, init) {
      const method = String(init?.method ?? input?.method ?? 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD') return fetch.call(this, input, init);
      state.writes++;
      try { return Promise.resolve(fetch.call(this, input, init)).finally(() => { state.writes--; }); }
      catch (error) { state.writes--; throw error; }
    };
    doc.addEventListener('pointerdown', event => { state.pointer.add(event.pointerId); state.lastAction = Date.now(); }, true);
    for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, event => { state.pointer.delete(event.pointerId); state.lastAction = Date.now(); }, true);
    for (const type of ['click', 'submit', 'keydown']) doc.addEventListener(type, () => { state.lastAction = Date.now(); }, true);
    doc.defaultView.addEventListener('blur', () => state.pointer.clear());
  }
  return state;
}
function schedulePageSwap(doc) {
  const state = idleState(doc);
  state.pending = true;
  if (state.timer || state.preparing) return;
  const attempt = async () => {
    state.timer = null;
    if (!state.pending) return;
    const busy = () => state.pointer.size || state.writes || Date.now() - state.lastAction < 700 || doc.xrbPanelRestarting ||
      [...doc.querySelectorAll('dialog[open], .dropdown-list:not([hidden]), [role="menu"]:not([hidden])')].some(el => el.getClientRects().length) ||
      [...(doc.xrbConsole?.jobs?.values() ?? [])].some(job => ['queued', 'starting'].includes(job.state));
    if (!busy()) {
      state.preparing = true;
      await doc.defaultView.fetch(doc.defaultView.location.href, { cache: 'reload', signal: AbortSignal.timeout(5000) }).catch(() => {});
      state.preparing = false;
      if (!busy()) {
        state.pending = false;
        beginAway(doc);
        saveView(doc);
        markRestartHandoff(doc.defaultView);
        doc.defaultView.location.replace(doc.defaultView.location.href);
        return;
      }
    }
    state.timer = doc.defaultView.setTimeout(attempt, 200);
  };
  state.timer = doc.defaultView.setTimeout(attempt, 200);
}

const assetPath = (href, base = location.href) => {
  try {
    const url = new URL(href, base);
    return url.origin === location.origin ? decodeURIComponent(url.pathname).replace(/^\/+/, '') : null;
  } catch { return null; }
};

/** Links whose stylesheet is `rel`, or whose stylesheet imports it. */
function linksFor(rel, doc) {
  const links = [...doc.querySelectorAll('link[rel="stylesheet"]')].filter(link => !link.dataset.xrbReplacing);
  const direct = links.filter(link => assetPath(link.href) === rel);
  if (direct.length) return direct;
  const imports = sheet => {
    try { return [...sheet.cssRules].some(rule => rule instanceof CSSImportRule && (assetPath(rule.href, sheet.href ?? location.href) === rel || (rule.styleSheet && imports(rule.styleSheet)))); } catch { return false; }
  };
  return links.filter(link => link.sheet && imports(link.sheet));
}

/** Inserts a fresh copy after `link` and removes the old one when the copy has loaded; on error the old one stays. */
function swap(link) {
  link.xrbReplacement?.remove();
  const copy = link.cloneNode(), url = new URL(link.href, location.href);
  url.searchParams.set('xrb-reload', String(Date.now()));
  copy.dataset.xrbReplacing = 'true';
  copy.addEventListener('load', () => { delete copy.dataset.xrbReplacing; link.xrbReplacement = null; link.remove(); }, { once: true });
  copy.addEventListener('error', () => { copy.remove(); if (link.xrbReplacement === copy) link.xrbReplacement = null; requirePanelAssetsRestart(link.ownerDocument); }, { once: true });
  copy.href = url.href;
  link.xrbReplacement = copy;
  link.after(copy);
}

/** Swap loaded stylesheets; page assets wait for interaction to become idle. */
export function assetsChanged(paths, doc = document) {
  for (const rel of paths) {
    const links = rel.endsWith('.css') ? linksFor(rel, doc) : [];
    if (links.length) links.forEach(swap);
    else if (rel.endsWith('.css')) requirePanelAssetsRestart(doc);
    else schedulePageSwap(doc);
  }
}

/**
 * Makes no request and opens no connection of its own: it listens on the stream the page's console already uses (its
 * own, or the one the page handed it), announced with `xrb-events`. Only a development panel sends `assets-changed`, so
 * in an ordinary launch, and on a page without the panel's console (a separate-origin gallery), nothing else happens.
 */
function start() {
  idleState(document);
  let attached = null;
  const onChange = event => {
    let paths;
    try { paths = JSON.parse(event.data).paths; } catch { return; }
    if (Array.isArray(paths)) void assetsChanged(paths.filter(p => typeof p === 'string'));
  };
  const attach = stream => {
    if (!stream || stream === attached) return;
    attached?.removeEventListener('assets-changed', onChange);
    stream.addEventListener('assets-changed', onChange);
    attached = stream;
  };
  document.addEventListener('xrb-events', event => attach(event.detail));
  attach(document.xrbConsole?.events);
  globalThis.xrbPanelReload = { assetsChanged };
}

if (globalThis.document) start();
