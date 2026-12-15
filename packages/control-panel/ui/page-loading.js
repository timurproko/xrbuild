export const PAGE_LOADING_DELAY_MS = 400;
/** A Restart hands its overlay to the page it reloads: set just before the reload, read once by that page. */
export const RESTART_HANDOFF_KEY = 'panel.restartHandoff';
const RESTART_HANDOFF_MS = 120000;
export function markRestartHandoff(view = globalThis) { try { view.sessionStorage.setItem(RESTART_HANDOFF_KEY, String(Date.now())); } catch { /* no storage: the page shows Loading */ } }
function takeRestartHandoff(view) {
  try { const at = Number(view.sessionStorage.getItem(RESTART_HANDOFF_KEY)); view.sessionStorage.removeItem(RESTART_HANDOFF_KEY); return at > 0 && Date.now() - at < RESTART_HANDOFF_MS; }
  catch { return false; }
}
/** The Restarting dialog as the restart shows it (navigation.js), so the reloaded page continues the same picture. */
function restartingOverlay(doc) {
  const dialog = doc.createElement('dialog');
  dialog.className = 'xrb-dialog xrb-progress-dialog'; dialog.dataset.xrbRestartHandoff = '';
  dialog.setAttribute('aria-labelledby', 'xrb-restart-handoff-title');
  dialog.innerHTML = '<div class="xrb-progress-status"><span class="xrb-progress-spinner" aria-hidden="true"></span><div><h3 id="xrb-restart-handoff-title">Restarting</h3><p class="muted" role="status">The page will reload when it is ready.</p></div></div>';
  dialog.addEventListener('cancel', event => event.preventDefault());
  doc.body.append(dialog);
  try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
  return dialog;
}

/** Delayed visual feedback, with explicit content readiness AND the document's resource readiness. */
export function createPageLoading({ doc = document, delayMs = PAGE_LOADING_DELAY_MS, sinceNavigation = true, indicator = null, resourcesReady = null, restartHandoff = null } = {}) {
  const view = doc.defaultView, targets = [...doc.querySelectorAll('[data-page-content]')];
  // After a Restart: the Restarting dialog stays up over the page while it loads, and drops only when the page is ready,
  // so Restart is one continuous transition with no Loading card in between.
  let handoff = (restartHandoff ?? takeRestartHandoff(view)) ? restartingOverlay(doc) : null;
  const dropHandoff = () => { if (doc.documentElement?.dataset) delete doc.documentElement.dataset.restartHandoff; if (!handoff) return; handoff.close?.(); handoff.remove(); handoff = null; };
  let disposed = false, active = 1, cycle = 1, timer = null, initialFinished = false;
  let loadListener = null;
  const documentReady = doc.readyState === 'complete' ? Promise.resolve() : new Promise(resolve => { loadListener = resolve; view.addEventListener('load', loadListener, { once: true }); });
  const resources = resourcesReady ?? documentReady;
  indicator ??= doc.querySelector('[data-page-loading]');
  if (!indicator) {
    indicator = doc.createElement('div'); indicator.id = 'page-loading'; indicator.className = 'xrb-loading-card'; indicator.dataset.pageLoading = ''; indicator.hidden = true;
    indicator.setAttribute('role','status'); indicator.setAttribute('aria-label','Loading');
    indicator.innerHTML = '<div class="xrb-progress-status"><span class="xrb-progress-spinner" aria-hidden="true"></span><div><h3>Loading</h3><p class="muted">The page will show when it is ready.</p></div></div>';
    doc.body.append(indicator);
  }
  const reveal = () => { dropHandoff(); doc.body?.removeAttribute('data-page-shell-pending'); for (const target of targets) { target.removeAttribute('data-page-pending'); target.removeAttribute('aria-busy'); target.inert = false; } };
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
    finish() { if (initialFinished) return Promise.resolve(); initialFinished = true; return release(); },
    async track(work) {
      if (disposed) return work();
      if (active++ === 0) { cycle++; start(0); }
      try { return await work(); } finally { await release(); }
    },
    dispose() { disposed = true; view.clearTimeout(timer); if(loadListener)view.removeEventListener('load',loadListener); indicator.hidden = true; reveal(); },
  };
}

export const pageLoading = typeof document !== 'undefined' && document.querySelector('[data-page-content]') ? createPageLoading() : null;
if (pageLoading) addEventListener('pagehide', () => pageLoading.dispose(), { once: true });
