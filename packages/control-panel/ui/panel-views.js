// The name editor and the Session closed header are drawn by React from script modules that the status bar and the
// preset menus import. A browser page loads the views here, and the top-level await keeps those importers behind the
// load. Node has no document and cannot read .tsx, so its tests get null and never draw. A page without the React
// import map must still load these importers, so a failed load is kept as the reason and thrown only when drawing.
// Load it with the page: once the panel has stopped, nothing can serve the module.
let loadError = null;
export const panelViews = typeof document === 'undefined' ? null
  : await import('./react/panel-views.tsx').catch(error => { loadError = error; return null; });

/** The views, or the reason this page cannot draw them. */
export function requirePanelViews() {
  if (!panelViews) throw new Error('The name editor and Session closed header are drawn in a browser page with the React import map', { cause: loadError ?? undefined });
  return panelViews;
}
