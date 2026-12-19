// While the panel restarts, the page stays on screen and shows one status-bar label, "Reloading automatically…", where
// Restart was. Controls that send something to the panel wait: they show disabled with a tooltip, and nothing they would
// have sent is kept for later. Every restart path (Restart, Rebuild's restart, Update activation, a followed preparation
// and the reloaded page's own handoff) goes through here so there is one picture and one rule.
export const RELOADING_LABEL = 'Reloading automatically…';
export const AWAY_TOOLTIP = 'Waiting for the panel to reload';
/** Controls whose press sends to the panel. A page may mark its own with `data-sends-to-panel`. */
export const SENDING_CONTROLS = [
  '.action-button', 'button[type="submit"]', 'input[type="submit"]', '[data-sends-to-panel]', '#hands-start-stop', '#cal-start', '#cal-save',
  '[data-preset-store]', '[data-setup-install]', '[data-run-settings-reset]',
].join(',');
/** A button that only closes or cancels a dialog never reaches the panel. */
const LOCAL_ONLY = 'form[method="dialog"] button:not([type="submit"]), [data-away-safe]';
const MARK = 'data-away-disabled', SAVED = 'data-away-tooltip';

const sends = element => element instanceof Element && element.matches(SENDING_CONTROLS) && !element.matches(LOCAL_ONLY);

function mark(doc) {
  for (const element of doc.querySelectorAll(SENDING_CONTROLS)) {
    if (!sends(element) || element.hasAttribute(MARK)) continue;
    element.setAttribute(MARK, '');
    if (element.hasAttribute('data-tooltip')) element.setAttribute(SAVED, element.getAttribute('data-tooltip'));
    element.setAttribute('data-tooltip', AWAY_TOOLTIP);
    element.setAttribute('aria-disabled', 'true');
  }
}
function unmark(doc) {
  for (const element of doc.querySelectorAll(`[${MARK}]`)) {
    element.removeAttribute(MARK);
    if (element.hasAttribute(SAVED)) { element.setAttribute('data-tooltip', element.getAttribute(SAVED)); element.removeAttribute(SAVED); }
    else element.removeAttribute('data-tooltip');
    element.removeAttribute('aria-disabled');
  }
}

/** The state of one document, kept off `document` so tests can build one around any DOM. */
const states = new WeakMap();
const stateOf = doc => { let s = states.get(doc); if (!s) states.set(doc, s = { away: false, observer: null, block: null }); return s; };

/** Whether the panel is away (restarting) for this document. */
export const isAway = (doc = document) => !!doc.xrbPanelRestarting;

/** Starts waiting: label up, sending controls paused. Idempotent. */
export function beginAway(doc = document, detail = '') {
  const state = stateOf(doc);
  // The detail (a preparation step) can change while away; the label shows the newest.
  doc.xrbPanelAwayDetail = detail;
  if (state.away) { doc.xrbStatusBar?.syncBlocked(); return; }
  state.away = true;
  doc.xrbPanelRestarting = true;
  doc.documentElement.dataset.panelAway = '';
  doc.xrbStatusBar?.syncBlocked();
  mark(doc);
  // Rows the page draws while away are paused too, from the moment they exist.
  state.observer = new doc.defaultView.MutationObserver(() => mark(doc));
  state.observer.observe(doc.body, { childList: true, subtree: true });
  // A paused control also ignores a press that arrives before the mark (a keyboard Enter on a focused field submits).
  state.block = event => {
    const target = event.target instanceof Element ? event.target.closest(SENDING_CONTROLS) : null;
    if (event.type === 'submit' ? !event.target.matches?.('form[method="dialog"]') : target && sends(target)) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  for (const type of ['click', 'submit']) doc.addEventListener(type, state.block, true);
}

/** Stops waiting. */
export function endAway(doc = document) {
  const state = stateOf(doc);
  if (!state.away) return;
  state.away = false;
  state.observer?.disconnect(); state.observer = null;
  for (const type of ['click', 'submit']) doc.removeEventListener(type, state.block, true);
  state.block = null;
  doc.xrbPanelRestarting = false; doc.xrbPanelAwayDetail = '';
  delete doc.documentElement.dataset.panelAway;
  unmark(doc);
  doc.xrbStatusBar?.syncBlocked();
}

/** A request that would go to the absent panel is refused here rather than sent or kept: the caller never queues it. */
export const awayError = () => Object.assign(new Error('The panel is restarting'), { status: 503, data: { error: 'The panel is restarting' } });
