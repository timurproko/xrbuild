// With the same served files, a page that can reopen its connections keeps its document. Otherwise it loads the fresh view,
// out of sight while this one keeps working where the browser can (background-swap.js).
import { endAway, showUpdateRestart } from './panel-away.js';
import { swapInBackground } from './background-swap.js';
import { replacePanelDocument } from './page-loading.js';

/** The panel's `uiRevision` when this page loaded, remembered once so a later restart can compare against it. */
export function rememberUiRevision(doc, ping) {
  if (typeof ping?.uiRevision === 'string' && ping.uiRevision && !doc.xrbUiRevision) doc.xrbUiRevision = ping.uiRevision;
}

/** Whether this page can carry on with the new panel unreloaded. */
export const canResume = (doc, ping) =>
  typeof doc.xrbPanelResume === 'function' && !!ping?.uiRevision && ping.uiRevision === doc.xrbUiRevision;

/** Swaps the page to the ready panel. Resolves 'resumed' (same document) or 'reloading' (the switch to a new one has started). */
export async function swapPage(origin, ping, doc = document, { update = false } = {}) {
  const kind = update ? 'update' : 'restart';
  const reload = async () => {
    // This page keeps its old files until the new document takes over. Its event stream would reconnect to the new
    // panel and make the old code render data it cannot read, so the page keeps the view it has until then.
    doc.xrbStopPanelEvents?.();
    // What the page shows now is what the updated page draws before the new panel answers (apps/last-known.ts).
    if (update) doc.xrbKeepLastKnown?.();
    if (await swapInBackground(doc, { kind }).done) return 'reloading';
    const view = doc.defaultView;
    // Warm the page from the new server first, so the replacement document paints at once.
    await view.fetch(view.location.href, { cache: 'reload', signal: AbortSignal.timeout(5000) }).catch(() => {});
    replacePanelDocument(doc, { kind });
    return 'reloading';
  };
  if (update && canResume(doc, ping)) {
    showUpdateRestart(doc, true);
    // Extension mounts can read the successor as soon as it answers. The status has a longer lifetime than the pause.
    endAway(doc);
    try {
      const refresh = Promise.all([doc.xrbPanelResume({ update: true }), doc.xrbStatusBar?.refreshExtensions({ afterRestart: true })]);
      doc.xrbPanelRefresh = refresh;
      await refresh;
      showUpdateRestart(doc, false);
      return 'resumed';
    } catch (error) {
      console.warn('Resuming after Update failed; reloading instead', error);
      return reload();
    }
  }
  if (canResume(doc, ping)) {
    try {
      const refresh = Promise.resolve(doc.xrbPanelResume());
      doc.xrbPanelRefresh = refresh;
      endAway(doc);
      void refresh.catch(error => {
        console.warn('Resuming after the restart failed; reloading instead', error);
        if (doc.xrbPanelRefresh === refresh && !doc.xrbPanelRestarting && doc.defaultView?.document === doc) void reload().catch(failure => console.warn('Reloading after the restart failed', failure));
      });
      return 'resumed';
    } catch (error) { console.warn('Resuming after the restart failed; reloading instead', error); }
  }
  return reload();
}
