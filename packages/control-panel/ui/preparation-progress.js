// The existing build-title formatter is shared with the dependency-free preparation page.
import { iconSvg, progressLabel, setProgressTitle } from './design-system.js';
import { followLog, installJobLogCopy } from './job-log.js';
export const PREPARING_TITLE = 'Preparing workspace';
// The quick check before the copy (a few milliseconds) is part of the first step, so the count starts where a person
// can see it; a start that reuses its snapshot names that step CHECKING_STEP, as it copies nothing.
export const PREPARATION_STEPS = Object.freeze(['Copying workspace.', 'Copying prepared runtimes.', 'Preparing application runtime.', 'Starting panel.']);
export const CHECKING_STEP = 'Checking workspace.';
export function preparationProgress(state) {
  const at = Number(state?.at);
  return { at: Number.isInteger(at) && at >= 1 && at <= PREPARATION_STEPS.length ? at : 1, total: PREPARATION_STEPS.length };
}
export function preparationMessage(state) {
  return state?.step || PREPARATION_STEPS[preparationProgress(state).at - 1];
}
export function renderPreparationTitle(title, state) {
  const progress = preparationProgress(state);
  setProgressTitle(title, PREPARING_TITLE, progress);
  return `${PREPARING_TITLE} ${progressLabel(progress)}`;
}

const FAILURE_HINT = 'Fix it and run the command again.';
/**
 * Workspace preparation as the standard loading progress: the centred loading card names the step, and a failure
 * replaces it with the shared progress dialog template in its failed state (the one Rebuild and other jobs use):
 * error icon, title, the reason, and the output with Copy log, which copies the reason and that output together.
 * The development command's preparing page uses it, and the Design gallery shows the loading card.
 */
export function preparationCard(doc = globalThis.document) {
  const card = doc.createElement('div');
  card.id = 'preparing'; card.className = 'xrb-loading-card';
  card.setAttribute('role', 'status'); card.setAttribute('aria-live', 'polite'); card.setAttribute('aria-labelledby', 'preparing-title');
  card.innerHTML = '<div class="xrb-progress-status"><span class="xrb-progress-spinner" id="preparing-spinner" aria-hidden="true"></span>'
    + `<div><h3 id="preparing-title">${PREPARING_TITLE} <span class="xrb-title-progress">(1/${PREPARATION_STEPS.length})</span></h3>`
    + `<p class="muted" id="preparing-step">${CHECKING_STEP}</p></div></div>`;
  const title = card.querySelector('#preparing-title'), step = card.querySelector('#preparing-step');
  let failure = null;
  /** Shows the state and returns the document title for it. */
  const render = state => {
    if (state?.failed) {
      failure ??= preparationFailure(doc);
      card.hidden = true;
      failure.show(String(state.failed).trim(), String(state.log ?? '').trimEnd());
      return 'Preparation failed';
    }
    step.textContent = preparationMessage(state);
    return renderPreparationTitle(title, state);
  };
  return { element: card, render };
}

/** The failed preparation in the shared progress dialog template; there is nothing to retry from the page. */
function preparationFailure(doc) {
  const dialog = doc.createElement('dialog');
  dialog.id = 'preparing-failed';
  dialog.className = 'xrb-dialog xrb-progress-dialog xrb-rebuild-dialog';
  dialog.setAttribute('aria-labelledby', 'preparing-failed-title'); dialog.setAttribute('aria-describedby', 'preparing-failed-message');
  dialog.innerHTML = '<div class="xrb-progress-status"><span class="xrb-progress-status-icon" data-state="failed" aria-hidden="true">'
    + `<span class="xrb-progress-error">${iconSvg('error-circle')}</span></span>`
    + '<div><h3 id="preparing-failed-title">Preparation failed</h3><p id="preparing-failed-message" class="muted" role="alert"></p></div></div>'
    + `<div class="xrb-copy-block" id="preparing-output"><button type="button" class="xrb-icon-button xrb-copy-action" id="preparing-copy" aria-label="Copy log">${iconSvg('copy')}</button>`
    + '<pre class="log" id="preparing-log" tabindex="0" aria-label="Preparation output"></pre></div>';
  const message = dialog.querySelector('#preparing-failed-message'), output = dialog.querySelector('#preparing-output');
  const log = dialog.querySelector('#preparing-log');
  let copied = '';
  installJobLogCopy(dialog.querySelector('#preparing-copy'), () => copied);
  // The command has exited: the failure stays until the page is closed or the command runs again.
  dialog.addEventListener('cancel', event => event.preventDefault());
  doc.body.append(dialog);
  return {
    show(reason, text) {
      message.textContent = `${reason}${/[.!?]$/.test(reason) ? '' : '.'} ${FAILURE_HINT}`;
      copied = text ? `${reason}\n\n${text}` : reason;
      output.hidden = !text;
      if (!dialog.open) dialog.showModal();
      followLog(log).show(text);
      followLog(log).toEnd();
    },
  };
}
