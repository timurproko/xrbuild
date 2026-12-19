// A page that reloads itself for a restart keeps what the person was doing: where its panes and sidebars were scrolled,
// the field that had focus and any text typed but not yet saved. It is written to sessionStorage just before the reload
// and applied once, after the new page's startup reads have drawn their content. The console's open tab is already
// kept in localStorage by the console itself.
export const VIEW_KEY = 'panel.viewState';
const VIEW_MAX_AGE_MS = 120000;
const TEXT = /^(text|search|url|email|tel|password|number|)$/;

/** A selector for `element` that survives a reload: its id, or its place under the nearest ancestor with one. */
export function viewPath(element) {
  const steps = [];
  for (let el = element; el && el.nodeType === 1; el = el.parentElement) {
    // Ids the scrollbar layer assigns at runtime differ between loads, so they name nothing across a reload.
    if (el.id && !/^xrb-scroll-region-/.test(el.id) && el.ownerDocument.querySelectorAll(`[id="${CSS.escape(el.id)}"]`).length === 1) { steps.unshift(`#${CSS.escape(el.id)}`); break; }
    if (el === el.ownerDocument.body) { steps.unshift('body'); break; }
    const index = [...el.parentElement.children].indexOf(el) + 1;
    steps.unshift(`${el.localName}:nth-child(${index})`);
  }
  return steps.join('>');
}

const scrolled = doc => [...doc.querySelectorAll('body *')].filter(el => (el.scrollTop > 0 || el.scrollLeft > 0) && el.clientHeight > 0);
/**
 * Fields the person typed in, noted as they type: a field's value property alone cannot tell text typed here from a
 * value the page filled in from saved data, and only the typed text is lost by a reload.
 */
const edited = new Set();
const isText = el => el.localName === 'textarea' || el.localName === 'input' && TEXT.test(el.type);
export function trackEdits(doc = document) {
  doc.addEventListener('input', event => { const el = event.target; if (el instanceof Element && isText(el) && el.type !== 'password') edited.add(el); }, true);
}
const typed = () => { for (const el of [...edited]) if (!el.isConnected) edited.delete(el); return [...edited]; };

/** Writes the current view; returns false when storage refuses (the page then reloads without it). */
export function saveView(doc = document) {
  const win = doc.defaultView;
  try {
    const focus = doc.activeElement && doc.activeElement !== doc.body && doc.activeElement.matches('input, textarea, select, button, [tabindex]') ? doc.activeElement : null;
    const view = {
      at: Date.now(), path: win.location.pathname,
      page: { x: win.scrollX, y: win.scrollY },
      panes: scrolled(doc).map(el => ({ path: viewPath(el), top: el.scrollTop, left: el.scrollLeft })),
      fields: typed().map(el => ({ path: viewPath(el), id: el.id, name: el.getAttribute('name') ?? '', type: el.localName === 'input' ? el.type : 'textarea', value: el.value })),
      focus: focus ? { path: viewPath(focus), start: focus.selectionStart ?? null, end: focus.selectionEnd ?? null } : null,
    };
    win.sessionStorage.setItem(VIEW_KEY, JSON.stringify(view));
    return true;
  } catch { return false; }
}

/** The saved view for this page, removed on read so it is applied once; null when absent, stale or for another path. */
export function takeView(doc = document) {
  const win = doc.defaultView;
  try {
    const raw = win.sessionStorage.getItem(VIEW_KEY);
    win.sessionStorage.removeItem(VIEW_KEY);
    const view = raw ? JSON.parse(raw) : null;
    return view && Date.now() - view.at < VIEW_MAX_AGE_MS && view.path === win.location.pathname ? view : null;
  } catch { return null; }
}

const sameField = (el, field) => isText(el) && el.id === field.id && (el.getAttribute('name') ?? '') === field.name
  && (el.localName === 'input' ? el.type : 'textarea') === field.type;
const find = (doc, path) => { try { return doc.querySelector(path); } catch { return null; } };

/**
 * Puts the view back. Typed text replaces what the page drew for the field, without an input event: text typed but not
 * saved must not be saved by being restored. Returns true when every part found its element, so a caller
 * can try once more after later drawing.
 */
export function applyView(view, doc = document) {
  let complete = true;
  for (const field of view.fields ?? []) {
    const el = find(doc, field.path);
    if (!el) { complete = false; continue; }
    // A path by position can land on another field when the page's files changed: only the same kind of field takes the text.
    if (!sameField(el, field)) continue;
    if (el.value !== field.value) el.value = field.value;
  }
  for (const pane of view.panes ?? []) {
    const el = find(doc, pane.path);
    if (!el) { complete = false; continue; }
    el.scrollTop = pane.top; el.scrollLeft = pane.left;
  }
  if (view.page) doc.defaultView.scrollTo(view.page.x, view.page.y);
  if (view.focus) {
    const el = find(doc, view.focus.path);
    if (!el) complete = false;
    else if (doc.activeElement === doc.body || !doc.activeElement) {
      el.focus({ preventScroll: true });
      if (view.focus.start !== null) { try { el.setSelectionRange(view.focus.start, view.focus.end); } catch { /* not a text field */ } }
    }
  }
  return complete;
}

if (globalThis.document) trackEdits(document);
