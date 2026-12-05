// Development reload: loaded by every panel page. Only a development panel watches its browser assets; there this
// module follows the panel's `assets-changed` event. A changed stylesheet is swapped in place once its replacement has
// loaded. In an ordinary launch it asks once and does nothing.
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

/** Handles one `assets-changed` event: stylesheets in place. */
export function assetsChanged(paths, doc = document) {
  const other = [];
  for (const rel of paths) {
    const links = rel.endsWith('.css') ? linksFor(rel, doc) : [];
    if (links.length) links.forEach(swap); else other.push(rel);
  }
}

async function start() {
  let info;
  try { info = await fetch('/api/panel-assets', { cache: 'no-store' }).then(response => response.ok ? response.json() : null); } catch { return; }
  if (!info?.watching) return;
  const events = new EventSource('/api/events');
  events.addEventListener('assets-changed', event => {
    let paths;
    try { paths = JSON.parse(event.data).paths; } catch { return; }
    if (Array.isArray(paths)) void assetsChanged(paths.filter(p => typeof p === 'string'));
  });
  events.onerror = () => { /* EventSource reconnects by itself */ };
  globalThis.xrbPanelReload = { assetsChanged };
}

if (globalThis.document && globalThis.EventSource) void start();
