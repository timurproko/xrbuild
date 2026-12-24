// The status bar, the console drawer, the rebuild dialog, the name editor and the Session closed header are drawn by React (react/console/views.tsx). A browser page loads
// them here, and the top-level await keeps every importer behind that load, so a page needs only the React import map.
// Node has no document and no import map: the unit tests that import these modules for their pure helpers get null and
// never draw. A page that imports these modules only for a helper (a test fixture without the import map) must still
// load, so a failed load is kept as the reason and thrown only when something tries to draw.
let loadError = null;
export const consoleViews = typeof document === 'undefined' ? null
  : await import('./react/console/views.tsx').catch(error => { loadError = error; return null; });

/** The views, or the reason a page cannot draw them. */
export function requireConsoleViews() {
  if (!consoleViews) throw new Error('The console views are drawn in a browser page with the React import map', { cause: loadError ?? undefined });
  return consoleViews;
}
