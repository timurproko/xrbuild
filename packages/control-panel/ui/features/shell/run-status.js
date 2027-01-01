// Header-only tooltip policy.
import { runStatusTone as lifecycleTone, setRunStatus } from '../../design-system/design-system.js';

/** A headset run whose page needs a person to press Enter in the headset: a state to act on, not a live one. */
export const ENTER_IN_HEADSET = 'Enter in headset';
export const runStatusTone = label => label === 'Launching' ? 'busy' : label === ENTER_IN_HEADSET ? 'warn' : lifecycleTone(label);

/** The dot an app's run shows for a status word, the same for the Apps list and Debug Tests: running, paused, stopping or launching. */
export function runDotPhase(label) {
  const tone = runStatusTone(label);
  return tone === 'live' ? 'running' : tone === 'paused' ? 'paused' : tone === 'stopping' ? 'stopping' : 'launching';
}

/** A status that draws less than it says (a recording's bare counter) carries its words in `data-run-status-label`, shown on hover. */
export function syncRunStatusTooltip(element) {
  const label = element.dataset.runStatusLabel?.trim(), text = label || element.textContent.trim(), detail = element.dataset.runStatusDetail?.trim();
  const caption = element.querySelector('.ds-run-status-text') ?? element;
  const truncated = caption.clientWidth > 0 && caption.scrollWidth > caption.clientWidth + 1;
  const message = detail ? `${text} · ${detail}` : label || truncated ? text : '';
  // installTooltips caches native titles: clear both sources, not just the current title.
  element.removeAttribute('title'); element.removeAttribute('data-ds-tooltip-title');
  if (message) {
    if (element.getAttribute('data-tooltip') !== message) element.setAttribute('data-tooltip', message);
  } else element.removeAttribute('data-tooltip');
  element.toggleAttribute('data-no-tooltip', !message);
}

export function setHeaderRunStatus(element, label, detail = '') {
  const text = String(label ?? '').trim() || 'Ready', extra = String(detail ?? '').trim();
  if (element.dataset.runStatusDetail !== extra) element.dataset.runStatusDetail = extra;
  setRunStatus(element, text, extra);
  element.dataset.tone = runStatusTone(text);
  syncRunStatusTooltip(element);
}

// Measure again before the shared document tooltip handler, including after font/viewport changes.
// Delegation keeps no header/owner references and adds only one listener set per document module.
const win = globalThis.window;
const syncHovered = event => {
  const status = event.target?.closest?.('.ds-run-control .ds-run-status');
  if (status) syncRunStatusTooltip(status);
};
win?.addEventListener('pointerover', syncHovered, true);
win?.addEventListener('focusin', syncHovered, true);
win?.addEventListener('resize', () => {
  for (const status of win.document.querySelectorAll('.ds-run-control .ds-run-status')) syncRunStatusTooltip(status);
});
