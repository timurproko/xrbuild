import { beginAway, panelAwayLabel } from './panel-away.js';
import { applyView, saveView, takeView } from '../../shared/view-state.js';
export const PAGE_LOADING_DELAY_MS = 400;
export const RESTART_HANDOFF_KEY = 'panel.restartHandoff';
const RESTART_HANDOFF_KIND_KEY = 'panel.restartHandoffKind';
/** The id of the hidden page a background swap is loading (background-swap.js); theme.js reads it in that page. */
export const BACKGROUND_SWAP_KEY = 'panel.backgroundSwap';
export const UPDATE_SWAP_PREFIX = 'update:';
const RESTART_HANDOFF_MS = 120000;
/**
 * Loads this address again in place of the page, keeping its view. By default the page shows Reloading and holds its last
 * frame until the replacement has drawn; a background swap passes `held: false`, because the browser shows the page it
 * already drew out of sight (background-swap.js) at once.
 */
export function replacePanelDocument(doc = document, { held = true, kind = 'reload' } = {}) {
  const view = doc.defaultView;
  if (held) beginAway(doc, '', kind);
  saveView(doc);
  try {
    // If the browser drops the drawn page, the replacement keeps the same restart/reload label until ready.
    // theme.js reads the numeric timestamp before modules load to opt in to retaining the outgoing frame.
    view.sessionStorage.setItem(RESTART_HANDOFF_KIND_KEY, kind);
    view.sessionStorage.setItem(RESTART_HANDOFF_KEY, String(Date.now()));
    // An unfinished view has nothing useful to retain; let the replacement show its loading feedback.
    if (held && !doc.body.hasAttribute('data-page-shell-pending') && doc.xrbEnableReloadTransition) {
      doc.xrbEnableReloadTransition();
      // Chromium checks the outgoing opt-in at navigation commit; publish the rule before starting navigation.
      void view.getComputedStyle(doc.documentElement).display;
    }
  } catch { /* Without storage the replacement uses ordinary loading feedback. */ }
  view.location.replace(view.location.href);
}
function takeRestartHandoff(view) {
  try {
    const at = Number(view.sessionStorage.getItem(RESTART_HANDOFF_KEY));
    const kind = view.sessionStorage.getItem(RESTART_HANDOFF_KIND_KEY);
    view.sessionStorage.removeItem(RESTART_HANDOFF_KEY);
    view.sessionStorage.removeItem(RESTART_HANDOFF_KIND_KEY);
    if (at > 0 && Date.now() - at < RESTART_HANDOFF_MS) return ['update', 'restart'].includes(kind) ? kind : 'reload';
  } catch { /* No stored handoff. */ }
  return false;
}
/** Delayed visual feedback, with explicit content readiness AND the document's resource readiness. */
/** The Loading card a page shows while it draws; hidden until the page has taken longer than the delay. */
export function loadingCard(doc = document) {
  const card = doc.createElement('div'); card.id = 'page-loading'; card.className = 'ds-loading-card'; card.dataset.pageLoading = ''; card.hidden = true;
  card.setAttribute('role','status'); card.setAttribute('aria-label','Loading');
  card.innerHTML = '<div class="ds-progress-status"><span class="ds-progress-spinner" aria-hidden="true"></span><div><h3>Loading</h3><p class="muted">The page will show when it is ready.</p></div></div>';
  return card;
}

export function createPageLoading({ doc = document, delayMs = PAGE_LOADING_DELAY_MS, sinceNavigation = true, indicator = null, resourcesReady = null, restartHandoff = null } = {}) {
  const view = doc.defaultView, targets = [...doc.querySelectorAll('[data-page-content]')];
  // The replacement keeps the reload label and restores the saved view before releasing the old frame.
  const hiddenUpdate = doc.xrbBackgroundSwap?.startsWith(UPDATE_SWAP_PREFIX);
  const kind = restartHandoff ?? (hiddenUpdate ? 'update' : takeRestartHandoff(view));
  const updateRestart = kind === 'update';
  let handoff = !!kind;
  if (handoff && doc.documentElement?.dataset) doc.documentElement.dataset.restartHandoff = typeof kind === 'string' ? kind : 'restart';
  let savedView = handoff && !hiddenUpdate ? takeView(doc) : null;
  // The status bar mounts after the page's own startup reads; until then a placeholder bar carries the same label, and the
  // real bar replaces it when it mounts (status-bar.js).
  if (handoff && doc.body && !doc.xrbStatusBar) {
    const bar = doc.createElement('footer');
    bar.className = 'ds-status-bar'; bar.dataset.statusBarHandoff = '';
    const label = panelAwayLabel(doc);
    bar.innerHTML = `<span class="ds-status-spacer" aria-hidden="true"></span><span class="ds-status-item ds-status-reloading" data-status-reloading role="status"><span class="ds-status-reloading-spinner" aria-hidden="true"></span><span>${label}</span></span>`;
    doc.body.append(bar);
    // The bar and its label paint before React loads; the shared view then draws the same label.
    if (typeof view.HTMLElement === 'function' && bar instanceof view.HTMLElement) void import('./page-loading-view.tsx').then(({ drawReloadingBar }) => { if (bar.isConnected) drawReloadingBar(bar, label); }).catch(() => {});
  }
  const dropHandoff = () => {
    doc.querySelector('[data-status-bar-handoff]')?.remove();
    if (doc.documentElement?.dataset) { delete doc.documentElement.dataset.restartHandoff; delete doc.documentElement.dataset.restartDrawn; }
    doc.xrbStatusBar?.syncBlocked();
    handoff = false;
  };
  const restoreView = () => {
    if (!savedView) return;
    const saved = savedView; savedView = null;
    // Startup reads may draw after the reveal: apply again shortly for whatever was not there yet.
    if (!applyView(saved, doc)) view.setTimeout(() => applyView(saved, doc), 600);
  };
  let disposed = false, active = 1, cycle = 1, timer = null, initialFinished = false;
  let loadListener = null, updateContent;
  const documentReady = doc.readyState === 'complete' ? Promise.resolve() : new Promise(resolve => { loadListener = resolve; view.addEventListener('load', loadListener, { once: true }); });
  const resources = resourcesReady ?? documentReady;
  indicator ??= doc.querySelector('[data-page-loading]');
  if (!indicator) { indicator = loadingCard(doc); doc.body.append(indicator); }
  // The pages carry the card's markup in their HTML so it can show before any script loads; once React is ready the Loading
  // component draws the same content. A stand-in indicator (a Node test's) is not an element and stays as it is.
  if (typeof view.HTMLElement === 'function' && indicator instanceof view.HTMLElement) {
    const card = indicator;
    void import('./page-loading-view.tsx').then(({ drawLoadingCard }) => { if (!disposed) drawLoadingCard(card); }).catch(() => {});
  }
  const revealContent = () => {
    doc.body?.removeAttribute('data-page-shell-pending');
    for (const target of targets) { target.removeAttribute('data-page-pending'); target.removeAttribute('aria-busy'); target.inert = false; }
    restoreView();
  };
  const reveal = () => {
    dropHandoff();
    revealContent();
    doc.xrbReleaseReloadFrame?.();
  };
  const start = elapsed => {
    view.clearTimeout(timer); indicator.hidden = true; doc.body?.setAttribute('data-page-shell-pending','');
    for (const target of targets) { target.setAttribute('data-page-pending',''); target.setAttribute('aria-busy','true'); target.inert = true; }
    timer = view.setTimeout(() => { if (!disposed && !handoff) indicator.hidden = false; }, Math.max(0, delayMs - elapsed));
  };
  const pendingImages=()=>Array.from(doc.images??[]).filter(image=>!image.complete&&image.isConnected!==false&&(image.currentSrc||image.getAttribute('src'))&&image.loading!=='lazy');
  const imageReady=image=>new Promise(resolve=>{
    let observer=null;
    const finish=()=>{observer?.disconnect();image.removeEventListener('load',finish);image.removeEventListener('error',finish);resolve();};
    image.addEventListener('load',finish,{once:true});image.addEventListener('error',finish,{once:true});
    // Re-rendered rows can detach an image without ever delivering its load/error event.
    if(doc.body&&view.MutationObserver){observer=new view.MutationObserver(()=>{if(!image.isConnected||!image.getAttribute('src'))finish();});observer.observe(doc.body,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});}
    if(image.complete||image.isConnected===false)finish();
  });
  const ready = async () => {
    await resources;
    if (handoff && updateRestart && !disposed) {
      // A replacement without a retained frame can already show its normal content while plugin reads finish.
      revealContent();
      await Promise.all([updateContent, doc.xrbStatusBar?.refreshExtensions()]);
    }
    // Include replacement images rather than waiting forever for detached, cancelled requests.
    do { await Promise.all([...pendingImages().map(imageReady),Promise.resolve(doc.fonts?.ready).catch(()=>{})]); } while(!disposed&&pendingImages().length);
  };
  const release = async () => {
    if (disposed || --active > 0) return;
    const current = cycle;
    await ready();
    if (disposed || active || cycle !== current) return;
    view.clearTimeout(timer); indicator.hidden = true; reveal();
  };
  start(sinceNavigation ? view.performance.now() : 0);
  return {
    updateRestart,
    /**
     * After an Update, the page has drawn its content from what the page before it knew: it shows now, and Restarting stays
     * up until `finish`'s content has loaded. A hidden page tells the page in view that it can switch (theme.js reads
     * data-restart-drawn); a page loaded the held way lets the old frame go.
     */
    showKnown() {
      if (disposed || !handoff || !updateRestart) return;
      view.clearTimeout(timer); indicator.hidden = true;
      revealContent();
      if (doc.documentElement?.dataset) doc.documentElement.dataset.restartDrawn = '';
      doc.xrbReleaseReloadFrame?.();
    },
    finish(remainingContent) {
      if (initialFinished) return Promise.resolve();
      initialFinished = true; updateContent = remainingContent;
      return release();
    },
    async track(work) {
      if (disposed) return work();
      if (active++ === 0) { cycle++; start(0); }
      try { return await work(); } finally { await release(); }
    },
    dispose() { disposed = true; view.clearTimeout(timer); if(loadListener)view.removeEventListener('load',loadListener); indicator.hidden = true; reveal(); },
  };
}

/**
 * A page loaded out of sight for a background swap (background-swap.js) takes, once shown, the view the page before it
 * saved on leaving. It drew everything before it was shown, so it never holds a frame: the handoff the leaving page wrote
 * for a fresh load is dropped. Until shown, its sessionStorage was a copy taken before the leaving page saved its view.
 */
export function adoptBackgroundSwap(doc = document) {
  if (!doc.prerendering || !doc.xrbBackgroundSwap) return;
  doc.addEventListener('prerenderingchange', () => {
    const view = doc.defaultView;
    try { view.sessionStorage.removeItem(RESTART_HANDOFF_KEY); view.sessionStorage.removeItem(RESTART_HANDOFF_KIND_KEY); view.sessionStorage.removeItem(BACKGROUND_SWAP_KEY); } catch { /* Nothing to drop. */ }
    const saved = takeView(doc);
    if (!saved) return;
    const apply = () => { if (!applyView(saved, doc)) view.setTimeout(() => applyView(saved, doc), 600); };
    // A page shown before it finished drawing (its wait ran out) takes the view when it reveals its content.
    if (!doc.body?.hasAttribute('data-page-shell-pending')) { apply(); return; }
    const revealed = new view.MutationObserver(() => {
      if (doc.body.hasAttribute('data-page-shell-pending')) return;
      revealed.disconnect();
      apply();
    });
    revealed.observe(doc.body, { attributes: true, attributeFilter: ['data-page-shell-pending'] });
  }, { once: true });
}

export const pageLoading = typeof document !== 'undefined' && document.querySelector('[data-page-content]') ? createPageLoading() : null;
if (pageLoading) addEventListener('pagehide', () => pageLoading.dispose(), { once: true });
if (typeof document !== 'undefined') adoptBackgroundSwap(document);
