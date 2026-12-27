// Header-only tooltip policy.
import { runStatusTone as lifecycleTone, setRunStatus } from '../../design-system/design-system.js';

export const runStatusTone = label => label === 'Launching' ? 'busy' : lifecycleTone(label);

export function syncRunStatusTooltip(element) {
  const text = element.textContent.trim(), detail = element.dataset.runStatusDetail?.trim();
  const caption = element.querySelector('.ds-run-status-text') ?? element;
  const truncated = caption.clientWidth > 0 && caption.scrollWidth > caption.clientWidth + 1;
  const message = detail ? `${text} · ${detail}` : truncated ? text : '';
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
  // Launching uses a little of the chip's existing padding, without resizing the shared header.
  const caption = element.querySelector('.ds-run-status-text');
  if (caption) caption.style.marginInline = text === 'Launching' ? 'calc(-1 * var(--ds-space-4))' : '';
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
