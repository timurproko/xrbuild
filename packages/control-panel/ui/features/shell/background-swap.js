// A page that must load its updated files keeps working while the browser loads the updated page out of sight (speculation
// rules prerendering), and switches to it only once that page has drawn its content: no frozen frame or loading state
// shows in between. The hidden page reports through localStorage (theme.js), because until it is shown its sessionStorage
// is a copy and its BroadcastChannel messages do not arrive. Where the browser does not load it (another browser,
// prerendering turned off, a background tab, DevTools attached), the caller reloads the held way (replacePanelDocument).
import { BACKGROUND_SWAP_KEY, UPDATE_SWAP_PREFIX, replacePanelDocument } from './page-loading.js';

// From the rule to the hidden page's first script, which runs in well under a second on a working browser.
export const BACKGROUND_START_MS = 3000;
// A started page that has not drawn by then is shown as it is, with its own loading feedback. Loading afresh instead
// would lose its progress, and the page in view stays usable meanwhile, so the wait is generous.
export const BACKGROUND_READY_MS = 60000;
// A drawn page whose later startup reads have not all finished by then is shown as it is.
export const BACKGROUND_SETTLE_MS = 10000;
// The browser can drop a hidden page (memory pressure); load it again this many times before reloading the held way.
const RELOADS = 2;
const QUIET_MS = 700;
const SHOW_POLL_MS = 100;

const presses = new WeakMap();
/** Presses in progress and when the last press or key happened on `doc`, tracked from the first call. */
export function interaction(doc) {
  let state = presses.get(doc);
  if (!state) {
    state = { pointers: new Set(), lastAction: 0 };
    presses.set(doc, state);
    doc.addEventListener('pointerdown', event => { state.pointers.add(event.pointerId); state.lastAction = Date.now(); }, true);
    for (const type of ['pointerup', 'pointercancel']) doc.addEventListener(type, event => { state.pointers.delete(event.pointerId); state.lastAction = Date.now(); }, true);
    for (const type of ['click', 'submit', 'keydown']) doc.addEventListener(type, () => { state.lastAction = Date.now(); }, true);
    doc.defaultView.addEventListener('blur', () => state.pointers.clear());
  }
  return state;
}
/** A press is under way or just ended: a switch now would drop it. */
export const pressing = doc => { const state = interaction(doc); return state.pointers.size > 0 || Date.now() - state.lastAction < QUIET_MS; };

/** The page opted in (`data-background-swap` on its root), the browser can prerender, and the tab is in view. */
export const canSwapInBackground = doc => doc.documentElement.hasAttribute('data-background-swap') && doc.visibilityState === 'visible'
  && !!doc.defaultView.HTMLScriptElement?.supports?.('speculationrules');

const swaps = new WeakMap();
/**
 * Loads this page's address out of sight and switches to it once it has drawn its content and neither `busy` nor a
 * write from this page is under way. `done` resolves true when the switch has started, or false, leaving nothing
 * behind, when the browser did not load the page. `refresh()` loads it again, for files or data that changed since.
 * A newer swap on the same document replaces an earlier one, whose `done` resolves false.
 */
export function swapInBackground(doc = document, { busy = () => pressing(doc), kind = 'reload' } = {}) {
  swaps.get(doc)?.cancel();
  const view = doc.defaultView;
  let finish, settled = false, rules = null, nonce = '', href = '', stage = 'loading', timer = 0, poll = 0, reloads = 0, writes = 0;
  const done = new Promise(resolve => { finish = resolve; });
  const remember = value => { try { if (value) view.sessionStorage.setItem(BACKGROUND_SWAP_KEY, value); else view.sessionStorage.removeItem(BACKGROUND_SWAP_KEY); } catch { /* The hidden page then never reports, and the wait ends. */ } };
  const stop = () => { rules?.remove(); rules = null; view.clearTimeout(timer); view.clearInterval(poll); };
  const fetch = view.fetch;
  // A write changes what the hidden page already read: wait for it, then load the page again.
  const counting = function(input, init) {
    const method = String(init?.method ?? input?.method ?? 'GET').toUpperCase();
    if (settled || method === 'GET' || method === 'HEAD') return fetch.call(this, input, init);
    writes++;
    const settle = () => { if (--writes === 0 && !settled) load(); };
    try { return Promise.resolve(fetch.call(this, input, init)).finally(settle); }
    catch (error) { settle(); throw error; }
  };
  const end = shown => {
    if (settled) return;
    settled = true;
    if (swaps.get(doc) === controller) swaps.delete(doc);
    view.removeEventListener('storage', onMessage);
    doc.removeEventListener('visibilitychange', onHidden);
    if (view.fetch === counting) view.fetch = fetch;
    // A shown page keeps its rule: the navigation that follows activates the page it loaded.
    if (shown) { view.clearTimeout(timer); view.clearInterval(poll); }
    else { stop(); remember(''); }
    finish(shown);
  };
  const load = () => {
    stop();
    stage = 'loading';
    nonce = (kind === 'update' ? UPDATE_SWAP_PREFIX : '') + view.crypto.randomUUID();
    href = view.location.href;
    remember(nonce);
    // A rule removed and added back in one task keeps the page it had loaded: add the new one a task later.
    timer = view.setTimeout(() => {
      rules = doc.createElement('script');
      rules.type = 'speculationrules';
      rules.dataset.backgroundSwap = '';
      rules.textContent = JSON.stringify({ prerender: [{ source: 'list', urls: [href], eagerness: 'immediate' }] });
      doc.head.append(rules);
      timer = view.setTimeout(() => end(false), BACKGROUND_START_MS);
    }, 0);
  };
  const ready = () => {
    if (settled || stage === 'ready') return;
    stage = 'ready';
    view.clearTimeout(timer);
    poll = view.setInterval(show, SHOW_POLL_MS);
    show();
  };
  const show = () => {
    if (settled || stage !== 'ready' || writes || busy()) return;
    // Only a navigation to the address it loaded shows the hidden page; the person may have changed the address since.
    if (view.location.href !== href) { load(); return; }
    end(true);
    replacePanelDocument(doc, { held: false, kind });
  };
  function onMessage(event) {
    if (event.key !== BACKGROUND_SWAP_KEY || !event.newValue || settled) return;
    let message;
    try { message = JSON.parse(event.newValue); } catch { return; }
    if (message?.nonce !== nonce) return;
    if (message.state === 'started' && stage === 'loading') {
      stage = 'started';
      view.clearTimeout(timer);
      timer = view.setTimeout(ready, BACKGROUND_READY_MS);
    } else if (message.state === 'drawn' && (stage === 'loading' || stage === 'started')) {
      stage = 'drawn';
      view.clearTimeout(timer);
      timer = view.setTimeout(ready, BACKGROUND_SETTLE_MS);
    } else if (message.state === 'ready') {
      ready();
    } else if (message.state === 'gone') {
      if (reloads++ < RELOADS) load(); else end(false);
    }
  }
  function onHidden() { if (doc.visibilityState !== 'visible') end(false); }
  const controller = { done, refresh() { if (!settled) load(); }, cancel() { end(false); } };
  if (!canSwapInBackground(doc)) { end(false); return controller; }
  swaps.set(doc, controller);
  view.addEventListener('storage', onMessage);
  doc.addEventListener('visibilitychange', onHidden);
  view.fetch = counting;
  load();
  return controller;
}

if (globalThis.document) interaction(document);
