// Development reload: loaded by every panel page. Only a development panel watches its browser assets; there this
// module follows the panel's `assets-changed` event. A changed stylesheet is swapped in place once its replacement has
// loaded. Any other changed file shows a Refresh notice, and the page refreshes by itself only when nothing can be lost:
// no active job, no open dialog and no field the person changed. It listens on the page's existing event stream and
// opens no connection of its own. In an ordinary launch it asks once, after the page is ready, and does nothing.
const NOTICE = 'xrb-panel-reload';

/** Fields the person has edited, with the value each had before the edit. */
const before = new WeakMap(), edited = new Set();
const valueOf = field => field.type === 'checkbox' || field.type === 'radio' ? field.checked : field.value;
const isField = target => target instanceof Element && target.matches('input, textarea, select') && target.type !== 'hidden';
function remember(event) {
  const field = event.target;
  if (!isField(field) || before.has(field)) return;
  // focusin runs before the edit; an input or change without focus (a script, a picker) records the default value.
  before.set(field, event.type === 'focusin' ? valueOf(field) : field.type === 'checkbox' || field.type === 'radio' ? field.defaultChecked : field.defaultValue);
}
function track(event) { if (isField(event.target)) { remember(event); edited.add(event.target); } }

/** True when a field the person edited no longer holds the value it had, or a page reports unsaved or saving work. */
export function unsavedInput(doc = document) {
  if (doc.querySelector('[data-dirty="true"], [data-saving="true"]')) return true;
  for (const field of edited) {
    if (!field.isConnected) { edited.delete(field); continue; }
    if (valueOf(field) !== before.get(field)) return true;
  }
  return false;
}

export function dialogOpen(doc = document) {
  return [...doc.querySelectorAll('dialog[open], [aria-modal="true"]')].some(element => !element.hidden && element.getClientRects().length > 0);
}

/** Asks the panel; a page that cannot tell counts as busy. */
async function activeJob() {
  try {
    const info = await fetch('/api/panel-assets', { cache: 'no-store' }).then(response => response.json());
    return info?.activeJobs !== 0;
  } catch { return true; }
}

const assetPath = (href, base = location.href) => {
  try {
    const url = new URL(href, base);
    return url.origin === location.origin ? decodeURIComponent(url.pathname).replace(/^\/+/, '') : null;
  } catch { return null; }
};

/** Links whose stylesheet is `rel`, or whose stylesheet imports it. */
function linksFor(rel, doc) {
  const links = [...doc.querySelectorAll('link[rel="stylesheet"]')].filter(link => !link.dataset.xrbReplacing);
  const direct = links.filter(link => assetPath(link.href) === rel);
  if (direct.length) return direct;
  const imports = sheet => {
    try { return [...sheet.cssRules].some(rule => rule instanceof CSSImportRule && (assetPath(rule.href, sheet.href ?? location.href) === rel || (rule.styleSheet && imports(rule.styleSheet)))); } catch { return false; }
  };
  return links.filter(link => link.sheet && imports(link.sheet));
}

/** Inserts a fresh copy after `link` and removes the old one when the copy has loaded; on error the old one stays. */
function swap(link) {
  link.xrbReplacement?.remove();
  const copy = link.cloneNode(), url = new URL(link.href, location.href);
  url.searchParams.set('xrb-reload', String(Date.now()));
  copy.dataset.xrbReplacing = 'true';
  copy.addEventListener('load', () => { delete copy.dataset.xrbReplacing; link.xrbReplacement = null; link.remove(); }, { once: true });
  copy.addEventListener('error', () => { copy.remove(); if (link.xrbReplacement === copy) link.xrbReplacement = null; }, { once: true });
  copy.href = url.href;
  link.xrbReplacement = copy;
  link.after(copy);
}

const changed = new Set();
async function notify(paths) {
  for (const p of paths) changed.add(p);
  const { toast } = await import('./toast.js');
  const names = [...changed].slice(0, 3).join(', ') + (changed.size > 3 ? ` and ${changed.size - 3} more` : '');
  toast({ id: NOTICE, title: 'Panel files changed', message: `${names}. Refresh to load them.`, tone: 'info', timeoutMs: 0,
    actions: [{ label: 'Refresh', onClick: () => location.reload() }] });
  if (dialogOpen() || unsavedInput() || await activeJob()) return;
  // Read the page again: the person may have opened a dialog or typed while the panel answered.
  if (!dialogOpen() && !unsavedInput()) location.reload();
}

/** Handles one `assets-changed` event: stylesheets in place, everything else through the notice. */
export function assetsChanged(paths, doc = document) {
  const other = [];
  for (const rel of paths) {
    const links = rel.endsWith('.css') ? linksFor(rel, doc) : [];
    if (links.length) links.forEach(swap); else other.push(rel);
  }
  if (other.length) return notify(other);
}

/**
 * Opens no connection of its own: a browser allows only a few per origin. It listens on the stream the page's console
 * already uses (its own, or the one the page handed it), announced with `xrb-events`, and asks the panel only after the
 * page has shown its content.
 */
async function start() {
  let stream = document.xrbConsole?.events ?? null, attached = null, watching = false;
  const onChange = event => {
    let paths;
    try { paths = JSON.parse(event.data).paths; } catch { return; }
    if (Array.isArray(paths)) void assetsChanged(paths.filter(p => typeof p === 'string'));
  };
  const attach = () => {
    if (!watching || !stream || stream === attached) return;
    attached?.removeEventListener('assets-changed', onChange);
    stream.addEventListener('assets-changed', onChange);
    attached = stream;
  };
  const announced = event => { stream = event.detail ?? null; attach(); };
  document.addEventListener('xrb-events', announced);
  const { whenPageReady } = await import('./console.js');
  await whenPageReady(document);
  let info;
  try { info = await fetch('/api/panel-assets', { cache: 'no-store' }).then(response => response.ok ? response.json() : null); } catch { info = null; }
  if (!info?.watching) { document.removeEventListener('xrb-events', announced); return; }
  watching = true;
  stream ??= document.xrbConsole?.events ?? null;
  attach();
  document.addEventListener('focusin', remember, true);
  document.addEventListener('input', track, true);
  document.addEventListener('change', track, true);
  globalThis.xrbPanelReload = { assetsChanged, unsavedInput, dialogOpen };
}

if (globalThis.document) void start();
