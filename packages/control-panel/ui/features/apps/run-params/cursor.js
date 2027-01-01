import { api } from '../api.js';
import { selected } from '../detail.js';
import { renderDetail } from '../workflow.js';
import { projectRunView } from './run-fields.js';
import { cursorPreviewImages } from '../run-params.js';

// The runtime's cursor styles with their names (GET /api/cursor-styles), read once.
export let cursorChoices = null, cursorChoicesLoad = null;

export const loadCursorChoices = () => cursorChoicesLoad ??= api('GET', '/api/cursor-styles')
  .then((choices) => { cursorChoices = choices; if (selected()) renderDetail(true); })
  .catch(() => { cursorChoicesLoad = null; });

// The runtime's own cursor drawing (the scene arrow, the ring), loaded once for the preview.
let cursorDrawing = null, cursorDrawingLoad = null;

export const loadCursorDrawing = () => cursorDrawingLoad ??= import('/sdk/interaction/core/cursor-drawing.js')
  .then((module) => { cursorDrawing = module; if (selected()) renderDetail(true); })
  .catch(() => { /* no preview; the choice still works */ });

/** Auto as the run will resolve it: the scene arrow in 3D on a panel display, the system pointer otherwise. */
export const autoCursorFor = (p) => {
  // Cursor is a backend setting: observe the host/Browser declaration, not a plugin's own parameter record.
  const run = projectRunView(p, { ...p.manifest, platform: undefined })?.snapshot.effective;
  return run && !run.flat && run.display.display !== 'desktop' ? 'arrow' : 'system';
};

/** The colour the ring is drawn in: the panel's text colour. */
export const cursorInk = () => getComputedStyle(document.documentElement).getPropertyValue('--fg').trim() || '#ffffff';

export function cursorPreviewImage(style) {
  if (!cursorDrawing) { void loadCursorDrawing(); return null; }
  const key = style === 'ring' || style === 'ring-dot' ? `${style}:${cursorInk()}` : style;
  if (cursorPreviewImages.has(key)) return cursorPreviewImages.get(key);
  const art = document.createElement('canvas'), ctx = art.getContext('2d');
  if (!ctx) return null;
  art.width = art.height = cursorDrawing.ARROW_TEXTURE_SIZE;
  let crop = [0, 0, art.width, art.height];
  if (style === 'ring' || style === 'ring-dot') {
    cursorDrawing.drawRing(ctx, art.width, style === 'ring-dot', cursorInk());
  } else {
    const arrow = style === 'arrow', points = arrow ? cursorDrawing.ARROW_POINTS : cursorDrawing.POINTER_POINTS;
    (arrow ? cursorDrawing.drawArrow : cursorDrawing.drawPointer)(ctx);
    // The drawing's own pixels with room for its outline and shadow.
    const [[minX, minY], [maxX, maxY]] = points.reduce(([lo, hi], [x, y]) => [[Math.min(lo[0], x), Math.min(lo[1], y)], [Math.max(hi[0], x), Math.max(hi[1], y)]], [[Infinity, Infinity], [-Infinity, -Infinity]]);
    const pad = arrow ? 38 : 30;
    crop = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad];
  }
  const out = document.createElement('canvas'), fit = 120 / crop[3];
  out.width = Math.round(crop[2] * fit); out.height = 120;
  out.getContext('2d')?.drawImage(art, ...crop, 0, 0, out.width, out.height);
  const image = { src: out.toDataURL('image/png'), ratio: crop[2] / crop[3] };
  cursorPreviewImages.set(key, image);
  return image;
}

/**
 * The preview's size in its slot (a square one dropdown high, at the first column's end): the default, 1, is a pointer's
 * size (60% of the slot) and the largest scale fills the slot, the steps between evenly, so the drawn size is clamped to the
 * slot. It grows and shrinks about the slot's centre; the slot and the dropdown never move or change size.
 */
export const cursorPreviewShare = (scale, range) => 0.6 + 0.4 * (Math.min(range.max, Math.max(range.min, scale)) - range.min) / (range.max - range.min);

export const cursorPreviewCss = (share, ratio) => `height: calc(var(--ds-select-h) * ${(share * Math.min(1, 1 / ratio)).toFixed(4)}); aspect-ratio: ${ratio.toFixed(4)}`;

/** Draws the preview at a scale, in place, while the slider moves. */
export function showCursorPreviewScale(scale) {
  const img = document.querySelector('.cursor-preview-mark img'), ratio = Number(img?.dataset.ratio);
  if (img && Number.isFinite(scale) && ratio > 0) img.style.cssText = cursorPreviewCss(cursorPreviewShare(scale, cursorScaleRange()), ratio);
}

export const cursorScaleRange = () => cursorChoices?.scale ?? { min: 1, max: 5, step: 0.1, default: 1 };

/**
 * Settings' MOUSE section: the app's own cursor style (the Cursor field), shown while Mouse is among the RUN section's inputs. Cursor lists
 * the runtime's styles with one Ring entry. Right after it, the cursor the run shows; for Ring that preview is the button
 * of its style menu, Ring or Ring with dot (ring / ring-dot underneath). Unset, it shows the runtime default.
 */
export const cursorDotKey = (p) => `panel.cursorDot.${p.id}`;

/** Ring's last Dot choice for this app, so Ring -> System -> Ring keeps it. */
export const rememberedCursorDot = (p) => { try { return localStorage.getItem(cursorDotKey(p)) === '1'; } catch { return false; } };

export const rememberCursorDot = (p, on) => { try { localStorage.setItem(cursorDotKey(p), on ? '1' : '0'); } catch { /* this view only */ } };
