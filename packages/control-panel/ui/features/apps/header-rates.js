import { iconSvg } from '../../design-system/design-system.js';

// One header-rate widget for Apps and Hands, including markup, idle glyph and the existing shared stats-dock CSS.
export const IDLE_RATE = '--';
// Header rates read in whole fps; the Debug FPS widget keeps the decimal.
export const headerRateText = value => value == null || !Number.isFinite(Number(value)) ? IDLE_RATE : Number(value).toFixed(0);

export function mountHeaderRates(dock, { hands = true, valueIds = {}, tooltips = {} } = {}) {
  const shape = hands ? 'page,hands' : 'page';
  if (dock.dataset.rateShape !== shape) {
    const doc = dock.ownerDocument;
    dock.replaceChildren(...(hands ? [['page', 'fps', 'screen'], ['hands', 'fps', 'hand']] : [['page', 'fps', 'screen']]).map(([key, unit, icon]) => {
      const stat = doc.createElement('span'); stat.className = 'stat'; stat.dataset.stat = key;
      const mark = doc.createElement('span'); mark.className = 'stat-icon'; mark.setAttribute('aria-hidden', 'true'); mark.innerHTML = iconSvg(icon);
      const value = doc.createElement('b'); value.textContent = IDLE_RATE;
      if (valueIds[key]) value.id = valueIds[key];
      const label = doc.createElement('small'); label.textContent = unit;
      stat.append(mark, value, label);
      if (tooltips[key]) stat.dataset.tooltip = tooltips[key];
      return stat;
    }));
    dock.dataset.rateShape = shape;
  }
  return { page: dock.querySelector('[data-stat="page"]'), hands: dock.querySelector('[data-stat="hands"]') };
}

/** Existing live thresholds remain caller-owned; every idle value uses the same neutral glyph. */
export function headerRateTone(value, text, good, warn) {
  const n = Number(text), stat = value.parentElement;
  stat.classList.toggle('good', Number.isFinite(n) && n >= good);
  stat.classList.toggle('warn', Number.isFinite(n) && n < good && n >= warn);
  stat.classList.toggle('bad', Number.isFinite(n) && n < warn);
}

// Mount the lightweight Hands shell before its optional viewer/device modules finish loading.
if (globalThis.document) for (const dock of document.querySelectorAll('[data-header-rates="hands"]'))
  mountHeaderRates(dock, { valueIds: { page: 'hands-render-fps', hands: 'hands-tracking-fps' },
    tooltips: { page: 'View render rate\nNo frames yet', hands: 'Hand tracking\nNo live session' } });
