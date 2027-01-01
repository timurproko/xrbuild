import type { Snapshot, Store } from './store.ts';
import type { SettingsModel } from './types.ts';
import type { BuildsModel, WorkflowModel } from './workflow-types.ts';
import type { SidebarModel } from './models/sidebar-model.ts';
import type { HeaderRatesModel, RunDockModel, DragMarks, IconMenuModel, ProjectToolsModel, VersionMenuModel } from './models/page-view-models.ts';
import type { PluginDetailModel, PluginListModel, PluginSortMenuModel } from './models/plugin-view-models.ts';
import type { SettingsContentModel, SettingsFiltersModel } from './models/settings-view-models.ts';
import type { Plugin } from '../shared/models/plugin-model.ts';

type Models = { dragMarks: DragMarks; settings: SettingsModel; workflow: WorkflowModel; builds: BuildsModel; sidebar: SidebarModel; headerRates: HeaderRatesModel; runDock: RunDockModel; projectTools: ProjectToolsModel; iconMenu: IconMenuModel; versionMenu: VersionMenuModel; pluginList: PluginListModel; pluginSortMenu: PluginSortMenuModel; pluginDetail: PluginDetailModel; settingsFilters: SettingsFiltersModel; settingsContent: SettingsContentModel };
type Snapshots = { [K in keyof Models]: Snapshot<Models[K]> };

const snapshots: Snapshots = {
  dragMarks: { model: { dragging: null, row: null, section: null, tab: null }, epoch: 0 },
  settings: { model: null, epoch: 0 },
  workflow: { model: null, epoch: 0 },
  builds: { model: null, epoch: 0 },
  sidebar: { model: null, epoch: 0 },
  headerRates: { model: null, epoch: 0 },
  runDock: { model: null, epoch: 0 },
  projectTools: { model: null, epoch: 0 },
  iconMenu: { model: null, epoch: 0 },
  versionMenu: { model: null, epoch: 0 },
  pluginList: { model: null, epoch: 0 },
  pluginSortMenu: { model: null, epoch: 0 },
  pluginDetail: { model: null, epoch: 0 },
  settingsFilters: { model: null, epoch: 0 },
  settingsContent: { model: null, epoch: 0 },
};
const listeners = new Set<() => void>();

function slice<K extends keyof Models>(key: K): Store<Models[K]> {
  return {
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => snapshots[key],
    publish(model, { remount = false } = {}) {
      snapshots[key] = { model, epoch: snapshots[key].epoch + (remount ? 1 : 0) } as Snapshots[K];
      for (const listener of [...listeners]) listener();
    },
  };
}

function createPanelState(initialNavigationRequest: { page: string | null }) {
  return {
    projects: [],
    // The list is drawn only after the panel answered once; until then the sidebar stays empty, never "0 projects".
    projectsLoaded: false,
    projectsLoadError: null,
    /**
     * An Update's new page shows the apps, run and settings the page before it knew until the new panel has answered its
     * reads (last-known.ts): Start, Build and Publish show Refreshing meanwhile.
     */
    lastKnown: false,
    /**
     * The screens and plugins are the ones the page before an Update knew until this page reads them (last-known.ts): Output
     * and Input keep their values, disabled, and say Refreshing meanwhile.
     */
    knownLists: false,
    projectProblems: [],
    /** The publication statuses the list was read at; the event stream hands it back (live-events.js connect). */
    publicationStatusRevision: null,
    unregistered: [],
    workspace: null,
    archived: [],
    layout: { sections: [] },
    view: localStorage.getItem('panel.view') === 'archive' ? 'archive' : 'projects',
    search: null,  // null: search closed; a string: the query (over projects and the archive)
    selected: localStorage.getItem('panel.selected'),
    run: null,
    status: null,
    /** performance.now() when the current run began drawing steadily (null: not yet); the header meters wait on it. */
    statsSince: null,
    /** The jobs store, shared with the console (console.ts), which loads it and applies live job events. */
    jobs: new Map(),
    provisionalViews: new Set(),
    shownRunSettings: new Map(),
    shownSaveErrors: new Map(),
    hydratingRuns: new Set(),
    runOverrideSeq: new Map(),
    runRenderWrites: new Map(),
    handPresetStatus: new Map(),
    reportedPublicationFailures: new Set(),
    packageSetupSettledStatus: new Map(),
    actionPills: new Map(),
    pendingRunValues: new Map(),
    shownPackages: new Map(),
    leavingPackages: new Map(),
    renderedPackages: new Map(),
    liveEdits: new Map(),
    settingsView: { p: null, rp: null, hands: [], handsKey: '' },
    workflowCtx: { p: null, rp: null, surface: 'display' },
    studio: { project: null, frameOrigin: location.origin, helloTimer: 0, nextId: 1, pending: new Map(), paused: false },
    publicationOverrides: new Map(),
    publicationEffects: new Map(),
    savingPublication: new Map(),
    // Publish/Update clicked: the button spins until its question opens, as reading the release list takes a moment.
    preparingPublication: new Set(),
    publicationJobViews: new Map(),
    // Keys combine project and publisher with a newline; results remain until the catalog converges.
    releaseOverrides: new Map(),
    // A retained release is inspected without deploying it.
    releaseSelection: new Map(),
    // Deleted releases remain hidden until the catalog drops them.
    deletedReleases: new Map(),
    packageSetup: new Map(),
    packageSetupChecks: new Map(),
    packages: [],
    monitors: [],
    host: null,
    /** GET /api/panel: whether this panel's own code changed after it started */
    panel: null,
    managedPlugins: [] as Plugin[],
    pluginServices: null as unknown,
    managedId: localStorage.getItem('panel.managedPlugin'),
    pluginSort: (localStorage.getItem('panel.pluginSort') === 'name' ? 'name' : 'type') as 'name' | 'type',
    settingsReady: false,
    settingsFilter: new URLSearchParams(location.search).get('module') || 'all',
    page: ['plugins', 'settings'].includes(initialNavigationRequest.page ?? '') ? initialNavigationRequest.page : 'projects',
    dashboardScroll: 0,
    fieldErrors: {},
    queuedEmbed: null,
    /** The Embed choice being saved ({ projectId, platform }): its pill spins and takes no other press until it is saved. */
    embedSaving: null,
    /** Name edits, watchers and publish-progress fields that several parts of the Apps page assign. */
    projectNameEdit: null as { id: string; edit: any } | null,
    sectionNameEdit: null as { index: number; edit: any } | null,
    platformWidthWatch: null as any,
    runDockVisible: false,
    progressJobId: null as string | null,
    progressError: null as any,
    publishRetryOperation: 'publish',
    progressPublisher: null as { running: string; done: string; failed: string; cancelled?: string; message: string; success: string; item?: boolean; retry?: () => Promise<void> } | null,
  };
}

export type PanelState = ReturnType<typeof createPanelState>;

let state: PanelState | null = null;

export const panelStore = {
  initialize(request: { page: string | null }) {
    if (state) throw new Error('The panel store is already initialized');
    state = createPanelState(request);
    return state;
  },
  dragMarks: slice('dragMarks'),
  settings: slice('settings'),
  workflow: slice('workflow'),
  builds: slice('builds'),
  sidebar: slice('sidebar'),
  headerRates: slice('headerRates'),
  runDock: slice('runDock'),
  projectTools: slice('projectTools'),
  iconMenu: slice('iconMenu'),
  versionMenu: slice('versionMenu'),
  pluginList: slice('pluginList'),
  pluginSortMenu: slice('pluginSortMenu'),
  pluginDetail: slice('pluginDetail'),
  settingsFilters: slice('settingsFilters'),
  settingsContent: slice('settingsContent'),
};
