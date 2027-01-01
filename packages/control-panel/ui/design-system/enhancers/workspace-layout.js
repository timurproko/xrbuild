// One document-level header measurement for all shared workspace templates, including wrapped toolbars, and for a view
// that takes the header's place and lines up with it (the Recordings viewer): the header's height, its inline padding,
// and the middle of its brand, which stays on the first line where the header wraps.
const mounted = new WeakMap();
const MEASURES = ['--ds-app-bar-height', '--ds-app-bar-inline', '--ds-app-bar-brand-middle'];
export function installWorkspaceLayout(doc = document) {
  if (mounted.has(doc)) return mounted.get(doc);
  const win = doc.defaultView, header = doc.body?.querySelector([':scope >', ':scope > #hands-app >'].map(from => `${from} .ds-app-bar`).join());
  if (!header || !win?.ResizeObserver) return () => {};
  const root = doc.documentElement.style, brand = header.querySelector(':scope > .ds-brand');
  const set = (name, value) => { if (root.getPropertyValue(name) !== value) root.setProperty(name, value); };
  const update = () => {
    const box = header.getBoundingClientRect();
    set('--ds-app-bar-height', `${box.height}px`);
    set('--ds-app-bar-inline', win.getComputedStyle(header).paddingLeft);
    if (brand) { const mark = brand.getBoundingClientRect(); set('--ds-app-bar-brand-middle', `${mark.top + mark.height / 2 - box.top}px`); }
  };
  // The content box changes with the inline padding too, as where the header drops to its narrow-window inset.
  const observer = new win.ResizeObserver(update);observer.observe(header);update();
  const dispose = () => {observer.disconnect();for (const name of MEASURES) root.removeProperty(name);mounted.delete(doc);};
  mounted.set(doc, dispose);return dispose;
}
if (typeof document !== 'undefined') {
  const start = () => installWorkspaceLayout(document);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once:true});else start();
}
