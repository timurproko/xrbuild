// Development stylesheet reload: loaded by every panel page. Only a development panel watches its browser assets;
// this module follows its `assets-changed` event on the page's existing stream, without opening a connection.
// A loaded stylesheet is swapped in place once its replacement has loaded. Changes a swap cannot cover mark the
// existing status-bar Restart as needed; there is no toast, automatic page reload or job-status request.
// An ordinary launch never sends the event, so it does nothing.
import { requirePanelAssetsRestart } from './status-bar.js';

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
  copy.addEventListener('error', () => { copy.remove(); if (link.xrbReplacement === copy) link.xrbReplacement = null; requirePanelAssetsRestart(link.ownerDocument); }, { once: true });
  copy.href = url.href;
  link.xrbReplacement = copy;
  link.after(copy);
}

/** Handles one `assets-changed` event: swap loaded stylesheets; other changes need an explicit Restart. */
export function assetsChanged(paths, doc = document) {
  for (const rel of paths) {
    const links = rel.endsWith('.css') ? linksFor(rel, doc) : [];
    if (links.length) links.forEach(swap); else requirePanelAssetsRestart(doc);
  }
}

/**
 * Makes no request and opens no connection of its own: it listens on the stream the page's console already uses (its
 * own, or the one the page handed it), announced with `xrb-events`. Only a development panel sends `assets-changed`, so
 * in an ordinary launch, and on a page without the panel's console (a separate-origin gallery), nothing else happens.
 */
function start() {
  let attached = null;
  const onChange = event => {
    let paths;
    try { paths = JSON.parse(event.data).paths; } catch { return; }
    if (Array.isArray(paths)) void assetsChanged(paths.filter(p => typeof p === 'string'));
  };
  const attach = stream => {
    if (!stream || stream === attached) return;
    attached?.removeEventListener('assets-changed', onChange);
    stream.addEventListener('assets-changed', onChange);
    attached = stream;
  };
  document.addEventListener('xrb-events', event => attach(event.detail));
  attach(document.xrbConsole?.events);
  globalThis.xrbPanelReload = { assetsChanged };
}

if (globalThis.document) start();
