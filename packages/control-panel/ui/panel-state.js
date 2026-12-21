export function createPanelState(initialNavigationRequest) {
  return {
    projects: [],
    // The list is drawn only after the panel answered once; until then the sidebar stays empty, never "0 projects".
    projectsLoaded: false,
    projectsLoadError: null,
    projectProblems: [],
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
    /** The jobs store, shared with the console (console.js), which loads it and applies live job events. */
    jobs: new Map(),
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
    managedPlugins: [],
    managedId: localStorage.getItem('panel.managedPlugin'),
    pluginSort: localStorage.getItem('panel.pluginSort') === 'name' ? 'name' : 'type',
    settingsReady: false,
    settingsFilter: new URLSearchParams(location.search).get('module') || 'all',
    page: ['plugins', 'settings'].includes(initialNavigationRequest.page) ? initialNavigationRequest.page : 'projects',
    dashboardScroll: 0,
    fieldErrors: {},
    queuedEmbed: null,
    /** The Embed choice being saved ({ projectId, platform }): its pill spins and takes no other press until it is saved. */
    embedSaving: null,
  };
}
