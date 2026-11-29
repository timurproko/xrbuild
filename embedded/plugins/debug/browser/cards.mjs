// Debug card library. Maps a topic's kind to a card (generic metrics, record and images cards) and registers
// specialised cards for known core topics (the frame card). Every card follows one read-only contract:
//   mount(element, declaration), update(values), dispose()
// Cards arrange labels and values and draw every chart through the shared chart library, which is passed in
// (createCards(charts)) so this module stays standalone and dependency-free: the Debug page, the app page card
// and the later in-app overlay all load it. Styling uses the design system's tokens with fallbacks.

import { pluginTopic, pluginReason } from './topic-sources.mjs';

/** What core publishes, known before any app runs: the library lists these and cards render empty states. */
export const CORE_TOPICS = Object.freeze({
  'core.frame': { op: 'declare', topic: 'core.frame', title: 'Frame', group: 'Performance', kind: 'metrics', fields: [
    { key: 'fps', label: 'fps', unit: 'fps', good: 57, warn: 30 },
    { key: 'frameMs', label: 'Frame time', unit: 'ms', good: 17.5, warn: 33.4 },
    { key: 'avgFps', label: 'Average', unit: 'fps', good: 57, warn: 30 },
    { key: 'low1', label: '1% low', unit: 'fps', good: 57, warn: 30 },
    { key: 'low01', label: '0.1% low', unit: 'fps', good: 57, warn: 30 },
    { key: 'renderMs', label: 'Render', unit: 'ms', good: 8, warn: 16 },
    { key: 'latencyMs', label: 'Hand latency', unit: 'ms', good: 30, warn: 60 },
  ] },
  'core.session': { op: 'declare', topic: 'core.session', title: 'Session', group: 'Performance', kind: 'record', fields: [
    { key: 'uptime', label: 'Uptime', unit: 's' }, { key: 'clients', label: 'Clients' }, { key: 'handState', label: 'Hand state' },
    { key: 'handsHz', label: 'Tracking rate', unit: 'Hz' }, { key: 'hands', label: 'Hands' }, { key: 'eyeSize', label: 'Per eye' },
    { key: 'latencyMs', label: 'Latency', unit: 'ms' },
  ] },
  'core.machine': { op: 'declare', topic: 'core.machine', title: 'Machine', group: 'Performance', kind: 'metrics', fields: [
    { key: 'cpu', label: 'CPU', unit: '%', good: 70, warn: 90, max: 100 }, { key: 'gpu', label: 'GPU', unit: '%', good: 70, warn: 90, max: 100 },
    { key: 'memoryUsed', label: 'Memory', unit: 'B' }, { key: 'memoryTotal', label: 'Memory total', unit: 'B' },
    { key: 'videoMemoryUsed', label: 'Video memory', unit: 'B' }, { key: 'videoMemoryTotal', label: 'Video memory total', unit: 'B' },
  ] },
  'core.renderer': { op: 'declare', topic: 'core.renderer', title: 'Renderer', group: 'Performance', kind: 'metrics', fields: [
    { key: 'calls', label: 'Draw calls' }, { key: 'triangles', label: 'Triangles' }, { key: 'geometries', label: 'Geometries' },
    { key: 'textures', label: 'Textures' }, { key: 'programs', label: 'Shader programs' },
    { key: 'eyeWidth', label: 'Eye width', unit: 'px' }, { key: 'eyeHeight', label: 'Eye height', unit: 'px' },
  ] },
  'core.system': { op: 'declare', topic: 'core.system', title: 'System', group: 'Performance', kind: 'record', fields: [
    { key: 'screen', label: 'Screen' }, { key: 'window', label: 'Window' }, { key: 'gpu', label: 'GPU' }, { key: 'cpu', label: 'CPU' },
    { key: 'cores', label: 'Cores' }, { key: 'memory', label: 'Memory' }, { key: 'os', label: 'System' },
    { key: 'display', label: 'Display' }, { key: 'view', label: 'View' }, { key: 'input', label: 'Input' },
  ] },
  'core.cameras': { op: 'declare', topic: 'core.cameras', title: 'Cameras', group: 'Input', kind: 'images', fields: [] },
});

const STYLE_ID = 'app-debug-cards-style';
const STYLE = `
.app-debug-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:var(--app-debug-grid-gap,16px);align-items:stretch}
.app-debug-grid>.app-debug-card{align-content:stretch;grid-template-rows:auto minmax(0,1fr)}
.app-debug-card{display:grid;gap:8px;min-width:0;padding:12px 14px;border:1px solid var(--line,#d7dce5);border-radius:8px;background:var(--surface,#fff);color:var(--fg,#1a2230);font-family:var(--font-sans,system-ui,sans-serif);font-size:.82rem}
.app-debug-card-head{display:flex;align-items:baseline;gap:8px;min-width:0}
.app-debug-card-title{font-weight:600;font-size:.78rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#5b6677)}
.app-debug-card-group{font-size:.72rem;color:var(--muted,#5b6677);opacity:.8}
.app-debug-card-tools{margin-left:auto;display:flex;gap:4px}
.app-debug-card-note{margin:0;font-size:.76rem;color:var(--muted,#5b6677)}
.app-debug-card[data-state="unavailable"] .app-debug-card-body{opacity:.45}
.app-debug-card[data-state="unavailable"] .app-debug-card-note{color:var(--warn,#9a6200)}
.app-debug-value{font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-variant-numeric:tabular-nums}
.app-debug-good{color:var(--ok,#23724a)}.app-debug-warn{color:var(--warn,#9a6200)}.app-debug-bad{color:var(--err,#b0261d)}
.app-debug-frame{display:flex;flex-direction:column;height:100%;gap:12px}
.app-debug-frame-chart,.app-debug-machine-chart{margin-top:auto;flex:none}
.app-debug-frame .app-debug-facts{flex:1;align-content:space-between}.app-debug-headline-stat{display:grid;gap:2px;min-width:0}
.app-debug-headline{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:end;gap:6px}.app-debug-headline .app-debug-value{font-size:1.6rem;font-weight:600;line-height:1}
.app-debug-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:6px 12px}
.app-debug-fact{display:grid;gap:1px}.app-debug-fact span:last-child{font-size:.7rem;color:var(--muted,#5b6677)}
.app-debug-metrics{display:grid;grid-template-columns:minmax(0,auto) minmax(64px,auto) minmax(0,1fr);align-items:center;column-gap:8px}
.app-debug-metric{display:contents}
.app-debug-metric-label{color:var(--muted,#5b6677)}
.app-debug-record{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:0}.app-debug-record dt{color:var(--muted,#5b6677)}.app-debug-record dd{margin:0;text-align:right}
.app-debug-machine{display:flex;flex-direction:column;height:100%;gap:12px}.app-debug-machine-meters{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.app-debug-machine-meter{display:grid;gap:2px}.app-debug-machine-na{font-size:.7rem;color:var(--warn,#9a6200)}
.app-debug-images{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
.app-debug-image{position:relative;display:grid;gap:2px}.app-debug-image canvas{width:100%;height:auto;border-radius:4px;background:#000}
.app-debug-image span{font-size:.7rem;color:var(--muted,#5b6677)}
`;
function installStyle(doc) {
  if (!doc?.head || doc.getElementById?.(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE;
  doc.head.appendChild(style);
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
/** A number at a precision that suits its size; strings as they are; '–' for unknown. */
export function formatValue(value, unit = '') {
  if (value === null || value === undefined || value === '' || typeof value === 'number' && !Number.isFinite(value)) return '–';
  if (typeof value !== 'number') return String(value);
  if (unit === 's') {
    const s = Math.max(0, Math.floor(value)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : m ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
  }
  const text = unit === 'fps' ? value.toFixed(1) : Math.abs(value) >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1);
  return unit ? `${text} ${unit}` : text;
}

/** Bytes as binary gigabytes (or megabytes below one), as the operating system shows memory. */
export function formatBytes(bytes) {
  if (!finite(bytes)) return '–';
  const gb = bytes / 1024 ** 3;
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;
}

function el(doc, tag, className, text) {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}
const clear = (element) => { while (element.firstChild) element.removeChild(element.firstChild); };

/** createCards(charts) -> the library bound to the shared chart primitives ({ graph, bars, meter, tone }). */
export function createCards(charts) {
  const { graph, bars, meter, tone } = charts;
  const toneClass = (field, value) => { const t = tone(value, field?.good, field?.warn); return t ? ` app-debug-${t}` : ''; };

  /** Generic metrics: each field's value with unit, coloured by thresholds, and its recent history. */
  function metricsCard() {
    let root = null, rows = [];
    return {
      mount(element, declaration) {
        const doc = element.ownerDocument;
        root = el(doc, 'div', 'app-debug-metrics');
        element.appendChild(root);
        rows = (declaration.fields ?? []).map((field) => {
          const row = el(doc, 'div', 'app-debug-metric'), value = el(doc, 'span', 'app-debug-value', '–'), chart = el(doc, 'div', 'app-debug-metric-chart');
          row.append(el(doc, 'span', 'app-debug-metric-label', field.label ?? field.key), value, chart);
          root.appendChild(row);
          return { field, value, chart: graph(chart, { height: 22, capacity: 60, centerFlat: true, good: field.good, warn: field.warn, max: field.max, series: [{ key: field.key }] }) };
        });
      },
      update(values) {
        for (const row of rows) {
          const v = values?.[row.field.key];
          row.value.textContent = formatValue(v, row.field.unit);
          row.value.className = `app-debug-value${toneClass(row.field, v)}`;
          row.chart.update({ [row.field.key]: finite(v) ? v : null });
        }
      },
      dispose() { for (const row of rows) row.chart.dispose(); rows = []; root?.remove(); root = null; },
    };
  }

  /** Generic record: label/value rows. */
  function recordCard() {
    let root = null, rows = [];
    return {
      mount(element, declaration) {
        const doc = element.ownerDocument;
        root = el(doc, 'dl', 'app-debug-record');
        element.appendChild(root);
        rows = (declaration.fields ?? []).map((field) => {
          const value = el(doc, 'dd', 'app-debug-value', '–');
          root.append(el(doc, 'dt', '', field.label ?? field.key), value);
          return { field, value };
        });
      },
      update(values) { for (const row of rows) row.value.textContent = formatValue(values?.[row.field.key], row.field.unit); },
      dispose() { rows = []; root?.remove(); root = null; },
    };
  }

  /** Images: one canvas per stream with the provider's boxes; "No stream" until a stream sends an image. */
  function imagesCard() {
    let root = null, note = null, slots = new Map();
    return {
      mount(element) {
        const doc = element.ownerDocument;
        root = el(doc, 'div', 'app-debug-images');
        note = el(doc, 'p', 'app-debug-card-note', 'No stream');
        root.appendChild(note);
        element.appendChild(root);
      },
      update(values) {
        const image = values?.image;
        if (!image || !root) return;
        const doc = root.ownerDocument;
        note?.remove(); note = null;
        let slot = slots.get(image.stream);
        if (!slot) {
          const box = el(doc, 'div', 'app-debug-image'), canvas = doc.createElement('canvas'), label = el(doc, 'span');
          box.style.order = String(image.stream);
          box.append(canvas, label);
          root.appendChild(box);
          slot = { canvas, label, data: null };
          slots.set(image.stream, slot);
        }
        const { canvas } = slot, w = image.width, h = image.height;
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; slot.data = null; }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          slot.data ??= ctx.createImageData(w, h);
          const px = slot.data.data, src = image.pixels;
          if (image.rgb) for (let i = 0, j = 0; i < w * h; i++, j += 3) { px[i * 4] = src[j]; px[i * 4 + 1] = src[j + 1]; px[i * 4 + 2] = src[j + 2]; px[i * 4 + 3] = 255; }
          else for (let i = 0; i < w * h; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = src[i]; px[i * 4 + 3] = 255; }
          ctx.putImageData(slot.data, 0, 0);
          const scale = w ? image.fullWidth / w : 1, colors = charts.themeColors(root);
          ctx.lineWidth = 2;
          for (const b of image.boxes) {
            ctx.strokeStyle = b.score >= 0.5 ? colors.ok : colors.warn;
            ctx.strokeRect(b.x / scale, b.y / scale, b.w / scale, b.h / scale);
          }
        }
        slot.label.textContent = `${image.label}${image.boxes.length ? ` · ${image.boxes.length} box${image.boxes.length === 1 ? '' : 'es'}` : ''}`;
      },
      dispose() { slots.clear(); root?.remove(); root = null; note = null; },
    };
  }

  /** The frame card: fps and frame time, average and lows coloured by thresholds, frame-time bars, render and latency. */
  function frameCard() {
    let root = null, parts = null, frames = null;
    return {
      mount(element, declaration) {
        const doc = element.ownerDocument, field = (key) => declaration.fields?.find(f => f.key === key) ?? CORE_TOPICS['core.frame'].fields.find(f => f.key === key);
        root = el(doc, 'div', 'app-debug-frame');
        const headline = el(doc, 'div', 'app-debug-headline'), fps = el(doc, 'span', 'app-debug-value', '–'), frame = el(doc, 'span', 'app-debug-value', '–');
        const rate = el(doc, 'div', 'app-debug-headline-stat'), timing = el(doc, 'div', 'app-debug-headline-stat');
        rate.append(el(doc, 'span', 'app-debug-card-group', 'fps'), fps);
        timing.append(el(doc, 'span', 'app-debug-card-group', 'ms per frame'), frame);
        headline.append(rate, timing);
        const facts = el(doc, 'div', 'app-debug-facts'), cells = {};
        for (const key of ['avgFps', 'low1', 'low01', 'renderMs', 'latencyMs']) {
          const cell = el(doc, 'div', 'app-debug-fact'), value = el(doc, 'span', 'app-debug-value', '–');
          cell.append(value, el(doc, 'span', '', field(key)?.label ?? key));
          facts.appendChild(cell);
          cells[key] = { value, field: field(key) };
        }
        const chart = el(doc, 'div', 'app-debug-frame-chart');
        root.append(headline, facts, chart);
        element.appendChild(root);
        const ms = field('frameMs');
        frames = bars(chart, { height: 36, capacity: 120, fitData: true, good: ms?.good, warn: ms?.warn });
        parts = { fps, frame, cells, fields: { fps: field('fps'), frameMs: ms } };
      },
      update(values) {
        if (!parts) return;
        const v = values ?? {};
        parts.fps.textContent = finite(v.fps) ? v.fps.toFixed(1) : '–';
        parts.fps.className = `app-debug-value${toneClass(parts.fields.fps, v.fps)}`;
        parts.frame.textContent = finite(v.frameMs) ? v.frameMs.toFixed(1) : '–';
        parts.frame.className = `app-debug-value${toneClass(parts.fields.frameMs, v.frameMs)}`;
        for (const [key, cell] of Object.entries(parts.cells)) {
          cell.value.textContent = formatValue(v[key], cell.field?.unit);
          cell.value.className = `app-debug-value${toneClass(cell.field, v[key])}`;
        }
        if (finite(v.frameMs)) frames.update(v.frameMs);
      },
      dispose() { frames?.dispose(); frames = null; parts = null; root?.remove(); root = null; },
    };
  }

  /**
   * The machine card: CPU, GPU, memory and video memory as meters with their totals, and a shared short history of
   * the four loads. A field the host could not measure shows as unavailable while the others keep updating.
   */
  function machineCard() {
    let root = null, parts = null;
    const percent = (v) => `${Math.round(v)}%`;
    const METERS = [
      { key: 'cpu', label: 'CPU', series: 'cpu', color: 'ok', format: percent, showTotal: false, total: () => 100 },
      { key: 'gpu', label: 'GPU', series: 'gpu', color: 'accent', format: percent, showTotal: false, total: () => 100 },
      { key: 'memoryUsed', label: 'RAM', series: 'memory', color: 'warn', format: formatBytes, total: (v) => v.memoryTotal },
      { key: 'videoMemoryUsed', label: 'VRAM', series: 'video', color: 'violet', format: formatBytes, total: (v) => v.videoMemoryTotal },
    ];
    return {
      mount(element, declaration) {
        const doc = element.ownerDocument, field = (key) => declaration.fields?.find(f => f.key === key) ?? CORE_TOPICS['core.machine'].fields.find(f => f.key === key);
        root = el(doc, 'div', 'app-debug-machine');
        const grid = el(doc, 'div', 'app-debug-machine-meters'), chart = el(doc, 'div', 'app-debug-machine-chart');
        root.append(grid, chart);
        element.appendChild(root);
        const meters = METERS.map((m) => {
          const cell = el(doc, 'div', 'app-debug-machine-meter'), na = el(doc, 'span', 'app-debug-machine-na', 'unavailable');
          na.hidden = true;
          grid.appendChild(cell);
          const f = field(m.key);
          const chartMeter = meter(cell, { label: m.label, good: f?.good, warn: f?.warn, color: m.color, valueTone: true, format: m.format, showTotal: m.showTotal });
          cell.appendChild(na);
          return { ...m, meter: chartMeter, na };
        });
        const history = graph(chart, { height: 36, capacity: 60, fitData: true, series: METERS.map(m => ({ key: m.series, label: m.label, color: m.color })) });
        parts = { meters, history };
      },
      update(values) {
        if (!parts) return;
        const v = values ?? {}, points = {};
        for (const m of parts.meters) {
          const value = finite(v[m.key]) ? v[m.key] : null, total = m.total(v);
          m.meter.update(finite(total) ? { value, total } : value);
          // Only a received sample without the field means unavailable; no data yet is just empty.
          m.na.hidden = !values || value !== null;
          points[m.series] = value !== null && finite(total) && total > 0 ? Math.min(100, value * 100 / total) : null;
        }
        if (values) parts.history.update(points);
      },
      dispose() { for (const m of parts?.meters ?? []) m.meter.dispose(); parts?.history.dispose(); parts = null; root?.remove(); root = null; },
    };
  }

  const KINDS = { metrics: metricsCard, record: recordCard, images: imagesCard };
  const SPECIALISED = { 'core.frame': frameCard, 'core.machine': machineCard };
  /** The card factory for a topic: a specialised card when one is registered, else the kind's generic card. */
  const cardFor = (topic, kind) => SPECIALISED[topic] ?? KINDS[kind] ?? null;

  /**
   * One topic in a card frame: title, an optional tool row (the board adds remove/drag there), the card
   * body and a note for empty or unavailable states. Subscribes to `client` and remounts when the declaration
   * changes. options: { client, running() -> boolean, unavailableReason(topic) -> string | null }
   */
  function mountTopicCard(element, topic, { client, running = () => !!client?.connected, unavailableReason = defaultReason } = {}) {
    const doc = element.ownerDocument;
    installStyle(doc);
    const root = el(doc, 'section', 'app-debug-card');
    root.dataset.topic = topic;
    const head = el(doc, 'header', 'app-debug-card-head'), title = el(doc, 'span', 'app-debug-card-title', topic), tools = el(doc, 'span', 'app-debug-card-tools');
    head.append(title, tools);
    const body = el(doc, 'div', 'app-debug-card-body'), note = el(doc, 'p', 'app-debug-card-note', '');
    root.append(head, body, note);
    element.appendChild(root);
    let card = null, mountedWith = '', seen = false, lastValues = null;
    const remount = (declaration) => {
      const key = declaration ? JSON.stringify(declaration) : '';
      if (key === mountedWith) return;
      card?.dispose(); card = null; clear(body); mountedWith = key;
      if (!declaration) return;
      title.textContent = declaration.title ?? topic;
      const factory = cardFor(topic, declaration.kind);
      if (!factory) return;
      card = factory();
      card.mount(body, declaration);
      if (lastValues) card.update(lastValues);
    };
    const render = (event) => {
      const live = event.declaration, source = pluginTopic(topic, client?.plugins), declaration = live ?? source?.declaration ?? CORE_TOPICS[topic] ?? null;
      remount(declaration);
      const reason = source ? pluginReason(topic, { plugins: client.plugins, running: running(), declared: !!live, values: event.values })
        : unavailableReason(topic, { running: running(), declared: !!live });
      root.dataset.state = reason ? 'unavailable' : 'available';
      if (event.image) { seen = true; card?.update({ image: event.image }); }
      else if (live && event.values) { seen = true; lastValues = event.values; card?.update(event.values); }
      else if (!live) { seen = false; lastValues = null; card?.update(null); }
      // Keep idle layouts dimmed, without repeating the page's run state in every widget.
      note.textContent = reason === 'No app is running.' ? '' : reason ?? (seen || declaration?.kind === 'images' ? '' : 'No data yet.');
      note.hidden = !note.textContent;
    };
    const unsubscribe = client ? client.subscribe(topic, render) : (render({ declaration: null, values: null }), () => {});
    return {
      element: root, tools, topic,
      dispose() { unsubscribe(); card?.dispose(); card = null; root.remove(); },
    };
  }

  /** The read-only cards of a preset (the app page card and, later, the overlay). */
  function mountCards(element, topics, options = {}) {
    const cards = topics.map(topic => mountTopicCard(element, topic, options));
    return { cards, dispose() { for (const card of cards) card.dispose(); } };
  }

  return { cardFor, mountTopicCard, mountCards, KINDS, SPECIALISED, CORE_TOPICS, formatValue, formatBytes };
}

/** Why a topic shows no live data. */
export function defaultReason(topic, { running, declared }) {
  if (declared) return null;
  if (!running) return 'No app is running.';
  if (topic === 'core.cameras') return 'The running app\'s inputs send no camera images.';
  if (CORE_TOPICS[topic]) return 'The running app does not publish this topic; rebuild it with the current SDK.';
  return 'Nothing in the running app publishes this topic.';
}

/** Loads the shared chart library from the panel and binds the cards to it. */
export async function loadCards(chartsUrl = '/charts/index.js') {
  return createCards(await import(chartsUrl));
}
