// Shared chart primitives: graph (line history), bars (per-sample bars with threshold colours) and meter (a
// value against a total). Dependency-free ES modules using only the DOM and a 2D canvas, so any panel module or
// an app page can use them; the panel serves this folder at /charts/. Colours and type come from the design
// system's custom properties when the page defines them, with built-in fallbacks otherwise. Every primitive is
// created on an element, takes data through update() and releases everything in dispose(): no timers,
// observers or listeners are ever installed.

/** Built-in colours: the design system's light palette, used where the page defines no token. */
export const FALLBACK = Object.freeze({
  accent: '#2c58cf', ok: '#23724a', warn: '#9a6200', err: '#b0261d', muted: '#5b6677', line: '#d7dce5', fg: '#1a2230',
  surface: '#ffffff', violet: '#8054b7', fontMono: 'ui-monospace, Consolas, monospace',
});
const TOKENS = { accent: '--accent', ok: '--ok', warn: '--warn', err: '--err', muted: '--muted', line: '--line', fg: '--fg', surface: '--surface', violet: '--chart-violet', fontMono: '--font-mono' };
/** Series colours after the first (accent): distinct tokens of the design system. */
const SERIES = ['accent', 'ok', 'warn', 'err', 'muted'];

/** The active theme's colours for `element`, read on every draw so a theme change shows on the next update. */
export function themeColors(element) {
  const view = element?.ownerDocument?.defaultView;
  let style = null;
  try { style = view?.getComputedStyle?.(element) ?? null; } catch { style = null; }
  const out = {};
  for (const [name, token] of Object.entries(TOKENS)) {
    const value = style?.getPropertyValue?.(token)?.trim();
    out[name] = value || FALLBACK[name];
  }
  return out;
}

/**
 * 'good', 'warn' or 'bad' for a value against thresholds; null without thresholds or value.
 * Higher is better unless good < warn (for example milliseconds).
 */
export function tone(value, good, warn) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const hasGood = typeof good === 'number' && Number.isFinite(good), hasWarn = typeof warn === 'number' && Number.isFinite(warn);
  if (!hasGood && !hasWarn) return null;
  const lower = hasGood && hasWarn && good < warn;
  if (lower) return value <= good ? 'good' : value <= warn ? 'warn' : 'bad';
  if (hasGood && value >= good) return 'good';
  if (hasWarn && value >= warn) return hasGood ? 'warn' : 'good';
  return 'bad';
}
const toneColor = (colors, t, fallback) => t === 'good' ? colors.ok : t === 'warn' ? colors.warn : t === 'bad' ? colors.err : fallback;

const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/** A fixed-capacity history of numbers (null = gap), oldest first. */
class Ring {
  constructor(capacity) { this.capacity = Math.max(2, Math.floor(capacity) || 2); this.values = []; }
  push(v) { this.values.push(finite(v) ? v : null); if (this.values.length > this.capacity) this.values.shift(); }
  clear() { this.values.length = 0; }
}

function createCanvas(element, className, height) {
  const canvas = element.ownerDocument.createElement('canvas');
  canvas.className = className;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = `${height}px`;
  element.appendChild(canvas);
  return canvas;
}
/** Sizes the backing store to the element's current width on each draw (no ResizeObserver to release). */
function prepare(canvas, height) {
  const ratio = canvas.ownerDocument?.defaultView?.devicePixelRatio || 1;
  const width = Math.max(1, Math.round((canvas.clientWidth || canvas.parentNode?.clientWidth || 240) * ratio));
  const h = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform?.(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, h);
  return { ctx, width, height: h, ratio };
}
function empty(element) { while (element.firstChild) element.removeChild(element.firstChild); }

/**
 * Line history of one or more series.
 * options: { series: [{ key, label?, color? }] (default one series 'value'), capacity = 120, height = 48,
 *            min = 0, max (fixed top; default the history's maximum), good, warn (threshold lines),
 *            centerFlat = false (center constant, unconstrained single-series sparklines),
 *            fitData = false (fit the observed range, preserving explicit bounds) }
 * update(values): a number for a single series, or { [key]: number | null }.
 */
export function graph(element, options = {}) {
  const series = (options.series?.length ? options.series : [{ key: 'value' }]).map((s, i) => ({ key: String(s.key), color: s.color ?? null, index: i }));
  const capacity = options.capacity ?? 120, height = options.height ?? 48;
  const rings = new Map(series.map(s => [s.key, new Ring(capacity)]));
  const canvas = createCanvas(element, 'app-chart app-chart-graph', height);
  let disposed = false;
  function draw() {
    const frame = prepare(canvas, height);
    if (!frame) return;
    const { ctx, width, height: h, ratio } = frame, colors = themeColors(element);
    const all = [...rings.values()].flatMap(r => r.values).filter(finite);
    const min = finite(options.min) ? options.min : Math.min(options.fitData && all.length ? Infinity : 0, ...all);
    let max = finite(options.max) ? options.max : options.fitData ? Math.max(...all) : Math.max(...all, finite(options.good) ? options.good : -Infinity, finite(options.warn) ? options.warn : -Infinity);
    if (!finite(max) || max <= min) max = min + 1;
    const centerFlat = options.centerFlat === true && series.length === 1 && all.length > 0
      && all.every(value => value === all[0]) && !['min', 'max', 'good', 'warn'].some(key => finite(options[key]));
    const y = (v) => centerFlat ? h / 2 : h - 1 - ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (h - 2);
    ctx.lineWidth = Math.max(1, ratio);
    for (const [threshold, color] of [[options.good, colors.ok], [options.warn, colors.warn]]) {
      if (!finite(threshold) || threshold < min || threshold > max) continue;
      ctx.strokeStyle = color; ctx.globalAlpha = 0.35; ctx.setLineDash?.([4 * ratio, 4 * ratio]);
      ctx.beginPath(); ctx.moveTo(0, y(threshold)); ctx.lineTo(width, y(threshold)); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.setLineDash?.([]); ctx.lineWidth = Math.max(1, 1.5 * ratio);
    const step = width / (capacity - 1);
    for (const s of series) {
      const values = rings.get(s.key).values, offset = capacity - values.length;
      ctx.strokeStyle = colors[s.color] ?? s.color ?? colors[SERIES[s.index % SERIES.length]];
      ctx.beginPath();
      let pen = false;
      values.forEach((v, i) => {
        if (!finite(v)) { pen = false; return; }
        const x = (offset + i) * step;
        if (pen) ctx.lineTo(x, y(v)); else ctx.moveTo(x, y(v));
        pen = true;
      });
      ctx.stroke();
    }
  }
  return {
    element, canvas,
    update(values) {
      if (disposed) return;
      if (series.length === 1 && (typeof values === 'number' || values === null)) rings.get(series[0].key).push(values);
      else for (const s of series) rings.get(s.key).push(values?.[s.key]);
      draw();
    },
    /** The history per series key (copies), oldest first. */
    history() { return Object.fromEntries([...rings].map(([key, ring]) => [key, [...ring.values]])); },
    clear() { for (const ring of rings.values()) ring.clear(); if (!disposed) draw(); },
    dispose() { if (disposed) return; disposed = true; rings.clear(); empty(element); },
  };
}

/**
 * Per-sample bars, each coloured by the thresholds (for example frame times).
 * options: { capacity = 120, height = 48, max (fixed top; default the history's maximum), good, warn,
 *            fitData = false (auto-scale to actual samples instead of including colour thresholds) }
 * update(value | value[]): appends one or several samples.
 */
export function bars(element, options = {}) {
  const capacity = options.capacity ?? 120, height = options.height ?? 48, ring = new Ring(capacity);
  const canvas = createCanvas(element, 'app-chart app-chart-bars', height);
  let disposed = false;
  function draw() {
    const frame = prepare(canvas, height);
    if (!frame) return;
    const { ctx, width, height: h } = frame, colors = themeColors(element);
    const values = ring.values, present = values.filter(finite);
    let max = finite(options.max) ? options.max : options.fitData ? Math.max(0, ...present) : Math.max(...present, finite(options.warn) ? options.warn : 0, finite(options.good) ? options.good : 0);
    if (!finite(max) || max <= 0) max = 1;
    const slot = width / capacity, bar = Math.max(1, slot - Math.max(1, slot * 0.2)), offset = capacity - values.length;
    values.forEach((v, i) => {
      if (!finite(v)) return;
      const top = Math.max(1, Math.min(1, v / max) * h);
      ctx.fillStyle = toneColor(colors, tone(v, options.good, options.warn), colors.accent);
      ctx.fillRect((offset + i) * slot, h - top, bar, top);
    });
  }
  return {
    element, canvas,
    update(value) {
      if (disposed) return;
      for (const v of Array.isArray(value) ? value : [value]) ring.push(v);
      draw();
    },
    history() { return [...ring.values]; },
    clear() { ring.clear(); if (!disposed) draw(); },
    dispose() { if (disposed) return; disposed = true; ring.clear(); empty(element); },
  };
}

/**
 * A value against a total: a horizontal bar with the value and total as text.
 * options: { label = '', unit = '', total, good, warn, format(value), color (literal or theme key),
 *            valueTone = false (keep warn/bad threshold colour on the value with an identity-coloured fill) }
 * update(value | { value, total }).
 */
export function meter(element, options = {}) {
  const doc = element.ownerDocument;
  const root = doc.createElement('div');
  root.className = 'app-chart app-chart-meter';
  root.style.display = 'grid';
  root.style.gap = '4px';
  const head = doc.createElement('div');
  head.style.display = 'flex'; head.style.justifyContent = 'space-between'; head.style.gap = '8px';
  const label = doc.createElement('span'), text = doc.createElement('span');
  label.textContent = options.label ?? '';
  head.append(label, text);
  const track = doc.createElement('div'), fill = doc.createElement('div');
  track.style.height = '6px'; track.style.borderRadius = '3px'; track.style.overflow = 'hidden';
  fill.style.height = '100%'; fill.style.width = '0%';
  track.appendChild(fill);
  root.append(head, track);
  element.appendChild(root);
  let disposed = false, total = options.total ?? null;
  const format = options.format ?? ((v) => `${Math.round(v * 10) / 10}${options.unit ? ` ${options.unit}` : ''}`);
  const state = { value: null, total: null, fraction: null, tone: null };
  return {
    element, root,
    update(input) {
      if (disposed) return;
      const value = typeof input === 'number' || input === null ? input : input?.value;
      if (input && typeof input === 'object' && finite(input.total)) total = input.total;
      const colors = themeColors(element);
      const fraction = finite(value) && finite(total) && total > 0 ? Math.max(0, Math.min(1, value / total)) : null;
      const t = tone(value, options.good, options.warn);
      Object.assign(state, { value: finite(value) ? value : null, total: finite(total) ? total : null, fraction, tone: t });
      text.textContent = finite(value) ? `${format(value)}${finite(total) && options.showTotal !== false ? ` / ${format(total)}` : ''}` : '--';
      text.style.fontFamily = colors.fontMono; text.style.color = options.valueTone && t && t !== 'good' ? toneColor(colors, t, colors.fg) : colors.fg; label.style.color = colors.muted;
      track.style.background = colors.line;
      fill.style.width = `${fraction === null ? 0 : fraction * 100}%`;
      fill.style.background = options.color ? colors[options.color] ?? options.color : toneColor(colors, t, colors.accent);
    },
    /** The last drawn value, total, fraction (0..1) and tone. */
    state() { return { ...state }; },
    dispose() { if (disposed) return; disposed = true; empty(element); },
  };
}
