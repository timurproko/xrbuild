// Debug topic client: one connection to the running host's channel that receives debug topic declarations and
// values (message type 9) and the input provider's images (types 10..17), and tells the host which topics it
// watches (type 106). Standalone and dependency-free: the Debug page, the app page card and the later in-app
// overlay share it. Wire format: 16-byte header (u8 type, u8 version, u16 reserved, u32 seq, f64 hostTimeMs).

export const MSG_DEBUG = 9;
export const MSG_DEBUG_CONTROL = 106;
export const MSG_DEBUG_IMAGE = 10;
export const DEBUG_STREAMS = 8;
export const CAMERAS_TOPIC = 'core.cameras';
const HEADER = 16, VERSION = 2, MAX_PAYLOAD = 16384;
const KINDS = new Set(['metrics', 'record', 'images']);
const TOPIC = /^(core|app|plugin)\.[a-z0-9][a-z0-9_-]*(\.[a-z0-9][a-z0-9_-]*)*$/;

/** One kDebugControl message: header + UTF-8 JSON. */
export function encodeControl(op) {
  const json = new TextEncoder().encode(JSON.stringify(op));
  const out = new Uint8Array(HEADER + json.length);
  const view = new DataView(out.buffer);
  view.setUint8(0, MSG_DEBUG_CONTROL); view.setUint8(1, VERSION);
  out.set(json, HEADER);
  return out.buffer;
}

/** A host debug message (declare, data or watched), or null for anything else or anything malformed. */
export function decodeDebug(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER + 2 || buffer.byteLength > HEADER + MAX_PAYLOAD) return null;
  if (new DataView(buffer).getUint8(0) !== MSG_DEBUG) return null;
  let op;
  try { op = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, HEADER))); } catch { return null; }
  if (!op || typeof op !== 'object' || Array.isArray(op)) return null;
  if (op.op === 'watched') return Array.isArray(op.topics) ? { op: 'watched', topics: op.topics.filter(t => typeof t === 'string') } : null;
  if (typeof op.topic !== 'string' || !TOPIC.test(op.topic)) return null;
  if (op.op === 'declare') return KINDS.has(op.kind) && typeof op.title === 'string' && Array.isArray(op.fields ?? []) ? { ...op, fields: op.fields ?? [] } : null;
  if (op.op === 'data') return op.values && typeof op.values === 'object' && !Array.isArray(op.values) ? op : null;
  return null;
}

/** An input image (types 10..17, protocol v2): stream, label, size, boxes in full-size pixels and the pixels. */
export function decodeImage(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER + 12) return null;
  const v = new DataView(buffer), type = v.getUint8(0);
  if (type < MSG_DEBUG_IMAGE || type >= MSG_DEBUG_IMAGE + DEBUG_STREAMS || v.getUint8(1) < 2) return null;
  const p = HEADER;
  const stream = v.getUint8(p), rgb = v.getUint8(p + 1) === 2, count = v.getUint8(p + 2), labelLength = v.getUint8(p + 3);
  const width = v.getUint16(p + 4, true), height = v.getUint16(p + 6, true), fullWidth = v.getUint16(p + 8, true) || width, fullHeight = v.getUint16(p + 10, true) || height;
  if (buffer.byteLength < p + 12 + labelLength + count * 20) return null;
  const label = new TextDecoder().decode(new Uint8Array(buffer, p + 12, labelLength)) || `Stream ${stream}`;
  let o = p + 12 + labelLength;
  const boxes = [];
  for (let i = 0; i < count; i++, o += 20) boxes.push({ x: v.getFloat32(o, true), y: v.getFloat32(o + 4, true), w: v.getFloat32(o + 8, true), h: v.getFloat32(o + 12, true), score: v.getFloat32(o + 16, true) });
  const bytes = width * height * (rgb ? 3 : 1);
  if (buffer.byteLength < o + bytes) return null;
  return { stream, label, rgb, width, height, fullWidth, fullHeight, boxes, pixels: new Uint8Array(buffer, o, bytes) };
}

/**
 * createDebugClient({ WebSocket }) -> client
 *   connect(url | null)      follow the running host's channel; null disconnects (no app running)
 *   subscribe(topic, fn)     fn({ declaration, values, image, connected }) on every change; returns unsubscribe.
 *                            The client watches exactly the subscribed topics.
 *   declarations             Map topic -> declaration from the running app
 *   onDeclarations(fn)       called when the set of declared topics changes
 *   setPaused(paused)       while paused, cards keep their values (data still arrives); resume shows the newest
 *   close()
 */
export function createDebugClient({ WebSocket: Socket = globalThis.WebSocket, warn = (m) => console.warn(m) } = {}) {
  const declarations = new Map(), values = new Map(), subscribers = new Map(), declarationListeners = new Set();
  const warned = new Set();
  let socket = null, url = null, connected = false, closed = false, retry = null, sentWatch = '', plugins = [], paused = false;
  const once = (key, message) => { if (warned.has(key)) return; warned.add(key); warn(`[debug] ${message}`); };
  const notify = (topic, extra = {}) => {
    if (paused) return;  // a paused run's cards hold still
    for (const fn of subscribers.get(topic) ?? []) fn({ topic, declaration: declarations.get(topic) ?? null, values: values.get(topic) ?? null, connected, ...extra });
  };
  const notifyAll = () => { for (const topic of subscribers.keys()) notify(topic); for (const fn of declarationListeners) fn(declarations); };
  const sendWatch = (force = false) => {
    const topics = [...subscribers.keys()].filter(t => subscribers.get(t).size).sort();
    const text = JSON.stringify(topics);
    if (!socket || socket.readyState !== 1 || (!force && text === sentWatch)) return;
    sentWatch = text;
    socket.send(encodeControl({ op: 'watch', topics }));
  };
  function handle(buffer) {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < HEADER) return;
    const type = new DataView(buffer).getUint8(0);
    if (type >= MSG_DEBUG_IMAGE && type < MSG_DEBUG_IMAGE + DEBUG_STREAMS) {
      if (!subscribers.get(CAMERAS_TOPIC)?.size) return;
      const image = decodeImage(buffer);
      if (image) notify(CAMERAS_TOPIC, { image }); else once(`image:${type}`, `ignored a malformed image on stream ${type - MSG_DEBUG_IMAGE}`);
      return;
    }
    if (type !== MSG_DEBUG) return;
    const op = decodeDebug(buffer);
    if (!op) { once('malformed', 'ignored a malformed or unknown debug message'); return; }
    if (op.op === 'declare') {
      declarations.set(op.topic, op);
      notify(op.topic);
      for (const fn of declarationListeners) fn(declarations);
    } else if (op.op === 'data') {
      if (!declarations.has(op.topic)) { once(`undeclared:${op.topic}`, `ignored values for undeclared topic ${op.topic}`); return; }
      const first = !values.has(op.topic);
      values.set(op.topic, op.values);
      notify(op.topic);
      if (first) for (const fn of declarationListeners) fn(declarations);
    }
  }
  function open() {
    if (closed || !url || !Socket) return;
    const s = new Socket(url);
    socket = s;
    s.binaryType = 'arraybuffer';
    s.onopen = () => { if (socket !== s) return; connected = true; sentWatch = ''; sendWatch(true); notifyAll(); };
    s.onmessage = (event) => { if (socket === s) handle(event.data); };
    s.onerror = () => {};
    s.onclose = () => {
      if (socket !== s) return;
      socket = null; connected = false;
      declarations.clear(); values.clear(); notifyAll();
      if (!closed && url) retry = setTimeout(() => { retry = null; if (!socket) open(); }, 1000);
    };
  }
  const drop = () => {
    if (retry) { clearTimeout(retry); retry = null; }
    const s = socket; socket = null; connected = false; sentWatch = '';
    if (s) { s.onclose = s.onmessage = s.onopen = null; s.close(); }
    declarations.clear(); values.clear();
  };
  return {
    declarations, values,
    get plugins() { return plugins; },
    get paused() { return paused; },
    setPaused(next) { next = !!next; if (next === paused) return; paused = next; if (!paused) notifyAll(); },
    setPlugins(next) { plugins = next; notifyAll(); },
    get connected() { return connected; },
    get url() { return url; },
    connect(next) {
      if (closed || next === url) return;
      drop(); url = next || null; notifyAll();
      open();
    },
    subscribe(topic, fn) {
      if (!subscribers.has(topic)) subscribers.set(topic, new Set());
      subscribers.get(topic).add(fn);
      sendWatch();
      fn({ topic, declaration: declarations.get(topic) ?? null, values: values.get(topic) ?? null, connected });
      return () => { subscribers.get(topic)?.delete(fn); if (!subscribers.get(topic)?.size) subscribers.delete(topic); sendWatch(); };
    },
    onDeclarations(fn) { declarationListeners.add(fn); fn(declarations); return () => declarationListeners.delete(fn); },
    close() { closed = true; drop(); subscribers.clear(); declarationListeners.clear(); },
  };
}
