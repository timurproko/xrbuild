// The page's copy of each app's saved Run settings: what the panel last served, with the edits still on their way over it. One
// edit of an app is written at a time, each over the revision the one before it returned; a refused edit goes back to what is
// saved. The panel owns the platform, the values and the receipt; nothing here is kept in the browser.
import { logicalDisplay, matchingPortablePreset } from './portable-run-adapter.ts';
import { isPluginDiscoveryPending } from './panel-availability.ts';

// The page's view of the panel's answer: the platform, values, presets and revisions it serves. Left loose here, because the
// panel server owns its shape (src/portable-run-values.ts) and this copy only passes it on.
type View = Record<string, any>;
type Values = Record<string, any>;
type LibraryEdit = Record<string, unknown>;
type Group = 'main' | 'mouse' | 'render' | 'hands' | 'debug' | 'general';

/** Browser choices of earlier versions: the chosen Run preset and Debug layout per app. Only their own keys are removed. */
const RETIRED_CHOICES = ['panel.runPreset.', 'panel.debugPreset.', 'panel.debugLastPreset.'];
/** The part of Web Storage this file uses: the page passes its own `localStorage` (or a stand-in in a test). */
export type RetiredChoiceStorage = Pick<Storage, 'length' | 'key' | 'removeItem'>;
export function discardRetiredRunChoices(storage: RetiredChoiceStorage): void {
  try {
    const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index));
    for (const key of keys) if (RETIRED_CHOICES.some(prefix => key?.startsWith(prefix))) storage.removeItem(key!);
  } catch { /* Storage may be blocked; nothing reads them. */ }
}

const INPUTS: Record<string, string[]> = { headset: ['hand', 'controller'], host: ['mouse', 'keyboard', 'hand'] };
const withGroup = (values: Values, group: string, patch: Record<string, unknown>): Values => {
  const merged = Object.fromEntries(Object.entries({ ...values[group], ...patch }).filter(([, value]) => value !== undefined && value !== null));
  const { [group]: _, ...rest } = values;
  return Object.keys(merged).length ? { ...rest, [group]: merged } : rest;
};
/**
 * The saved values after one Run field changed to `value`. Only that field is written: an unset one stays the app's own, and
 * a headset's ray and model choices stay saved while their input is off. A screen is chosen with `monitor`, not here.
 * `value` is the field's value as the page's edit reads it (runParameterEdit): Output's is `{ display, monitor }`.
 */
export function runFieldValues({ platform, values }: { platform: string; values: Values }, field: string, value: any): Values {
  if (field === 'flat') return withGroup(values, 'general', { perspective: !value });
  if (field === 'inputs') return withGroup(values, 'general', { inputs: (INPUTS[platform] ?? INPUTS.host!).filter(input => value.includes(input)) });
  if (field === 'display') return withGroup(values, 'general', { display: logicalDisplay(value.display) });
  // Mode is stored only as VR: MR is what an unset Mode means, so choosing it removes the value.
  if (field === 'mode') return withGroup(values, 'general', { mode: value === 'mr' ? null : value });
  return withGroup(values, 'general', { [field]: value });
}
/** A cursor, Render, Hands or Debug choice; a null Render field follows the app again. */
export const runGroupValues = (values: Values, group: Group, patch: Record<string, unknown>): Values => withGroup(values, group, patch);

/** A view with edits still being saved: the preset its values equal now is found again, as the panel does once they are saved. */
function matched(view: View): View {
  const layouts: string[] | undefined = view.values.debug?.layoutIds, known = view.missingLayouts && layouts ? layouts.filter(id => !view.missingLayouts.includes(id)) : null;
  const preset = matchingPortablePreset<{ id: string; name: string; values: View['values'] }>(view.presets, view.values, view.previousPresetId, known, view.presetMatchOrder);
  return { ...view, choice: preset ? { kind: 'preset', id: preset.id, name: preset.name } : { kind: 'custom' } };
}

export interface RunSettingsIO {
  request(method: string, route: string, body?: unknown): Promise<any>;
  route(projectId: string): string;
  changed(projectId: string): void;
  surface?: 'run' | 'build';
  preloadPlatforms?: boolean;
}
export interface PageRunSettings {
  ensure(id: string): Promise<any>; reload(id: string, options?: { forReceipt?: boolean }): Promise<any>;
  reloadAll(options?: { forReceipt?: boolean }): Promise<unknown>;
  problem(id: string): Error | null; saving(id: string): boolean; changing(id: string): boolean; view(id: string, platform?: string): any;
  resetReplaced(id: string): Promise<any>;
  resetKept(id: string): ReadonlyArray<{ document: string; reason: string }>;
  edit(id: string, change: (view: any) => any): Promise<any>; clear(id: string, expected?: string): Promise<any>; apply(id: string, presetId: string, revision?: string, working?: string, expected?: string): Promise<any>;
  monitor(id: string, handle: string): Promise<any>; overlay(id: string, enabled: boolean): Promise<any>; platform(id: string, platform: string): Promise<any>;
  library(id: string, edit: LibraryEdit | ((view: View) => LibraryEdit), revision?: string, expected?: string): Promise<any>; receipt(id: string): Promise<{ platform: string; revision: string; hands?: string }>;
  settled(id: string): Promise<any>; prefetch(id: string): void; previewViews(id: string): View[];
  seed(id: string, view: View): void;
  refresh(id: string, options?: { forReceipt?: boolean }): Promise<any>;
  waitForWrites(id: string): Promise<void>;
}

interface AppState {
  view: View | null; edits: Array<{ show: (view: View) => View }>; writing: number; changing: number; queue: Promise<unknown>;
  reading: Promise<View | null> | null; recovering: Promise<void> | null; reloadVersion: number; refreshForReceipt: number; stale: boolean;
  problem: Error | null; resetKept: Array<{ document: string; reason: string }>; previews: Map<string, View>; previewVersion: number; warmVersion: number;
}

/**
 * io: request(method, route, body) resolves to the answer or rejects with an error carrying `status`; route(projectId) is the
 * app's API address; changed(projectId) redraws it.
 */
export function createRunSettings({ request, route, changed, surface = 'run', preloadPlatforms = false }: RunSettingsIO): PageRunSettings {
  const forBuild = surface === 'build', on = (body: Record<string, unknown>) => forBuild ? { ...body, surface } : body;
  const apps = new Map<string, AppState>();
  const of = (id: string): AppState => {
    if (!apps.has(id)) apps.set(id, { view: null, edits: [], writing: 0, changing: 0, queue: Promise.resolve(), reading: null,
      recovering: null, reloadVersion: 0, refreshForReceipt: 0, stale: false, problem: null, resetKept: [],
      previews: new Map(), previewVersion: 0, warmVersion: -1 });
    return apps.get(id)!;
  };
  const adopt = (app: AppState, view: View): void => {
    if (app.view && app.view.platform !== view.platform) {
      const { receipt: _receipt, ...preview } = app.view;
      app.previews.set(preview.platform, preview as View);
    }
    app.previews.delete(view.platform);
    app.view = view;
  };
  /** Paint only. A preview never changes the active slot, the active view, or the receipt used by an operation. */
  function prefetch(id: string): void {
    if (!preloadPlatforms || forBuild) return;
    const app = of(id), version = app.previewVersion;
    if (app.warmVersion === version) return;
    app.warmVersion = version;
    for (const platform of ['browser', 'desktop', 'headset']) {
      if (app.view?.platform === platform) continue;
      void request('GET', `${route(id)}/portable-run/platform/${platform}`).then((view: View) => {
        if (app.previewVersion !== version || view?.platform !== platform || app.view?.platform === platform) return;
        app.previews.set(platform, view);
        changed(id);
      }).catch(() => {}); // The active read still reports its own failure. Never borrow another platform's view.
    }
  }
  const read = (id: string, app: AppState, current: () => boolean = () => true, keepFailure: () => boolean = current): Promise<View> => request('GET', `${route(id)}/portable-run${forBuild ? '/build' : ''}`).then((view: View) => {
    if (current()) { adopt(app, view); app.problem = null; }
    return view;
  }, (error: Error) => { if (keepFailure()) app.problem = error; throw error; });
  /** Read again after the writes under way, so an older answer never replaces a newer one. */
  function reload(id: string, { forReceipt = false }: { forReceipt?: boolean } = {}): Promise<View | null> {
    const app = of(id);
    app.stale = true;
    app.reloadVersion++;
    if (app.view) app.previewVersion++;
    if (forReceipt) app.refreshForReceipt = app.reloadVersion;
    return app.reading ??= (async () => {
      try {
        while (app.stale) {
          const queue = app.queue;
          await queue;
          if (queue !== app.queue) continue;
          app.stale = false;
          // A reload asked for after this GET began (a receipt notification, a Reset) still gets its own read, and this GET's
          // failure is not kept meanwhile: it may describe documents that are already gone, and a redraw before the fresh
          // answer would show it (after a Reset, the refusal the Reset cleared). The fresh read belongs to this loop, so an
          // already waiting action keeps one deadline across both passes.
          try { await read(id, app, () => queue === app.queue, () => queue === app.queue && !app.stale); }
          catch (error) {
            if (app.stale) continue;
            throw error;
          }
          if (queue !== app.queue) app.stale = true;
          if (app.stale) changed(id);
        }
        return app.view;
      } finally { app.reading = null; app.refreshForReceipt = 0; changed(id); }
    })() as Promise<View | null>;
  }
  function recoverAfterDiscovery(id: string, app: AppState): void {
    const version = app.reloadVersion;
    const superseded = () => app.reading || version !== app.reloadVersion;
    app.recovering ??= (async () => {
      let queue: Promise<unknown>;
      do {
        queue = app.queue;
        await queue;
        // A normal reload supersedes this recovery even once it has finished.
        if (superseded()) return;
        if (queue === app.queue) await read(id, app, () => queue === app.queue && !superseded());
      } while (queue !== app.queue);
      changed(id);
    })().catch(() => { changed(id); }).finally(() => { app.recovering = null; });
  }
  // A change notice reaches an app whose first read is under way too: that read may have begun before the change, and joining
  // it reads once more after it answers. An app never read reads the change when it is first needed.
  const known = (app: AppState | undefined): boolean => !!(app?.view || app?.reading);
  const ensure = async (id: string): Promise<View | null> => { const app = of(id); return app.view ?? app.reading ?? reload(id); };
  /** The view once a read under way has answered: what a menu shows after another client changed it. */
  const settled = async (id: string): Promise<View | null> => { const app = of(id); return app.reading ? app.reading : ensure(id); };
  /**
   * One write after those before it. `show` is how the page shows it meanwhile. `values` marks a write that changes which values the
   * app has (an edit, the overlay switch, Apply, reset, screen or platform), as opposed to the preset library.
   */
  function write(id: string, perform: (view: View) => Promise<any> | any, show?: ((view: View) => View) | undefined, values = false, slotOnly = false): Promise<any> {
    const app = of(id), edit = show ? { show } : null;
    if (!slotOnly) app.previewVersion++;
    if (edit) app.edits.push(edit);
    app.writing += 1;
    if (values) app.changing += 1;
    const done = app.queue.then(async () => {
      try {
        const view = await perform(app.view ?? await read(id, app));
        // An answer that is not the app's view (the platform slot) is followed by one, before the next edit needs its revision.
        if (view?.receipt) adopt(app, view); else await read(id, app);
        return app.view;
      } catch (error) {
        // Discovery refused this write before touching settings. Restore the last saved view immediately and
        // refresh after the queue releases: the read may wait for discovery, but later edits must not wait on it.
        if (isPluginDiscoveryPending(error)) recoverAfterDiscovery(id, app);
        // A revision conflict needs the winning values before the next write.
        else await read(id, app).catch(() => {});
        throw error;
      } finally {
        if (edit) app.edits.splice(app.edits.indexOf(edit), 1);
        app.writing -= 1;
        if (values) app.changing -= 1;
        changed(id);
      }
    });
    app.queue = done.catch(() => {});
    if (edit) changed(id);
    return done;
  }
  const samePlatform = (view: View, expected: string | undefined): View => {
    if (expected && view.platform !== expected) throw Object.assign(new Error('The Run platform changed; make the change again'), { status: 409 });
    return view;
  };
  const act = (id: string, action: string, body: (view: View) => Record<string, unknown>, show: (view: View) => View, working?: string, expected?: string): Promise<any> => write(id, view => {
    samePlatform(view, expected);
    return request('PUT', `${route(id)}/portable-run`, on({ action, platform: view.platform, revision: working ?? view.workingRevision, ...body(view) }));
  }, view => !expected || view.platform === expected ? show(view) : view, true);
  return {
    ensure, reload, settled, prefetch,
    previewViews: id => [...(apps.get(id)?.previews.values() ?? [])],
    /** A view an Update's new page knew from the page before it: shown until a read replaces it, never over one read here. */
    seed(id, view) { const app = of(id); if (!app.view && !app.reading && view?.platform) adopt(app, view); },
    /** Every app shown or being read is read again (a shared library changed). */
    reloadAll: options => Promise.allSettled([...apps].filter(([, app]) => known(app)).map(([id]) => reload(id, options))),
    /** One app's change notice: it is read again if it was shown or is being read. */
    refresh: (id, options) => known(apps.get(id)) ? reload(id, options) : Promise.resolve(null),
    problem: id => apps.get(id)?.problem ?? null,
    resetKept: id => apps.get(id)?.resetKept ?? [],
    saving: id => !!apps.get(id)?.writing,
    /** A write of the app's values is queued or under way (not the preset library). */
    changing: id => !!apps.get(id)?.changing,
    /** Active unless a platform is asked for explicitly. Pending edits belong to the active view only. */
    view(id, platform) {
      const app = apps.get(id);
      if (platform && app?.view?.platform !== platform) return app?.previews.get(platform) ?? null;
      if (!app?.view) return null;
      return app.edits.length ? matched(app.edits.reduce((view, edit) => edit.show(view), app.view)) : app.view;
    },
    /** `change` gets the latest values, so an edit queued behind another never undoes it. */
    edit(id, change) {
      const platform = this.view(id)?.platform, apply = (view: View) => ({ ...view, values: change(view) });
      return act(id, 'write', view => {
        // The edit was made on another platform's values; they are not this one's.
        return { values: change(samePlatform(view, platform)) };
      }, view => view.platform === platform ? apply(view) : view);
    },
    clear: (id, expected) => act(id, 'clear', () => ({}), view => ({ ...view, values: {}, previousPresetId: undefined }), undefined, expected),
    /**
     * `revision` is the library the preset was chosen from; a changed one is refused and shown again. `working`, when given,
     * is the working revision the Apply was decided on: an edit saved after it makes the Apply stale, so it never undoes it.
     */
    apply: (id, presetId, revision, working, expected) => act(id, 'apply', view => ({ presetId, libraryRevision: revision ?? view.libraryRevision }), view => {
      const preset = view.presets?.find((item: View) => item.id === presetId);
      return preset ? { ...view, values: preset.values, previousPresetId: presetId } : view;
    }, working, expected),
    /**
     * The app's Run documents were left by a former folder of its name (409 `app-replaced`): removes only those, then reads
     * again. The confirmation is the person's press of Reset Run settings.
     */
    async resetReplaced(id) {
      const app = of(id);
      const report = await request('POST', `${route(id)}/portable-run/reset`, { confirm: 'replaced-app' });
      app.resetKept = report?.kept ?? [];
      app.problem = null;
      const refreshed = reload(id);
      changed(id);
      // A partial reset succeeded. Keep its complete report visible and let Settings render any read error inline.
      return app.resetKept.length ? refreshed.catch(() => app.view) : refreshed;
    },
    /** `pendingMonitor` is the picked screen until the panel names its slot. */
    monitor: (id, handle) => act(id, 'monitor', () => ({ handle }), view => ({ ...view, pendingMonitor: handle,
      values: view.platform === 'desktop' ? withGroup(view.values, 'general', { display: 'desktop' }) : view.values })),
    /** Desktop's Debug overlay switch, a Run value: the panel refuses it On while no layout is shown. */
    overlay: (id, enabled) => write(id, view => request('PUT', `${route(id)}/portable-run/overlay`, on({ enabled, revision: view.workingRevision })),
      view => view.platform === 'desktop' ? { ...view, values: withGroup(view.values, 'debug', { overlay: enabled }), debugOverlayEnabled: enabled } : view, true),
    platform: (id, platform) => write(id, view => request('PUT', `${route(id)}/active-run-slot`, { platform, revision: view.slotRevision }), undefined, true, true),
    /** `revision` is the library the menu showed. A snapshot edit reads the acknowledged values after earlier writes. */
    async library(id, edit, revision, expected) {
      let saved: unknown;
      await write(id, async view => {
        samePlatform(view, expected);
        const change = typeof edit === 'function' ? edit(view) : edit;
        saved = await request('PUT', '/api/portable-presets', { platform: view.platform, revision: revision ?? view.libraryRevision, edit: change }); return null;
      });
      return saved;
    },
    async waitForWrites(id) {
      const app = apps.get(id);
      while (app?.writing) await app.queue;
    },
    /** Wait for local saves, not a passive refresh: the server checks the last acknowledged receipt on admission. */
    async receipt(id) {
      const app = of(id);
      if (!app.view) await ensure(id);
      while (app.writing) await app.queue;
      if (app.refreshForReceipt) {
        // A change notification (including Debug library edits) needs the current receipt. Let a quick refresh
        // finish, but don't wait indefinitely when its GET is stalled; the action still uses normal server admission.
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([app.reading!.catch(() => {}), new Promise(resolve => { timer = setTimeout(resolve, 1000); })]);
        } finally { clearTimeout(timer); }
        while (app.writing) await app.queue;
      }
      return app.view!.receipt;
    },
  } as PageRunSettings;
}
