// While the product menu is open the browser loads the sections a click would open (Hands, Cameras, Debug and Apps) out of
// sight with speculation rules, so the click shows a page already drawn. A page loaded that way holds its writes, streams,
// sessions and repeating reads until it is shown (shared/prerender.js, theme.js). Where the browser does not load them
// (setting off, DevTools attached, memory pressure) the click is an ordinary navigation.
const SECTIONS = Object.freeze({ projects: '/', hands: '/hands/', calibration: '/calibration/', debug: '/debug/' });
// Chrome prerenders up to ten pages for rules of this eagerness; each of ours is a full page, so far fewer are asked for.
export const SECTION_PRERENDER_LIMIT = 4;
// After the menu closes without a click the pages stay a short while for a reopen, then are dropped.
export const KEEP_AFTER_CLOSE_MS = 15000;
// Pages loaded longer ago than this are loaded again when the menu opens: what they read may have changed.
export const MAX_AGE_MS = 30000;
// A burst of writes loads the pages again once.
export const WRITE_SETTLE_MS = 1000;
// Routes the page in view posts to again and again without changing what a section reads: the Hands session's status,
// heartbeat and acknowledgements, the Cameras capture heartbeat, and log lines. Counting them would load every section again on each beat.
const QUIET_WRITES = /^\/api\/(?:hands\/session\/|calibration\/capture$|activity$)/;

/** A finished request that changes what a section would show. */
export function changesSections({ method, url }, origin) {
  if (method === 'GET' || method === 'HEAD') return false;
  try { const target = new URL(url, origin); return target.origin === origin && !QUIET_WRITES.test(target.pathname); } catch { return false; }
}

/** Menu items that open a section of this origin, other than the page in view and the sections it switches to in place: `{ id, href }`, at most the limit. */
export function sectionTargets(menu, origin, inPlace = []) {
  const found = [];
  for (const item of menu.querySelectorAll('[data-navigation]')) {
    const path = SECTIONS[item.dataset.navigation];
    if (path === undefined || inPlace.includes(item.dataset.navigation) || item.getAttribute('aria-current') === 'page') continue;
    let url;
    try { url = new URL(item.href); } catch { continue; }
    if (url.origin !== origin || url.pathname !== path || url.search || url.hash) continue;
    found.push({ id: item.dataset.navigation, href: url.href });
  }
  return found.slice(0, SECTION_PRERENDER_LIMIT);
}

/** The browser can prerender and the tab is in view. */
export const canPrerenderSections = doc => doc.visibilityState === 'visible' && !doc.prerendering && !doc.xrbPanelRestarting
  && !!doc.defaultView.HTMLScriptElement?.supports?.('speculationrules') && !doc.defaultView.navigator?.connection?.saveData;

/**
 * Keeps the speculation rule for the menu's sections: added when the menu opens or an item is hovered or focused, kept a
 * moment after it closes, and loaded again when a write in this page finished (the pages read what it changed) or when
 * the pages are old. A navigation ends the document and with it the rule; the browser then shows the loaded page.
 */
export function mountSectionPrerender(menu, { doc = menu.ownerDocument, origin = doc.location.origin, inPlace = [] } = {}) {
  const view = doc.defaultView;
  const events = new AbortController(), signal = events.signal;
  let rule = null, hrefs = [], loadedAt = 0, add = 0, drop = 0, again = 0;
  const remove = () => { view.clearTimeout(add); add = 0; rule?.remove(); rule = null; hrefs = []; };
  const write = list => {
    view.clearTimeout(add);
    rule?.remove(); rule = null;
    hrefs = list.map(target => target.href);
    loadedAt = Date.now();
    // A rule removed and added back in one task keeps the page it had loaded: add the new one a task later.
    add = view.setTimeout(() => {
      add = 0;
      rule = doc.createElement('script');
      rule.type = 'speculationrules';
      rule.dataset.sectionPrerender = '';
      rule.textContent = JSON.stringify({ prerender: [{ source: 'list', urls: hrefs, eagerness: 'immediate' }] });
      doc.head.append(rule);
    }, 0);
  };
  /** Asks for every section of the menu unless they are already loaded and recent. */
  const ensure = () => {
    view.clearTimeout(drop);
    const list = canPrerenderSections(doc) ? sectionTargets(menu, origin, inPlace) : [];
    if (!list.length) { remove(); return; }
    if (hrefs.length && Date.now() - loadedAt <= MAX_AGE_MS && list.every(target => hrefs.includes(target.href))) return;
    write(list);
  };
  const refresh = () => {
    if (!hrefs.length) return;
    const list = canPrerenderSections(doc) ? sectionTargets(menu, origin) : [];
    if (list.length) write(list); else remove();
  };
  const closed = () => { view.clearTimeout(drop); drop = view.setTimeout(remove, KEEP_AFTER_CLOSE_MS); };
  const hovered = event => { if (!menu.hidden && event.target.closest?.('[data-navigation]')) ensure(); };
  // Every page opens and closes its menu through the `hidden` attribute.
  let open = !menu.hidden;
  const watch = new view.MutationObserver(() => { if (open === !menu.hidden) return; open = !menu.hidden; if (open) ensure(); else closed(); });
  watch.observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  if (open) ensure();
  menu.addEventListener('pointerover', hovered, { signal });
  menu.addEventListener('focusin', hovered, { signal });
  doc.addEventListener('xrb-write', event => { if (!changesSections(event.detail, origin)) return; view.clearTimeout(again); again = view.setTimeout(refresh, WRITE_SETTLE_MS); }, { signal });
  view.addEventListener('pageshow', event => { if (event.persisted) refresh(); }, { signal });
  return { dispose() { events.abort(); watch.disconnect(); view.clearTimeout(drop); view.clearTimeout(again); remove(); } };
}
