// What a page does once the restarted panel is ready: nothing visible. Where the files the page runs are the files the
// new panel serves (equal `uiRevision`) and the page can reopen its own connections, it keeps its document and reads
// its data again. Otherwise it saves its view and loads the page from the new panel.
import { endAway } from './panel-away.js';
import { saveView } from './view-state.js';
import { markRestartHandoff } from './page-loading.js';

/** The panel's `uiRevision` when this page loaded, remembered once so a later restart can compare against it. */
export function rememberUiRevision(doc, ping) {
  if (typeof ping?.uiRevision === 'string' && ping.uiRevision && !doc.xrbUiRevision) doc.xrbUiRevision = ping.uiRevision;
}

/** Whether this page can carry on with the new panel unreloaded. */
export const canResume = (doc, ping) =>
  typeof doc.xrbPanelResume === 'function' && !!ping?.uiRevision && ping.uiRevision === doc.xrbUiRevision;

/** Swaps the page to the ready panel. Resolves 'resumed' (same document) or 'reloading' (a load is under way). */
export async function swapPage(origin, ping, doc = document) {
  const reload = async () => {
    const view = doc.defaultView;
    // Warm the page from the new server first, so the replacement document paints at once.
    await view.fetch(view.location.href, { cache: 'reload', signal: AbortSignal.timeout(5000) }).catch(() => {});
    saveView(doc);
    markRestartHandoff(view);
    view.location.replace(view.location.href);
    return 'reloading';
  };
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
