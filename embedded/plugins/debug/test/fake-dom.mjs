// A minimal DOM for chart and card tests: elements with children, attributes, classes, style and text, a
// recording 2D canvas context and a configurable computed style per document. Not a browser; enough to
// check what a primitive creates, draws and releases.

export class FakeContext {
  constructor() { this.calls = []; this.fillStyle = ''; this.strokeStyle = ''; this.lineWidth = 1; this.globalAlpha = 1; this.font = ''; }
  record(name, args) { this.calls.push({ name, args, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle }); }
  setTransform(...a) { this.record('setTransform', a); }
  clearRect(...a) { this.record('clearRect', a); }
  fillRect(...a) { this.record('fillRect', a); }
  strokeRect(...a) { this.record('strokeRect', a); }
  beginPath() { this.record('beginPath', []); }
  moveTo(...a) { this.record('moveTo', a); }
  lineTo(...a) { this.record('lineTo', a); }
  stroke() { this.record('stroke', []); }
  setLineDash(a) { this.record('setLineDash', [a]); }
  fillText(...a) { this.record('fillText', a); }
  createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; }
  putImageData(...a) { this.record('putImageData', a); }
  drawImage(...a) { this.record('drawImage', a); }
}

export class FakeElement {
  constructor(doc, tag) {
    this.ownerDocument = doc; this.tagName = String(tag).toUpperCase(); this.children = []; this.parentNode = null;
    this.attributes = new Map(); this.style = {}; this.dataset = {}; this._text = ''; this.className = ''; this.listeners = new Map();
    this.clientWidth = 200; this.hidden = false; this.width = 300; this.height = 150; this.context = null;
  }
  get firstChild() { return this.children[0] ?? null; }
  get childNodes() { return this.children; }
  get classList() {
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    return {
      add: (...n) => { self.className = [...new Set([...list(), ...n])].join(' '); },
      remove: (...n) => { self.className = list().filter(c => !n.includes(c)).join(' '); },
      toggle: (n, on) => { const has = list().includes(n); const want = on ?? !has; if (want) this.classList.add(n); else this.classList.remove(n); return want; },
      contains: (n) => list().includes(n),
    };
  }
  appendChild(child) { child.parentNode?.removeChild(child); this.children.push(child); child.parentNode = this; return child; }
  append(...children) { for (const c of children) this.appendChild(typeof c === 'string' ? this.ownerDocument.createTextNode(c) : c); }
  insertBefore(child, ref) { if (!ref) return this.appendChild(child); child.parentNode?.removeChild(child); const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, child); child.parentNode = this; return child; }
  removeChild(child) { const i = this.children.indexOf(child); if (i >= 0) this.children.splice(i, 1); child.parentNode = null; return child; }
  remove() { this.parentNode?.removeChild(this); }
  replaceChildren(...c) { for (const child of [...this.children]) this.removeChild(child); this.append(...c); }
  setAttribute(n, v) { this.attributes.set(n, String(v)); if (n === 'class') this.className = String(v); }
  getAttribute(n) { return this.attributes.has(n) ? this.attributes.get(n) : null; }
  removeAttribute(n) { this.attributes.delete(n); }
  hasAttribute(n) { return this.attributes.has(n); }
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  dispatch(type, event = {}) { for (const fn of [...(this.listeners.get(type) ?? [])]) fn({ type, target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, ...event }); }
  listenerCount() { let n = 0; for (const set of this.listeners.values()) n += set.size; return n; }
  get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.children.map(c => c.textContent).join(''); }
  set textContent(v) { this.children = []; this._text = String(v ?? ''); }
  getContext(kind) { if (kind !== '2d') return null; this.context ??= new FakeContext(); return this.context; }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: 20, right: this.clientWidth, bottom: 20 }; }
  /** Every descendant (depth first). */
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  /** Descendants whose class list contains `name`. */
  byClass(name) { return this.all().filter(e => e.classList.contains(name)); }
}

export class FakeDocument {
  constructor(tokens = {}) {
    const doc = this;
    this.tokens = { ...tokens };
    this.defaultView = {
      devicePixelRatio: 1,
      getComputedStyle: () => ({ getPropertyValue: (name) => doc.tokens[name] ?? '' }),
    };
    this.body = new FakeElement(this, 'body');
  }
  createElement(tag) { return new FakeElement(this, tag); }
  createTextNode(text) { const t = new FakeElement(this, '#text'); t._text = String(text); return t; }
}
