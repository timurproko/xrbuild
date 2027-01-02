// Debug card library. Maps a topic's kind to a card (generic metrics, record and images cards) and registers
// specialised cards for known core topics (the frame card). Every card follows one read-only contract:
//   mount(element, declaration), update(values), dispose()
// Cards arrange labels and values and draw every chart through the shared chart library, which is passed in
// (createCards(charts)) so this module stays standalone and dependency-free: the Debug page, the app page card
// and the later in-app overlay all load it. Styling uses the design system's tokens with fallbacks.

import { pluginTopic, pluginReason } from './topic-sources.mjs';

/** What core publishes, known before any app runs: the library lists these and cards render empty states. */
export const CORE_TOPICS = Object.freeze({
  'core.frame': { op: 'declare', topic: 'core.frame', title: 'FPS', group: 'Performance', kind: 'metrics', fields: [
    { key: 'fps', label: 'Render, fps', unit: 'fps', good: 57, warn: 30 },
    { key: 'frameMs', label: 'Frame time', unit: 'ms', good: 17.5, warn: 33.4 },
    { key: 'avgFps', label: 'Average', unit: 'fps', good: 57, warn: 30 },
    { key: 'low1', label: '1% low', unit: 'fps', good: 57, warn: 30 },
    { key: 'low01', label: '0.1% low', unit: 'fps', good: 57, warn: 30 },
    { key: 'renderMs', label: 'Render time', unit: 'ms', good: 8, warn: 16 },
    { key: 'latencyMs', label: 'Hand latency', unit: 'ms', good: 30, warn: 60 },
    { key: 'displayMs', label: 'Hand to display', unit: 'ms', good: 60, warn: 100 },
    { key: 'handDrops', label: 'Hand drops' },
  ] },
  'core.session': { op: 'declare', topic: 'core.session', title: 'Session', group: 'Performance', kind: 'record', fields: [
    { key: 'uptime', label: 'Uptime', unit: 's' }, { key: 'appVersion', label: 'Build version' },
    { key: 'clients', label: 'Clients' }, { key: 'handState', label: 'Hand state' },
    { key: 'handsHz', label: 'Tracking, fps' }, { key: 'hands', label: 'Hands' }, { key: 'eyeSize', label: 'Per eye' },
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
  'core.cameras': { op: 'declare', topic: 'core.cameras', title: 'Camera', group: 'Input', kind: 'images', fields: [] },
});

/** The FPS card's reading rows: key, label and the unit it shows. */
const FRAME_FACTS = [['avgFps', 'Average', 'fps'], ['low1', '1% low', 'fps'], ['frameMs', 'Frame time', 'ms'], ['renderMs', 'Render time', 'ms'], ['latencyMs', 'Hand latency', 'ms'], ['displayMs', 'Hand to display', 'ms'], ['handDrops', 'Hand drops', undefined]];
const item = (key, label) => ({ key, label });
const FRAME_ITEMS = Object.freeze([item('fps', 'Render, fps'), item('tracking', 'Tracking, fps'), ...FRAME_FACTS.map(([key, label]) => item(key, label)), item('pageCap', 'Page rate limit'), item('chart', 'Frame-time bars')]);
const MACHINE_ITEMS = Object.freeze([item('cpu', 'CPU'), item('gpu', 'GPU'), item('memoryUsed', 'RAM'), item('videoMemoryUsed', 'VRAM'), item('drives', 'Drives'), item('history', 'History graph')]);
/** The host's per-input use lines on core.session (inUse1, inUse2, ...); one Session item, In use, covers them all. */
const IN_USE_FIELD = /^inUse\d+$/;
/** An item key a preset can store (presets.mjs checks the same pattern). */
const ITEM_KEY = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
/**
 * The items a topic's card can leave out, in the order the card shows them: [{ key, label }]. `declaration` is the best
 * known one for the topic (the running app's, a plugin's or core's); generic cards list its fields. The camera card has
 * none.
 */
export function widgetItems(topic, declaration = CORE_TOPICS[topic] ?? null) {
  if (topic === 'core.frame') return [...FRAME_ITEMS];
  if (topic === 'core.machine') return [...MACHINE_ITEMS];
  if (topic === 'core.cameras' || declaration?.kind === 'images') return [];
  const fields = (declaration?.fields ?? []).filter(field => typeof field?.key === 'string' && ITEM_KEY.test(field.key));
  if (topic !== 'core.session') return fields.map(field => item(field.key, field.label ?? field.key));
  const rows = fields.filter(field => !IN_USE_FIELD.test(field.key)).map(field => item(field.key, field.label ?? field.key));
  if (!rows.some(row => row.key === 'frameGovernor')) rows.push(item('frameGovernor', 'Frame governor'));
  return [...rows, item('inUse', 'In use')];
}

const STYLE_ID = 'app-debug-cards-style';
const STYLE = `
.app-debug-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:var(--app-debug-grid-gap,16px);align-items:stretch}
.app-debug-grid>.app-debug-card{align-content:stretch;grid-template-rows:auto minmax(0,1fr)}
.app-debug-card[data-width=fill]{grid-column:span 2}
.app-debug-card{display:grid;gap:8px;min-width:0;padding:12px 14px;border:1px solid var(--line,#d7dce5);border-radius:8px;background:var(--surface,#fff);color:var(--fg,#1a2230);font-family:var(--font-sans,system-ui,sans-serif);font-size:.82rem}
.app-debug-card-head{display:flex;align-items:baseline;gap:8px;min-width:0}
.app-debug-card-title{font-weight:600;font-size:.78rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted,#5b6677)}
.app-debug-card-group{color:var(--muted,#5b6677)}
.app-debug-card-tools{margin-left:auto;display:flex;gap:4px}
.app-debug-card-note{margin:0;font-size:.76rem;color:var(--muted,#5b6677)}
.app-debug-card[data-state="unavailable"] .app-debug-card-body{opacity:var(--app-debug-dim,.45)}
.app-debug-card[data-state="unavailable"] .app-debug-card-note{color:var(--warn,#9a6200)}
.app-debug-value{font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-variant-numeric:tabular-nums}
.app-debug-good{color:var(--ok,#23724a)}.app-debug-warn{color:var(--warn,#9a6200)}.app-debug-bad{color:var(--err,#b0261d)}
.app-debug-frame{display:flex;flex-direction:column;height:100%;gap:12px}
.app-debug-frame-chart,.app-debug-machine-chart{margin-top:auto;flex:none}
.app-debug-frame .app-debug-facts{flex:1;align-content:start}.app-debug-headline-stat{display:grid;gap:2px;min-width:0}
.app-debug-headline{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:end;gap:6px}.app-debug-headline .app-debug-value{font-size:1.6rem;font-weight:600;line-height:1}
.app-debug-metrics{display:grid;grid-template-columns:minmax(0,auto) minmax(64px,auto) minmax(0,1fr);align-items:center;column-gap:8px}
.app-debug-metric{display:contents}
.app-debug-metric-label{color:var(--muted,#5b6677)}
.app-debug-record{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;margin:0}.app-debug-record dt{color:var(--muted,#5b6677)}.app-debug-record dd{margin:0;text-align:right}
.app-debug-card[data-topic="core.system"] .app-debug-record{gap:0;margin:0 -4px}
.app-debug-card[data-topic="core.system"] .app-debug-record :is(dt,dd){padding:2px 4px}
.app-debug-card[data-topic="core.system"] .app-debug-record :is(dt:nth-of-type(odd),dd:nth-of-type(odd)){background:color-mix(in srgb,var(--fg,#8793a6) 4%,transparent)}
.app-debug-machine{display:flex;flex-direction:column;height:100%;gap:12px}.app-debug-machine-meters{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
.app-debug-machine-meter{display:grid;gap:2px}.app-debug-card[data-state=available] .app-debug-machine-meter[data-state=unavailable]{opacity:var(--app-debug-dim,.45)}
.app-debug-images{display:flex;flex-direction:column;gap:8px;min-width:0}
.app-debug-card[data-kind=images] .app-debug-card-body{opacity:1}
.app-debug-camera-controls{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0}
.app-debug-camera-controls label{display:grid;gap:6px;font-size:.8rem}
.app-debug-widget-settings-button{display:grid;place-items:center;width:28px;height:28px;min-width:28px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--muted,#5b6677);cursor:pointer}
.app-debug-widget-settings{position:fixed;inset:auto;margin:0;width:min(260px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:auto;padding:12px;box-sizing:border-box;border:1px solid var(--line,#d7dce5);border-radius:8px;background:var(--surface,#fff);color:var(--fg,#1a2230);z-index:1000}
.app-debug-widget-settings[hidden]{display:none}
.app-debug-camera-controls select{width:100%;min-width:0}
.app-debug-image{position:relative;aspect-ratio:3/2;overflow:hidden;border-radius:6px;background:#0a0a0a;color:#d0d0d0}
.app-debug-image canvas{display:block;width:100%;height:100%;object-fit:contain}
.app-debug-image-label{position:absolute;top:8px;left:8px;font-size:.7rem;color:#d0d0d0;background:#0a0a0abf;border-radius:3px;padding:2px 4px}
.app-debug-image-empty{position:absolute;inset:0;display:grid;place-items:center;font-size:.78rem;color:#999}
.app-debug-image-empty[hidden]{display:none}
.app-debug-image-caption{position:absolute;left:8px;right:8px;bottom:8px;height:1.4em;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.7rem;color:#d0d0d0;background:#0a0a0abf;border-radius:3px;padding:2px 4px}
.app-debug-image-caption[hidden]{display:none}
`;
function installStyle(doc, tree) {
  const target = tree?.host ? tree : doc?.head;
  if (!target || (tree?.host ? tree.getElementById?.(STYLE_ID) : doc.getElementById?.(STYLE_ID))) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = STYLE;
  target.appendChild(style);
}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
/** What a widget shows for a reading it does not have, such as every number while no app runs. */
const NO_VALUE = '--';
/** Fields whose value is a state id the host sends (needs-setup, off): shown as its word, Needs setup, Off. */
const STATE_FIELDS = new Set(['handState', 'frameGovernor']);
const stateWord = (value) => { const text = String(value); return /^[a-z]+(-[a-z]+)*$/.test(text) ? `${text[0].toUpperCase()}${text.slice(1).replace(/-/g, ' ')}` : text; };
/** A number at a precision that suits its size; strings as they are; NO_VALUE for unknown. */
export function formatValue(value, unit = '', key = '') {
  if (value === null || value === undefined || value === '' || typeof value === 'number' && !Number.isFinite(value)) return NO_VALUE;
  if (typeof value !== 'number') return STATE_FIELDS.has(key) ? stateWord(value) : String(value);
  if (unit === 's') {
    const s = Math.max(0, Math.floor(value)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
    return h ? `${h}h ${String(m).padStart(2, '0')}m` : m ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
  }
  const text = unit === 'fps' ? value.toFixed(1) : Math.abs(value) >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1);
  return unit ? `${text} ${unit}` : text;
}

/** Bytes as binary gigabytes (or megabytes below one), as the operating system shows memory. */
export function formatBytes(bytes) {
  if (!finite(bytes)) return NO_VALUE;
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
  // The same 45 fps line the panel's header badge uses; below it is amber, never red.
  const TRACKING_FIELD = { good: 45, warn: 0 };
  const toneClass = (field, value) => { const t = tone(value, field?.good, field?.warn); return t ? ` app-debug-${t}` : ''; };

  /** Generic metrics: each field's value with unit, coloured by thresholds, and its recent history. */
  function metricsCard() {
    let root = null, rows = [];
    return {
      mount(element, declaration, { hide = new Set() } = {}) {
        const doc = element.ownerDocument;
        root = el(doc, 'div', 'app-debug-metrics');
        element.appendChild(root);
        rows = (declaration.fields ?? []).filter(field => !hide.has(field.key)).map((field) => {
          const row = el(doc, 'div', 'app-debug-metric'), value = el(doc, 'span', 'app-debug-value', NO_VALUE), chart = el(doc, 'div', 'app-debug-metric-chart');
          row.append(el(doc, 'span', 'app-debug-metric-label', field.label ?? field.key), value, chart);
          root.appendChild(row);
          return { field, value, chart: graph(chart, { height: 22, capacity: 60, centerFlat: true, good: field.good, warn: field.warn, max: field.max, series: [{ key: field.key }] }) };
        });
      },
      update(values) {
        for (const row of rows) {
          const v = values?.[row.field.key];
          row.value.textContent = formatValue(v, row.field.unit, row.field.key);
          row.value.className = `app-debug-value${toneClass(row.field, v)}`;
          if (values) row.chart.update({ [row.field.key]: finite(v) ? v : null }); else row.chart.clear();
        }
      },
      dispose() { for (const row of rows) row.chart.dispose(); rows = []; root?.remove(); root = null; },
    };
  }

  /** Generic record: label/value rows. */
  function recordCard() {
    let root = null, rows = [];
    return {
      mount(element, declaration, { hide = new Set() } = {}) {
        const doc = element.ownerDocument;
        root = el(doc, 'dl', 'app-debug-record');
        element.appendChild(root);
        rows = (declaration.fields ?? []).filter(field => !hide.has(field.key)).map((field) => {
          const value = el(doc, 'dd', 'app-debug-value', NO_VALUE);
          root.append(el(doc, 'dt', '', field.label ?? field.key), value);
          return { field, value };
        });
      },
      update(values) { for (const row of rows) row.value.textContent = formatValue(values?.[row.field.key], row.field.unit, row.field.key); },
      dispose() { rows = []; root?.remove(); root = null; },
    };
  }

  /** Read-only camera selection. Labels identify devices; stream numbers alone never imply a device pair. */
  function imagesCard() {
    let root = null, camera = null, mode = null, canvas = null, label = null, empty = null, caption = null;
    let selected = null, pixels = null, drawn = null, timer = null, gear = null, popup = null, cleanupSettings = () => {};
    let choice = { device: null, mode: 'rgb' }, configure = null;
    const streams = new Map(), cameras = new Map();
    const source = image => {
      const name = image.label.replace(/\b(?:infrared|ir|rgb|colou?r)\b/gi, '').replace(/^[\s:·_-]+|[\s:·_-]+$/g, '').trim();
      return name || `Stream ${image.stream + 1}`;
    };
    const render = () => {
      if (!root) return;
      const stream = [...streams.values()].find(s => s.camera === selected && s.mode === choice.mode && s.image);
      const image = stream?.image ?? null;
      label.textContent = choice.mode.toUpperCase();
      empty.hidden = !!image;
      if (drawn === image) return;
      drawn = image;
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      caption.textContent = ''; caption.hidden = true;
      if (!image) { pixels = null; return; }
      const w = image.width, h = image.height;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; pixels = null; }
      if (ctx) {
        pixels ??= ctx.createImageData(w, h);
        const px = pixels.data, src = image.pixels;
        if (image.rgb) for (let i = 0, j = 0; i < w * h; i++, j += 3) { px[i * 4] = src[j]; px[i * 4 + 1] = src[j + 1]; px[i * 4 + 2] = src[j + 2]; px[i * 4 + 3] = 255; }
        else for (let i = 0; i < w * h; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = src[i]; px[i * 4 + 3] = 255; }
        ctx.putImageData(pixels, 0, 0);
        const scaleX = image.fullWidth / w || 1, scaleY = image.fullHeight / h || 1, colors = charts.themeColors(root);
        ctx.lineWidth = 2;
        for (const box of image.boxes) {
          ctx.strokeStyle = box.score >= 0.5 ? colors.ok : colors.warn;
          ctx.strokeRect(box.x / scaleX, box.y / scaleY, box.w / scaleX, box.h / scaleY);
        }
      }
      caption.hidden = false;
      caption.textContent = `${image.label}${image.boxes.length ? ` · ${image.boxes.length} box${image.boxes.length === 1 ? '' : 'es'}` : ''}`;
    };
    const chooseCamera = () => { choice.device = camera.value || null; selected = choice.device ?? cameras.keys().next().value ?? null; render(); configure?.({ ...choice }); };
    const chooseMode = () => { choice.mode = mode.value; render(); configure?.({ ...choice }); };
    const options = () => {
      if (!camera) return;
      clear(camera);
      const auto = el(root.ownerDocument, 'option', '', cameras.size ? 'Automatic' : 'No cameras'); auto.value = ''; camera.appendChild(auto);
      if (choice.device && !cameras.has(choice.device)) { const missing = el(root.ownerDocument, 'option', '', `${choice.device} (unavailable)`); missing.value = choice.device; camera.appendChild(missing); }
      for (const name of cameras.keys()) { const option = el(root.ownerDocument, 'option', '', name); option.value = name; camera.appendChild(option); }
      camera.value = choice.device ?? ''; camera.disabled = !cameras.size && !choice.device;
    };
    return {
      mount(element, declaration, { tools, cameraSettings, configureCamera } = {}) {
        const doc = element.ownerDocument;
        choice = { device: cameraSettings?.device ?? null, mode: cameraSettings?.mode ?? 'rgb' }; selected = choice.device; configure = configureCamera;
        root = el(doc, 'div', 'app-debug-images');
        const controls = el(doc, 'div', 'app-debug-camera-controls'), preview = el(doc, 'div', 'app-debug-image');
        controls.dataset.noTooltip = '';
        camera = el(doc, 'select', 'app-debug-camera-select'); camera.setAttribute('aria-label', 'Camera');
        mode = el(doc, 'select', 'app-debug-camera-mode'); mode.setAttribute('aria-label', 'Camera mode');
        for (const name of ['RGB', 'IR']) { const option = el(doc, 'option', '', name); option.value = name.toLowerCase(); mode.appendChild(option); }
        mode.value = choice.mode;
        canvas = doc.createElement('canvas'); label = el(doc, 'span', 'app-debug-image-label');
        empty = el(doc, 'span', 'app-debug-image-empty', 'No stream'); caption = el(doc, 'span', 'app-debug-image-caption'); caption.hidden = true;
        controls.append(camera, mode); preview.append(canvas, label, empty, caption); root.append(preview); element.appendChild(root);
        camera.addEventListener('change', chooseCamera); mode.addEventListener('change', chooseMode);
        if (configure && tools) {
          gear = el(doc, 'button', 'app-debug-widget-settings-button'); gear.type = 'button'; gear.textContent = '⚙';
          gear.dataset.appIcon = 'settings'; gear.dataset.noTooltip = ''; gear.setAttribute('aria-label', 'Camera settings'); gear.setAttribute('aria-haspopup', 'dialog'); gear.setAttribute('aria-expanded', 'false');
          popup = el(doc, 'div', 'app-debug-widget-settings'); popup.hidden = true; popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', 'Camera settings'); popup.setAttribute('popover', 'manual');
          const cameraField = el(doc, 'label', ''), modeField = el(doc, 'label', '');
          cameraField.append(el(doc, 'span', '', 'Camera'), camera); modeField.append(el(doc, 'span', '', 'Mode'), mode); controls.replaceChildren(cameraField, modeField);
          popup.appendChild(controls); doc.body.appendChild(popup); tools.insertBefore(gear, tools.firstChild);
          const close = () => { if (popup?.matches?.(':popover-open')) popup.hidePopover(); if (popup) popup.hidden = true; gear?.setAttribute('aria-expanded', 'false'); };
          const toggle = () => { if (!popup.hidden) { close(); return; } popup.hidden = false; popup.showPopover?.(); const r = gear.getBoundingClientRect(), box = popup.getBoundingClientRect(), win = doc.defaultView;
            popup.style.left = `${Math.max(8, Math.min(r.right - box.width, (win?.innerWidth ?? 1024) - box.width - 8))}px`; popup.style.top = `${Math.max(8, Math.min(r.bottom + 6, (win?.innerHeight ?? 768) - box.height - 8))}px`; gear.setAttribute('aria-expanded', 'true'); };
          const outside = event => { if (!popup?.contains?.(event.target) && !gear?.contains?.(event.target) && !event.target.closest?.('.dropdown-list')) close(); };
          const key = event => { if (event.key === 'Escape' && !popup.hidden) { close(); gear.focus?.(); } };
          gear.addEventListener('click', toggle); doc.addEventListener?.('pointerdown', outside); doc.addEventListener?.('focusin', outside); doc.addEventListener?.('keydown', key); doc.addEventListener?.('scroll', close, true);
          cleanupSettings = () => { gear.removeEventListener('click', toggle); doc.removeEventListener?.('pointerdown', outside); doc.removeEventListener?.('focusin', outside); doc.removeEventListener?.('keydown', key); doc.removeEventListener?.('scroll', close, true); close(); popup.remove(); gear.remove(); };
        }
        options(); render();
        // Expire stopped individual streams as well as clearing everything on channel disconnect.
        timer = doc.defaultView?.setInterval?.(() => {
          for (const entry of streams.values()) if (entry.image && Date.now() - entry.at > 2000) entry.image = null;
          render();
        }, 500);
      },
      update(values) {
        if (!root) return;
        if (!values) { streams.clear(); cameras.clear(); selected = choice.device; options(); render(); return; }
        const image = values.image;
        if (!image || !Number.isInteger(image.stream) || image.stream < 0 || image.stream >= 8) return;
        const name = source(image);
        const previous = streams.get(image.stream);
        streams.set(image.stream, { camera: name, mode: image.rgb ? 'rgb' : 'ir', image, at: Date.now() });
        if (!cameras.has(name) || previous?.camera !== name) {
          cameras.clear(); for (const entry of streams.values()) cameras.set(entry.camera, true);
          if (!choice.device && !cameras.has(selected)) selected = name;
          options();
        }
        render();
      },
      dispose() {
        if (timer !== null) root?.ownerDocument.defaultView?.clearInterval?.(timer);
        camera?.removeEventListener('change', chooseCamera); mode?.removeEventListener('change', chooseMode); cleanupSettings();
        streams.clear(); cameras.clear(); root?.remove(); root = null; pixels = null; drawn = null;
      },
    };
  }

  /**
   * The Session card: the record's fields, then the rows of what the app reports it uses (`app.in-use`, such as Scene
   * detail: High, Medium or Low). Rows exist only while an app publishes that topic; the card shows -- until it reports.
   */
  function sessionCard() {
    const base = recordCard();
    let root = null, appUse = null, appUseFields = [], inUse = [], showsInUse = true;
    const showInUse = () => { for (const row of inUse) row.value.textContent = formatValue(appUse?.[row.key]); };
    // Rebuilt only from an app.in-use declaration: when the app stops the rows keep their labels and show --.
    const buildInUse = () => {
      if (!root) return;
      for (const row of inUse) { row.label.remove(); row.value.remove(); }
      const doc = root.ownerDocument;
      inUse = (showsInUse ? appUseFields : []).map(({ key, label: text }) => {
        const label = el(doc, 'dt', '', text ?? key), value = el(doc, 'dd', 'app-debug-value', NO_VALUE);
        root.append(label, value);
        return { key, label, value };
      });
      showInUse();
    };
    return {
      mount(element, declaration, { hide = new Set() } = {}) {
        // In use stands for every use row: the host's per-input lines and what the app reports on app.in-use.
        showsInUse = !hide.has('inUse');
        const fields = (declaration.fields ?? []).filter(field => showsInUse || !IN_USE_FIELD.test(field.key));
        base.mount(element, { ...declaration, fields }, { hide });
        root = element.children[element.children.length - 1];
        buildInUse();
      },
      update(values) { base.update(values); showInUse(); },
      companion(topic, values, declaration) {
        if (topic !== APP_USE_TOPIC) return;
        appUse = values;
        const fields = declaration ? (declaration.fields ?? []) : appUseFields;
        if (JSON.stringify(fields) !== JSON.stringify(appUseFields)) { appUseFields = fields; buildInUse(); }
        showInUse();
      },
      dispose() { base.dispose(); root = null; appUse = null; appUseFields = []; inUse = []; },
    };
  }

  /**
   * The FPS card: Render, fps (the page's fps) and Tracking, fps (core.session handsHz, handed in through `companion`),
   * then average, 1% low, frame time, render time, hand latency, hand to display, hand drops and the host's page rate
   * limit (core.session pageFpsCap), then frame-time bars. What the app reports on app.in-use shows on the Session card,
   * not here. Its labels are its own so an app built with an older runtime, which declares "Frame" and "Render", still
   * shows the current words.
   */
  function frameCard() {
    let root = null, parts = null, frames = null, tracking = null;
    const showTracking = () => {
      if (!parts?.tracking) return;
      // Coloured by the one-decimal value shown, so 44.96 reads 45.0 in green rather than amber.
      const hz = tracking && tracking.handState === 'running' && finite(tracking.handsHz) ? Math.round(tracking.handsHz * 10) / 10 : null;
      parts.tracking.textContent = hz === null ? NO_VALUE : hz.toFixed(1);
      parts.tracking.className = `app-debug-value${toneClass(TRACKING_FIELD, hz)}`;
    };
    // The host's frame-rate limit is a session value, shown here with the page's own readings.
    const showPageCap = () => { if (parts?.pageCap) parts.pageCap.textContent = formatValue(tracking?.pageFpsCap, 'fps'); };
    return {
      mount(element, declaration, { hide = new Set() } = {}) {
        const doc = element.ownerDocument, field = (key) => declaration.fields?.find(f => f.key === key) ?? CORE_TOPICS['core.frame'].fields.find(f => f.key === key);
        const shown = key => !hide.has(key);
        root = el(doc, 'div', 'app-debug-frame');
        const stat = (label) => {
          const value = el(doc, 'span', 'app-debug-value', NO_VALUE), cell = el(doc, 'div', 'app-debug-headline-stat');
          cell.append(el(doc, 'span', 'app-debug-card-group', label), value);
          return { cell, value };
        };
        const fps = shown('fps') ? stat('Render, fps') : null, hands = shown('tracking') ? stat('Tracking, fps') : null;
        if (fps || hands) { const headline = el(doc, 'div', 'app-debug-headline'); headline.append(...[fps, hands].filter(Boolean).map(s => s.cell)); root.append(headline); }
        // The readings are rows like the Session card's: label left, value right, at the card's text size.
        const facts = el(doc, 'dl', 'app-debug-record app-debug-facts'), cells = {};
        for (const [key, label, unit] of FRAME_FACTS.filter(([key]) => shown(key))) {
          const value = el(doc, 'dd', 'app-debug-value', NO_VALUE);
          facts.append(el(doc, 'dt', '', label), value);
          cells[key] = { value, field: { ...field(key), unit } };
        }
        const pageCap = shown('pageCap') ? el(doc, 'dd', 'app-debug-value', NO_VALUE) : null;
        if (pageCap) facts.append(el(doc, 'dt', '', 'Page rate limit'), pageCap);
        if (facts.firstChild) root.append(facts);
        if (shown('chart')) {
          const chart = el(doc, 'div', 'app-debug-frame-chart'), ms = field('frameMs');
          root.append(chart);
          frames = bars(chart, { height: 36, capacity: 120, fitData: true, good: ms?.good, warn: ms?.warn });
        }
        element.appendChild(root);
        parts = { fps: fps?.value ?? null, tracking: hands?.value ?? null, pageCap, cells, fields: { fps: field('fps') } };
        showTracking(); showPageCap();
      },
      update(values) {
        if (!parts) return;
        const v = values ?? {};
        if (parts.fps) {
          parts.fps.textContent = finite(v.fps) ? v.fps.toFixed(1) : NO_VALUE;
          parts.fps.className = `app-debug-value${toneClass(parts.fields.fps, v.fps)}`;
        }
        for (const [key, cell] of Object.entries(parts.cells)) {
          cell.value.textContent = formatValue(v[key], cell.field?.unit);
          cell.value.className = `app-debug-value${toneClass(cell.field, v[key])}`;
        }
        if (!values) frames?.clear(); else if (finite(v.frameMs)) frames?.update(v.frameMs);
      },
      companion(topic, values) {
        if (topic !== 'core.session') return;
        tracking = values; showTracking(); showPageCap();
      },
      dispose() { frames?.dispose(); frames = null; parts = null; tracking = null; root?.remove(); root = null; },
    };
  }

  // The drive letters the host last sent on this page. A Machine card is remounted when its app stops or starts, and
  // the new card starts with these rows, so stopping keeps them in place with -- rather than collapsing the card.
  let lastDrives = [];
  const DRIVE_KEY = /^drive([A-Z])Used$/;
  /** The drives a core.machine sample carries (driveCUsed and driveCTotal, ...), in letter order. */
  const sampleDrives = (v) => Object.keys(v).map(key => DRIVE_KEY.exec(key)?.[1])
    .filter(letter => letter && finite(v[`drive${letter}Used`]) && finite(v[`drive${letter}Total`])).sort();

  /**
   * The machine card: CPU, GPU, memory and video memory as meters with their totals, then one meter per local drive
   * (C:, D:, ...) with its used and total space, and a shared short history of the four loads; drives change too
   * slowly to have a trace. A field the host could not measure shows as unavailable while the others keep updating.
   */
  function machineCard() {
    let root = null, parts = null;
    const percent = (v) => `${Math.round(v)}%`;
    const showDrives = (letters) => {
      for (const d of parts.drives) { d.meter.dispose(); d.element.remove(); }
      const doc = parts.grid.ownerDocument;
      parts.drives = letters.map((letter) => {
        const cell = el(doc, 'div', 'app-debug-machine-meter');
        cell.dataset.drive = letter; cell.dataset.state = 'unavailable';
        parts.grid.appendChild(cell);
        return { letter, element: cell, meter: meter(cell, { label: `${letter}:`, color: 'muted', format: formatBytes }) };
      });
      lastDrives = letters;
    };
    const METERS = [
      { key: 'cpu', label: 'CPU', series: 'cpu', color: 'ok', format: percent, showTotal: false, total: () => 100 },
      { key: 'gpu', label: 'GPU', series: 'gpu', color: 'accent', format: percent, showTotal: false, total: () => 100 },
      { key: 'memoryUsed', label: 'RAM', series: 'memory', color: 'warn', format: formatBytes, total: (v) => v.memoryTotal },
      { key: 'videoMemoryUsed', label: 'VRAM', series: 'video', color: 'violet', format: formatBytes, total: (v) => v.videoMemoryTotal },
    ];
    return {
      mount(element, declaration, { hide = new Set() } = {}) {
        const doc = element.ownerDocument, field = (key) => declaration.fields?.find(f => f.key === key) ?? CORE_TOPICS['core.machine'].fields.find(f => f.key === key);
        root = el(doc, 'div', 'app-debug-machine');
        const grid = el(doc, 'div', 'app-debug-machine-meters');
        root.append(grid);
        element.appendChild(root);
        const meters = METERS.filter(m => !hide.has(m.key)).map((m) => {
          const cell = el(doc, 'div', 'app-debug-machine-meter'), na = el(doc, 'span', 'app-debug-machine-na', 'unavailable');
          na.hidden = true;
          grid.appendChild(cell);
          const f = field(m.key);
          const chartMeter = meter(cell, { label: m.label, good: f?.good, warn: f?.warn, color: m.color, valueTone: true, format: m.format, showTotal: m.showTotal });
          cell.appendChild(na);
          return { ...m, meter: chartMeter, na, element: cell };
        });
        // The history traces the loads the card shows; with none of them shown there is nothing to trace.
        let history = null;
        if (!hide.has('history') && meters.length) {
          const chart = el(doc, 'div', 'app-debug-machine-chart');
          root.append(chart);
          history = graph(chart, { height: 36, capacity: 60, fitData: true, series: meters.map(m => ({ key: m.series, label: m.label, color: m.color })) });
        }
        if (!grid.firstChild && hide.has('drives')) grid.remove();
        parts = { meters, history, grid, drives: [], showsDrives: !hide.has('drives') };
        if (parts.showsDrives) showDrives(lastDrives);
        for (const d of parts.drives) d.meter.update(null);
      },
      update(values) {
        if (!parts) return;
        const v = values ?? {}, points = {};
        for (const m of parts.meters) {
          const value = finite(v[m.key]) ? v[m.key] : null, total = m.total(v);
          m.meter.update(finite(total) ? { value, total } : value);
          // Missing measurements retain the same dimmed meter geometry, never a warning row.
          m.na.hidden = true;
          m.element.dataset.state = value === null ? 'unavailable' : 'available';
          points[m.series] = value !== null && finite(total) && total > 0 ? Math.min(100, value * 100 / total) : null;
        }
        if (parts.showsDrives) {
          // A sample lists every drive the host read; no sample (the app stopped) keeps the rows to show --.
          const letters = values ? sampleDrives(v) : lastDrives;
          if (letters.join() !== parts.drives.map(d => d.letter).join()) showDrives(letters);
          for (const d of parts.drives) {
            const used = finite(v[`drive${d.letter}Used`]) ? v[`drive${d.letter}Used`] : null, total = v[`drive${d.letter}Total`];
            d.meter.update(finite(total) ? { value: used, total } : used);
            d.element.dataset.state = used === null ? 'unavailable' : 'available';
          }
        }
        if (values) parts.history?.update(points); else parts.history?.clear();
      },
      dispose() {
        for (const m of parts?.meters ?? []) m.meter.dispose();
        for (const d of parts?.drives ?? []) d.meter.dispose();
        parts?.history?.dispose(); parts = null; root?.remove(); root = null;
      },
    };
  }

  const KINDS = { metrics: metricsCard, record: recordCard, images: imagesCard };
  const SPECIALISED = { 'core.frame': frameCard, 'core.session': sessionCard, 'core.machine': machineCard };
  // The app's own use report (such as Scene detail: High, Medium or Low) is published by the app, not core.
  const APP_USE_TOPIC = 'app.in-use';
  /** Other topics a specialised card also watches; their values reach `card.companion(topic, values, declaration)`. */
  const COMPANIONS = { 'core.frame': ['core.session'], 'core.session': [APP_USE_TOPIC] };
  /** The card factory for a topic: a specialised card when one is registered, else the kind's generic card. */
  const cardFor = (topic, kind) => SPECIALISED[topic] ?? KINDS[kind] ?? null;

  /**
   * One topic in a card frame: title, an optional tool row (the board adds remove/drag there), the card
   * body and a note for empty or unavailable states. Subscribes to `client` and remounts when the declaration
   * changes. options: { client, running() -> boolean, unavailableReason(topic) -> string | null, hide: item keys the
   * card leaves out (see widgetItems) }
   */
  function mountTopicCard(element, topic, { client, running = () => !!client?.connected, unavailableReason = defaultReason, cameraSettings, configureCamera, instanceId = topic, width = 'block', hide = [] } = {}) {
    const doc = element.ownerDocument;
    installStyle(doc, element.getRootNode?.());
    const root = el(doc, 'section', 'app-debug-card');
    root.dataset.topic = topic; root.dataset.instance = instanceId; root.dataset.width = width === 'fill' ? 'fill' : 'block';
    const head = el(doc, 'header', 'app-debug-card-head'), title = el(doc, 'span', 'app-debug-card-title', topic), tools = el(doc, 'span', 'app-debug-card-tools');
    head.append(title, tools);
    const body = el(doc, 'div', 'app-debug-card-body'), note = el(doc, 'p', 'app-debug-card-note', '');
    root.append(head, body, note);
    element.appendChild(root);
    const fitWidth = () => {
      const tracks = doc.defaultView?.getComputedStyle?.(element)?.gridTemplateColumns;
      // Without computed tracks: two 260px tracks and the 16px gap (the grid's minimum) need 536px.
      const count = tracks && tracks !== 'none' ? tracks.split(/\s+/).length : element.clientWidth >= 536 ? 2 : 1;
      root.style.gridColumn = `span ${root.dataset.width === 'fill' && count > 1 ? 2 : 1}`;
    };
    const Observer = doc.defaultView?.ResizeObserver;
    const widthObserver = Observer ? new Observer(fitWidth) : null;
    widthObserver?.observe(element); fitWidth();
    let card = null, mountedWith = '', mountedDeclaration = null, seen = false, lastValues = null, hidden = new Set(hide);
    const companionValues = {}, companionDeclarations = {};
    const remount = (declaration) => {
      const key = declaration ? JSON.stringify(declaration) : '';
      if (key === mountedWith) return;
      card?.dispose(); card = null; clear(body); mountedWith = key; mountedDeclaration = declaration;
      if (!declaration) return;
      title.textContent = topic === 'core.cameras' ? 'Camera' : topic === 'core.frame' ? 'FPS' : declaration.title ?? topic;
      const factory = cardFor(topic, declaration.kind);
      if (!factory) return;
      card = factory();
      card.mount(body, declaration, { tools, cameraSettings, configureCamera, hide: hidden });
      if (lastValues) card.update(lastValues);
      for (const [name, values] of Object.entries(companionValues)) card.companion?.(name, values, companionDeclarations[name]);
    };
    const render = (event) => {
      const live = event.declaration, source = pluginTopic(topic, client?.plugins), declaration = live ?? source?.declaration ?? CORE_TOPICS[topic] ?? null;
      remount(declaration);
      root.dataset.kind = declaration?.kind ?? '';
      const reason = source ? pluginReason(topic, { plugins: client.plugins, running: running(), declared: !!live, values: event.values })
        : unavailableReason(topic, { running: running(), declared: !!live });
      root.dataset.reason = reason ?? '';
      root.setAttribute('aria-description', reason ?? '');
      if (event.image) { seen = true; card?.update({ image: event.image }); }
      else if (live && event.values) { seen = Object.values(event.values).some(value => value !== null && value !== undefined); lastValues = event.values; card?.update(event.values); }
      else if (!live || event.values === null) { seen = false; lastValues = null; card?.update(null); }
      // Diagnostics belong in Library/accessibility metadata, not layout-changing widget footers.
      root.dataset.state = reason || !seen ? 'unavailable' : 'available';
      note.textContent = ''; note.hidden = true;
    };
    const unsubscribe = client ? client.subscribe(topic, render) : (render({ declaration: null, values: null }), () => {});
    const unsubscribeCompanions = client ? (COMPANIONS[topic] ?? []).map(name => client.subscribe(name, (event) => {
      companionValues[name] = event.declaration ? event.values : null;
      companionDeclarations[name] = event.declaration ?? null;
      card?.companion?.(name, companionValues[name], companionDeclarations[name]);
    })) : [];
    return {
      element: root, tools, topic,
      setWidth(next) { root.dataset.width = next === 'fill' ? 'fill' : 'block'; fitWidth(); },
      /** Shows the card without the items `keys` names; it redraws from its last readings, so nothing waits for data. */
      setHide(keys) { hidden = new Set(keys); const declaration = mountedDeclaration; mountedWith = null; remount(declaration); },
      dispose() { unsubscribe(); for (const off of unsubscribeCompanions) off(); widthObserver?.disconnect(); card?.dispose(); card = null; root.remove(); },
    };
  }

  /** The read-only cards of a preset (the app page card and, later, the overlay). */
  function mountCards(element, topics, options = {}) {
    const cards = topics.map(instance => {
      const topic = typeof instance === 'string' ? instance : instance.topic;
      return mountTopicCard(element, topic, { ...options, instanceId: typeof instance === 'string' ? instance : instance.id, width: typeof instance === 'string' ? 'block' : instance.width, cameraSettings: typeof instance === 'string' ? options.cameraSettings : instance.camera, hide: typeof instance === 'string' ? [] : instance.hide ?? [] });
    });
    return { cards, dispose() { for (const card of cards) card.dispose(); } };
  }

  return { cardFor, mountTopicCard, mountCards, KINDS, SPECIALISED, COMPANIONS, CORE_TOPICS, formatValue, formatBytes, widgetItems };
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
