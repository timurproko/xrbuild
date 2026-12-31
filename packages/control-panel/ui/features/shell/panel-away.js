// While the panel restarts, the page stays on screen and shows one status-bar label, "Restarting".
// Controls that send something to the panel wait: they show disabled with a tooltip, and nothing they would
// have sent is kept for later. Every restart path (Restart, Rebuild's restart, Update activation, a followed preparation
// and the reloaded page's own handoff) goes through here so there is one picture and one rule.
export const RESTARTING_LABEL = 'Restarting';
export const RELOADING_LABEL = 'Reloading';
export const panelAwayLabel = doc => (doc.xrbPanelAwayKind ?? doc.documentElement?.dataset.restartHandoff) === 'reload' ? RELOADING_LABEL : RESTARTING_LABEL;
export const AWAY_TOOLTIP = 'Waiting for the panel to reload';
/** Whether the page shows that the panel restarts. A new document can carry the restart handoff before the away flag is set. */
export const panelRestarting = doc => !!doc.xrbPanelRestarting || !!doc.xrbUpdateRestarting || !!doc.documentElement?.hasAttribute('data-restart-handoff');

// Update still needs its status during warm preparation and hydration, when the panel can serve requests.
export function showUpdateRestart(doc, active) {
  if (!!doc.xrbUpdateRestarting === active) return;
  doc.xrbUpdateRestarting = active;
  doc.xrbStatusBar?.syncBlocked();
}
/** Controls whose press sends to the panel. A page may mark its own with `data-sends-to-panel`. */
export const SENDING_CONTROLS = [
  '.action-button', '.ds-run-button', 'button[type="submit"]', 'input[type="submit"]', '[data-sends-to-panel]', '#hands-start-stop', '#cal-start', '#cal-save',
  '[data-preset-store]', '[data-preset-reset]', '[data-setup-install]', '[data-run-settings-reset]',
  // The Hands layer editor (the page's and the Apps dialog's): every control in it but Use saved and the colour swatches of Smoothing and Constraints (browser-local) ends in a write.
  '.hands-postprocessing button:not([data-mesh-discard]):not([data-correction-discard]):not([data-corrective-swatch])', '.hands-postprocessing input', '#hands-layer-picker .dropdown-btn',
].join(',');
/** A button that only closes or cancels a dialog, or acts on the page alone (choosing a local file), never reaches the panel. */
const LOCAL_ONLY = 'form[method="dialog"] button:not([type="submit"]), [data-away-safe], [data-setup-choose]';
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
// A control that redraws its own tooltip while away (the run button on each state change) must not lose the wait message;
// its newest tooltip is kept for when the page returns.
function keepWaitTooltip(doc) {
  for (const element of doc.querySelectorAll(`[${MARK}]`)) {
    const current = element.getAttribute('data-tooltip');
    if (current === AWAY_TOOLTIP) continue;
    if (current === null) element.removeAttribute(SAVED); else element.setAttribute(SAVED, current);
    element.setAttribute('data-tooltip', AWAY_TOOLTIP);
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
const stateOf = doc => { let s = states.get(doc); if (!s) states.set(doc, s = { away: false, observer: null, block: null, watching: false }); return s; };

export const watchingRestart = doc => stateOf(doc).watching;
/** Manual Restart, Rebuild and Update can all observe the same switch; only one owns the document's swap. */
export function watchRestart(doc) {
  const state = stateOf(doc);
  if (state.watching) return null;
  state.watching = true;
  let owned = true;
  return () => { if (owned) { owned = false; state.watching = false; } };
}

/** Starts waiting: label up, sending controls paused. Idempotent. */
export function beginAway(doc = document, detail = '', kind = 'restart') {
  const state = stateOf(doc);
  // The detail (a preparation step) can change while away; the label shows the newest.
  doc.xrbPanelAwayDetail = detail;
  doc.xrbPanelAwayKind = kind;
  if (state.away) { doc.xrbStatusBar?.syncBlocked(); return; }
  state.away = true;
  doc.xrbPanelRestarting = true;
  doc.documentElement.dataset.panelAway = '';
  doc.xrbStatusBar?.syncBlocked();
  mark(doc);
  // Rows the page draws while away are paused too, from the moment they exist.
  state.observer = new doc.defaultView.MutationObserver(() => { mark(doc); keepWaitTooltip(doc); });
  state.observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-tooltip'] });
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
  doc.xrbPanelRestarting = false; doc.xrbPanelAwayDetail = ''; delete doc.xrbPanelAwayKind;
  delete doc.documentElement.dataset.panelAway;
  unmark(doc);
  doc.xrbStatusBar?.syncBlocked();
}

