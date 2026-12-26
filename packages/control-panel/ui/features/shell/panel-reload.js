// Only a development panel emits browser asset changes on the page's existing stream.
import { requirePanelAssetsRestart } from '../console/status-bar.js';
import { replacePanelDocument } from './page-loading.js';
import { pressing, swapInBackground } from './background-swap.js';

const idleStates = new WeakMap();
/** An Update replaces the panel's files step by step and restarts the panel when it ends. */
const updating = doc => [...(doc.xrbConsole?.jobs?.values() ?? [])].some(job => job.kind === 'update' && ['queued', 'running'].includes(job.state));
function idleState(doc) {
  let state = idleStates.get(doc);
  if (!state) {
    state = { pending: false, timer: null, writes: 0, preparing: false, background: null };
    idleStates.set(doc, state);
    const win = doc.defaultView, fetch = win.fetch;
    win.fetch = function(input, init) {
      const method = String(init?.method ?? input?.method ?? 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD') return fetch.call(this, input, init);
      state.writes++;
      try { return Promise.resolve(fetch.call(this, input, init)).finally(() => { state.writes--; }); }
      catch (error) { state.writes--; throw error; }
    };
  }
  return state;
}
function schedulePageSwap(doc) {
  const state = idleState(doc);
  state.pending = true;
  // Files changed again while the updated page loads out of sight: load it again with them.
  if (state.background) { state.background.refresh(); return; }
  if (state.timer || state.preparing) return;
  const busy = () => pressing(doc) || state.writes || doc.xrbPanelRestarting || updating(doc) ||
    [...doc.querySelectorAll('dialog[open], .dropdown-list:not([hidden]), [role="menu"]:not([hidden])')].some(el => el.getClientRects().length) ||
    [...(doc.xrbConsole?.jobs?.values() ?? [])].some(job => ['queued', 'starting'].includes(job.state));
  const attempt = async () => {
    state.timer = null;
    if (!state.pending) return;
    if (!busy()) {
      state.preparing = true;
      state.background = swapInBackground(doc, { busy });
      const shown = await state.background.done;
      state.background = null;
      if (shown) { state.pending = false; state.preparing = false; return; }
      await doc.defaultView.fetch(doc.defaultView.location.href, { cache: 'reload', signal: AbortSignal.timeout(5000) }).catch(() => {});
      state.preparing = false;
      if (!busy()) {
        state.pending = false;
        replacePanelDocument(doc);
        return;
      }
    }
    state.timer = doc.defaultView.setTimeout(attempt, 200);
  };
  state.timer = doc.defaultView.setTimeout(attempt, 200);
}

/** The file's own path: the panel serves its files under /rev/<revision>/, a prefix that names the version the page loaded, not the file. */
const REVISION_PREFIX = /^rev\/[0-9a-f]{16}\//;
const assetPath = (href, base = location.href) => {
  try {
    const url = new URL(href, base);
    return url.origin === location.origin ? decodeURIComponent(url.pathname).replace(/^\/+/, '').replace(REVISION_PREFIX, '') : null;
  } catch { return null; }
};

/** Links whose stylesheet is `rel`, or whose stylesheet imports it. */
function linksFor(rel, doc) {
  const links = [...doc.querySelectorAll('link[rel="stylesheet"]')].filter(link => !link.dataset.dsReplacing);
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
  // The copy loads from the ordinary path: the edit changed the revision, and the page's old revision path no longer answers.
  const copy = link.cloneNode(), url = new URL(link.href, location.href);
  url.pathname = url.pathname.replace(/^\/rev\/[0-9a-f]{16}\//, '/');
  url.searchParams.set('xrb-reload', String(Date.now()));
  copy.dataset.dsReplacing = 'true';
  copy.addEventListener('load', () => { delete copy.dataset.dsReplacing; link.xrbReplacement = null; link.remove(); }, { once: true });
  copy.addEventListener('error', () => { copy.remove(); if (link.xrbReplacement === copy) link.xrbReplacement = null; requirePanelAssetsRestart(link.ownerDocument); }, { once: true });
  copy.href = url.href;
  link.xrbReplacement = copy;
  link.after(copy);
}

/**
 * Swap loaded stylesheets; page assets wait for interaction to become idle. A stylesheet that changed with scripts, as a
 * pull renaming classes in both does, comes in with the page swap: swapped alone it styles the old markup by the new names
 * while the scripts wait for an open dialog, Update's progress among them. One that changes while a page swap waits or an
 * Update runs waits with it for the same reason.
 */
export function assetsChanged(paths, doc = document) {
  const styles = paths.filter(rel => rel.endsWith('.css'));
  if (styles.length < paths.length || idleState(doc).pending || updating(doc)) { schedulePageSwap(doc); return; }
  for (const rel of styles) {
    const links = linksFor(rel, doc);
    if (links.length) links.forEach(swap);
    else requirePanelAssetsRestart(doc);
  }
}

/**
 * Listens on the stream the page's console already uses, announced with `ds-events`; it opens no new connection.
 * Only a development panel sends `assets-changed`. The replacement page loads out of sight before the swap where the
 * browser can (background-swap.js), and is otherwise warmed first.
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
  document.addEventListener('ds-events', event => attach(event.detail));
  attach(document.xrbConsole?.events);
  globalThis.xrbPanelReload = { assetsChanged };
}

if (globalThis.document) start();
