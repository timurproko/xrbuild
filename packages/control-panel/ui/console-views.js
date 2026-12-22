// The status bar, the console drawer and the rebuild dialog are drawn by React (react/console/). A browser page loads
// them here, and the top-level await keeps every importer behind that load, so a page needs only the React import map.
// Node has no document and no import map: the unit tests that import these modules for their pure helpers get null and
// never draw.
export const consoleViews = typeof document === 'undefined' ? null : await import('./react/console/views.tsx');

/** The views, or the reason a page cannot draw them. */
export function requireConsoleViews() {
  if (!consoleViews) throw new Error('The console views are drawn in a browser page');
  return consoleViews;
}
