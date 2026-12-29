// Apps page script: plugin-manager. The controller of the Plugins and Settings pages: it loads the plugin inventory, saves
// what a person changes and publishes what each page draws; the pages themselves are React (features/plugins/plugins-page.tsx,
// features/settings/settings-page.tsx).
import { ApiError } from '../../shared/panel-api-error.js';
import { openFloating, setPageIdentity } from '../../design-system/design-system.js';
import { menuKeyboard } from '../shell/navigation.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { installShortcutCapture } from '../../shared/shortcut-ui.ts';
import { pageLoading } from '../shell/page-loading.js';
import { choiceDependencies, configControlValue, configDisabled, configValue, hasPluginSettings, isAgentsPlugin, managerName, managerType, runtimeSettingShown, settingsFilters, shownConfigFields } from '../../shared/models/plugin-model.ts';
import { pluginConfigDrafts, notifyPluginUi, settingsSaving, SETTINGS_SAVING_DELAY_MS } from './plugin-ui.ts';
import { isAiStorage, readAgentsWorkspace, setAgentsStorageView, setAgentsTab } from './agents/storage-picker.ts';
import { mergePluginAvailability } from './plugin-availability.ts';
import { rememberPluginSettings, savedPluginSettings } from './settings-snapshot.ts';
import { extensionAnswered, extensionGap } from '../../shared/extension-availability.js';
import { mountPluginsPage, showPluginDetail, showPluginList, showPluginSortMenu } from './plugins-page.tsx';
import { mountSettingsPage, showSettingsContent, showSettingsFilters } from '../settings/settings-page.tsx';
import { $, projectUrl, state } from '../apps/core.js';
import { action, api, ask } from '../apps/api.js';
import { loadHost, loadPlugins, loadProjects, syncEmptyProjectUi } from '../apps/loading.js';
import { loadNavigation, progressKind, renderPanelNavigation, renderProgressDialog, showProgressDialog } from '../apps/header.js';
import { openWithStatus, refreshPackageSetup } from '../apps/detail.js';
import { closeMenu } from '../apps/menus.js';
import { syncPluginServicesToast } from '../apps/live-events.js';
import { focusIn, giveFocusBack } from '../apps/run-params.js';
import { renderProjects } from '../apps/projects-list.js';
import { renderDetail } from '../apps/workflow.js';

/** Plugin settings saved a moment ago: the Settings page shows "saved" until its timer ends. */
const pluginSettingsTimers = new Map();

/** Running Install, Sign in and Sign out jobs by publisher name, so their button shows busy until the job ends. */
const publisherJobs = new Map();

/**
 * Options of plugin-supplied `choice` fields, per plugin, field and the values of the fields it depends on. The
 * plugin lists them (for example from a signed-in account); a new inventory (plugins-changed) asks again.
 */
const configChoiceCache = new Map();

/** Choice fields whose dependency the person changed: once their options reload, a value no longer offered is cleared. */
const configChoiceResets = new Set();


async function importPluginSample(plugin, sample) {
  let imported = null;
  const name = await ask({
    title: 'Import sample project',
    message: `Create an editable copy of ${sample.name} in the PLUGINS project section.`,
    input: { label: 'Project name', hint: 'Letters, digits, spaces, and dashes.', value: sample.name },
    ok: 'Import',
    cancel: 'Cancel',
    validate: async (value) => {
      if (!value) return 'Enter a project name.';
      const folder = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/g, '');
      if (!folder) return 'Use at least one letter or digit.';
      try {
        imported = await api('POST', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/samples/${encodeURIComponent(sample.id)}/import`, {
          folder, name: value.trim(),
        });
        return '';
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        return /already exists/i.test(error.message) ? 'A project with this name already exists.' : error.message;
      }
    },
  });
  if (!name || !imported) return;
  state.view = 'projects';
  state.search = null;
  state.selected = imported.id;
  localStorage.setItem('panel.view', state.view);
  localStorage.setItem('panel.selected', imported.id);
  await loadProjects();
  await showPage('projects');
}


/**
 * Installs one checklist step (its license already accepted in the checklist) as a setup job in the progress dialog.
 * Resolves with fresh status once the job ended and its progress dialog was closed.
 */
export async function installPackageStep(p, step, accepted = false) {
  if (step.termsUrl && !accepted) return null;  // the checklist's license box gates Install
  // The progress dialog opens at once; the server's admission checks take a moment before the job exists.
  showProgressDialog('setup', null);
  let job;
  try { job = await api('POST', `${projectUrl(p.id)}/package-setup`, { acceptTerms: !!step.termsUrl && accepted, step: step.id }); }
  catch (error) {
    state.progressError = error.message; renderProgressDialog();
    while ($('#job-progress').open) await new Promise(resolve => setTimeout(resolve, 300));
    return refreshPackageSetup(p);
  }
  state.jobs.set(job.id, { ...state.jobs.get(job.id), ...job, lines: job.lines?.length ? job.lines : state.jobs.get(job.id)?.lines ?? [] });
  // Closed while starting: the job still runs and the checklist returns when it ends (its progress stays in Jobs).
  if ($('#job-progress').open && progressKind === 'setup' && state.progressJobId === null) { state.progressJobId = job.id; renderProgressDialog(); }
  const settled = () => ['done', 'failed', 'cancelled'].includes(state.jobs.get(job.id)?.state);
  while (!settled() || $('#job-progress').open) await new Promise(resolve => setTimeout(resolve, 300));
  return refreshPackageSetup(p);
}

/** Plugins page with the plugin that provides this packager selected. */
export async function openPackagerSettings(packager) {
  await loadManagedPlugins();
  const plugin = state.managedPlugins.find(item => item.packager && (item.name === packager || item.id.endsWith(`platform-${packager}`)));
  if (plugin) { state.managedId = plugin.id; localStorage.setItem('panel.managedPlugin', plugin.id); }
  await showPage('plugins');
}

/** A link to AI Settings can select a view without changing any saved app or plugin setting. */
async function applyAgentsLink() {
  const url = new URL(location.href);
  if (url.pathname !== '/plugins/' || url.searchParams.get('plugin') !== 'bundled:agents') return;
  const plugin = state.managedPlugins.find(isAgentsPlugin);
  if (!plugin) return;
  const storage = url.searchParams.get('storage');
  if (isAiStorage(storage)) {
    const workspace = await readAgentsWorkspace();
    setAgentsStorageView(workspace, plugin.key, storage);
    setAgentsTab(workspace, plugin.key, 'settings');
  }
  state.managedId = plugin.id;
  localStorage.setItem('panel.managedPlugin', plugin.id);
  url.searchParams.delete('plugin'); url.searchParams.delete('storage');
  history.replaceState(history.state, '', url.href);
}

let inventoryRevision = 0, refreshingInventory = false, probingInventory = false, inventoryPoll;
const pluginPaused = plugin => plugin?.availability?.state === 'unavailable' || !!(plugin && extensionGap(plugin.key));
function rememberInventory(inventory, workspace) {
  const previous = new Map(state.managedPlugins.map(plugin => [plugin.id, plugin]));
  state.managedPlugins = inventory.plugins.map(plugin => {
    const before = previous.get(plugin.id);
    if (before?.availability?.state === 'unavailable' && plugin.availability?.state === 'ready') extensionAnswered(plugin.key);
    if (plugin.availability?.state === 'unavailable') {
      const merged = mergePluginAvailability(plugin, before);
      if (merged.hasKnownContent) return { ...merged, settingsFromSnapshot: before?.settingsFromSnapshot, settingsWereShown: hasPluginSettings(before) };
      return savedPluginSettings(workspace, merged) ?? merged;
    }
    if (!plugin.problem && !pluginPaused(plugin)) rememberPluginSettings(workspace, plugin);
    return mergePluginAvailability(plugin, before);
  });
  state.pluginServices = inventory.services ?? null;
  if (!state.managedPlugins.some(p => p.id === state.managedId)) state.managedId = state.managedPlugins[0]?.id ?? null;
  if (state.managedId) localStorage.setItem('panel.managedPlugin', state.managedId);
  else localStorage.removeItem('panel.managedPlugin');
}

/** The workspace's shared data folder name for packaged apps, as the panel last answered. */
let appDataFolder = 'Apps';

export async function loadManagedPlugins(afterDiscovery = false) {
  const read = ++inventoryRevision;
  refreshingInventory = true;
  try {
    const [inventory, workspace] = await Promise.all([api('GET', afterDiscovery ? '/api/plugins/manage?afterDiscovery=1' : '/api/plugins/manage'), readAgentsWorkspace()]);
    if (read !== inventoryRevision) return;
    // Not part of the inventory read: a held plugin scan must not hold this setting, nor the setting the inventory.
    void api('GET', '/api/app-data-folder').then(saved => {
      if (saved.folder === appDataFolder) return;
      appDataFolder = saved.folder;
      // The field is filled in place: a Settings re-render here would drop open tooltips and focus other tests and people rely on.
      const field = document.querySelector('#panel-app-data [name="appDataFolder"]');
      if (field && document.activeElement !== field) field.value = appDataFolder;
    }, () => {});
    const previous = state.managedPlugins.find(p => p.id === state.managedId);
    // A real reload of values may follow a sign-in or a saved destination; readiness updates alone don't reset the form.
    configChoiceCache.clear();
    rememberInventory(inventory, workspace);
    const current = state.managedPlugins.find(p => p.id === state.managedId);
    if (state.page === 'plugins') renderManagedPlugins(!(previous && current?.id === previous.id && (pluginPaused(current) || pluginPaused(previous))));
    else if (state.page === 'settings') renderGlobalSettings();
  } finally { if (read === inventoryRevision) refreshingInventory = false; }
}

/** A service can recover without a catalog event. Do not remount controls or re-request choices on every readiness read. */
async function probePluginInventory() {
  if (state.page !== 'plugins' || refreshingInventory || probingInventory || !state.managedPlugins.some(plugin => plugin.availability)) return;
  const read = inventoryRevision;
  probingInventory = true;
  try {
    const response = await fetch('/api/plugins/manage', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!response.ok) return;
    const [inventory, workspace] = await Promise.all([response.json(), readAgentsWorkspace()]);
    if (state.page !== 'plugins' || read !== inventoryRevision) return;
    const status = plugins => JSON.stringify(plugins.map(({ id, availability }) => [id, availability]));
    if (status(inventory.plugins) === status(state.managedPlugins)) return;
    const selected = state.managedId;
    rememberInventory(inventory, workspace);
    renderManagedPlugins(selected !== state.managedId);
  } catch { /* The panel connection layer handles whole-panel transport gaps. */ }
  finally { probingInventory = false; }
}



// ---- what the pages draw --------------------------------------------------------------------

/** What the components read while drawing: options a plugin lists for its choice fields, and the publisher jobs running. */
const pluginContext = {
  choice: (plugin, setting) => configChoiceCache.get(choiceKey(plugin, setting)),
  busy: (publisher) => publisherBusy(publisher),
};

const choiceKey = (plugin, setting) => `${plugin.id}\0${setting.key}\0${JSON.stringify(choiceDependencies(plugin, setting, pluginConfigDrafts.get(plugin.id)))}`;

/**
 * Asks each shown choice field's plugin for its options once per set of dependency values; the page draws "Loading…"
 * until the answer arrives and draws again then. A field waiting for its dependency, or of a disabled plugin, asks nothing.
 */
function prepareChoices(plugins) {
  for (const plugin of plugins) for (const setting of shownConfigFields(plugin)) {
    if (setting.type !== 'choice') continue;
    const draft = pluginConfigDrafts.get(plugin.id), dependencies = choiceDependencies(plugin, setting, draft);
    const missing = (setting.dependsOn ?? []).map((key) => plugin.config.find((item) => item.key === key)).some((item) => item && !dependencies[item.key]);
    const cacheKey = choiceKey(plugin, setting);
    if (missing || configDisabled(plugin) || configChoiceCache.has(cacheKey)) continue;
    configChoiceCache.set(cacheKey, { loading: true, options: [], problem: '' });
    void loadConfigChoices(plugin, setting, dependencies, cacheKey);
  }
}

async function loadConfigChoices(plugin, setting, dependencies, cacheKey) {
  let result;
  try { result = await api('POST', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config/choices`, { key: setting.key, values: dependencies }); }
  catch (error) { result = { options: [], problem: error.message }; }
  configChoiceCache.set(cacheKey, { loading: false, options: Array.isArray(result?.options) ? result.options : [], problem: result?.problem ?? '' });
  const resetKey = `${plugin.id}\0${setting.key}`;
  if (configChoiceResets.has(resetKey) && JSON.stringify(choiceDependencies(plugin, setting, pluginConfigDrafts.get(plugin.id))) === JSON.stringify(dependencies)) {
    configChoiceResets.delete(resetKey);
    const value = configValue(plugin, setting.key, pluginConfigDrafts.get(plugin.id));
    if (value && !configChoiceCache.get(cacheKey).options.some((option) => option.value === value)) {
      pluginConfigDrafts.set(plugin.id, { ...pluginConfigDrafts.get(plugin.id), [setting.key]: '' });
      notifyPluginUi();
    }
  }
  if (['settings', 'plugins'].includes(state.page)) renderSettingsViews();
}

const dismissPluginSort = () => { closeMenu(); $('#plugin-sort').focus(); };

function openPluginSortMenu(button) {
  if (!pluginSortMenu.hidden) return closeMenu();
  closeMenu();
  button.setAttribute('aria-expanded', 'true');
  openFloating(pluginSortMenu, { anchor: button, align: 'end', focus: false });
  pluginSortMenu.querySelector('[aria-checked="true"]').focus();
}

function selectPlugin(id) {
  state.managedId = id;
  localStorage.setItem('panel.managedPlugin', state.managedId);
  renderManagedPlugins();
}

function renderPluginList() {
  showPluginList({ plugins: state.managedPlugins, selected: state.managedId, sort: state.pluginSort, onSelect: selectPlugin, onSortMenu: openPluginSortMenu });
  $('#plugin-details').hidden = !state.managedPlugins.length;
  showPluginSortMenu({ sort: state.pluginSort });
}

/** The reaction to each control of a plugin's detail; the controls are drawn by the Plugins page's components. */
function detailActions(p) {
  return {
    openFolder: (button) => action(() => openWithStatus(button, () => api('POST', `/api/plugins/manage/${encodeURIComponent(p.id)}/open-folder`)))(),
    // Same switch behaviour as every plugin toggle: the page shows the confirmed state after it reloads; a failure puts
    // the switch back and reports why.
    reportError: (error) => toast({ title: managerName(p), message: error.message, tone: 'err' }),
    setEnabled: (next) => whilePluginSaving(p.id, async () => {
      await api('PUT', `/api/plugins/manage/${encodeURIComponent(p.id)}`, { enabled: next });
      await loadHost();
      await loadProjects();
      await loadManagedPlugins();
    }),
    changeSource: action(async (event) => {
      event.preventDefault();
      if (pluginPaused(state.managedPlugins.find(plugin => plugin.id === p.id))) return;
      const form = event.currentTarget, origin = new FormData(form).get('origin');
      form.querySelector('button[type="submit"]').disabled = true;
      try {
        await api('PUT', `/api/plugins/manage/${encodeURIComponent(p.id)}/origin`, { origin, revision: p.sourceRevision });
        state.managedId = `${origin}:${p.logicalId}`;
        state.packageSetup.clear(); state.packageSetupChecks.clear(); state.publicationOverrides.clear(); state.releaseOverrides.clear(); state.releaseSelection.clear();
        await Promise.all([loadManagedPlugins(), loadPlugins(), loadNavigation(), loadProjects()]);
      } finally { if (form.isConnected) form.querySelector('button[type="submit"]').disabled = false; }
    }),
    importSample: (sample) => { if (!pluginPaused(state.managedPlugins.find(plugin => plugin.id === p.id))) return action(() => importPluginSample(p, sample))(); },
    submitConfig: submitPluginConfig,
  };
}

function submitPluginConfig(event, form) {
  event.preventDefault();
  return action(() => whilePluginSaving(form.dataset.pluginConfig, () => savePluginConfig(form)))();
}

function renderManagedPlugins(remount = true) {
  renderPluginList();
  const p = state.managedPlugins.find((item) => item.id === state.managedId);
  if (!p) { showPluginDetail(null); return; }
  const hasSettings = hasPluginSettings(p);
  if (hasSettings && !p.problem && !pluginPaused(p)) prepareChoices([p]);
  showPluginDetail({ plugin: p, ctx: pluginContext, hasSettings, actions: detailActions(p) }, remount);
}

const APPS_GLYPH = '🎛️';

function selectSettingsFilter(id) {
  state.settingsFilter = id;
  const url = new URL(location.href);
  if (state.settingsFilter === 'all') url.searchParams.delete('module');
  else url.searchParams.set('module', state.settingsFilter);
  history.replaceState(null, '', url);
  renderGlobalSettings();
}

function renderGlobalSettings() {
  // Provider scans may finish before the requested settings module/preferences arrive.
  // Do not expose default preferences or discard route intent from an incomplete inventory.
  if (!state.settingsReady) return;
  // A late plugin inventory or a plugin's answer draws the page again, often just after a person chose a Theme or
  // tabbed into a field: focus goes back to that control. Plugins can share field names, so it is looked for again
  // in its own module's section only.
  const content = $('#settings-content');
  const focusedModule = document.activeElement?.closest('#settings-content [data-settings-module]'), focused = focusIn(focusedModule);
  const { plugins, defaultFilter, ids: filters } = settingsFilters(state.managedPlugins);
  const requestedModule = new URLSearchParams(location.search).get('module');
  // Links from other pages may name a plugin by its origin-qualified key; select that plugin's own entry.
  const requestedFilter = requestedModule && !filters.has(requestedModule) ? plugins.find((plugin) => plugin.key === requestedModule)?.id ?? requestedModule : requestedModule;
  // Route intent wins: the plain menu destination always opens All, not the last sidebar module.
  state.settingsFilter = requestedFilter && filters.has(requestedFilter) ? requestedFilter : defaultFilter;
  if (requestedFilter && !filters.has(requestedFilter)) {
    const url = new URL(location.href);
    url.searchParams.delete('module');
    history.replaceState(null, '', url);
  }
  const rows = [
    ...(plugins.length ? [{ id: 'all', name: 'All', meta: 'settings', icon: { symbol: '⚙️' } }] : []),
    { id: 'control-panel', name: 'Apps', meta: 'core', icon: { symbol: APPS_GLYPH, detailed: true } },
    ...plugins.map((plugin) => ({ id: plugin.id, name: managerName(plugin), meta: managerType(plugin), icon: { plugin }, enabled: plugin.enabled, custom: plugin.origin !== 'bundled' })),
  ];
  showSettingsFilters({ rows, selected: state.settingsFilter, onSelect: selectSettingsFilter });
  const shownPlugins = state.settingsFilter === 'all' ? plugins : plugins.filter((plugin) => plugin.id === state.settingsFilter);
  prepareChoices(shownPlugins);
  showSettingsContent({ filter: state.settingsFilter, plugins: shownPlugins, theme: window.xrbTheme.get(), appDataFolder, ctx: pluginContext, onConfigSubmit: submitPluginConfig });
  const redrawnModule = focused && content.querySelector(`[data-settings-module="${CSS.escape(focusedModule.dataset.settingsModule)}"]`);
  if (redrawnModule) giveFocusBack(redrawnModule, focused);
}

/** Plugin settings live on both Settings and Plugins: redraw whichever page is open. */
export function renderSettingsViews() { if (state.page === 'plugins') renderManagedPlugins(); else renderGlobalSettings(); }


function publisherBusy(name) {
  if (!name) return null;
  for (const [id, entry] of publisherJobs) {
    const job = typeof state === 'undefined' ? null : state.jobs?.get(id);
    if (job && !['queued', 'running'].includes(job.state)) { publisherJobs.delete(id); continue; }
    if (entry.publisher === name) return entry.action;
  }
  return null;
}

export const PUBLISHER_JOB_TEXT = {
  'sign-in': { running: 'Signing in', done: 'Signed in', failed: 'Sign-in failed', message: 'Finish the sign-in in the browser window that opened.', success: 'You are signed in. Choose where apps are published below.' },
  'sign-out': { running: 'Signing out', done: 'Signed out', failed: 'Sign-out failed', message: 'Signing out on this computer…', success: 'You are signed out on this computer.' },
  'setup': { running: 'Installing', done: 'Installed', failed: 'Install failed', message: 'Installing the prerequisite…', success: 'The prerequisite is installed.' },
};

/** Install, Sign in or Sign out from a plugin's Settings: a job in the shared progress dialog; the page reloads with its result. */
async function runPublisherAction(pluginId, kind, publisher, button = null) {
  if (!PUBLISHER_JOB_TEXT[kind] || !publisher || pluginPaused(state.managedPlugins.find(p => p.id === pluginId))) return;
  if (button) button.disabled = true;
  try {
    const job = await api('POST', `/api/plugins/manage/${encodeURIComponent(pluginId)}/publishers/${encodeURIComponent(publisher)}/${kind}`, {});
    publisherJobs.set(job.id, { publisher, action: kind });
    // A setup step that is not an installation (for example "Enable website hosting") names itself.
    const label = kind === 'setup' ? button?.textContent.trim() : null;
    const words = label && label !== 'Install' ? { running: label, done: 'Done', failed: `${label} failed`, message: `${label}…`, success: 'Done. You can publish here now.' } : PUBLISHER_JOB_TEXT[kind];
    state.progressPublisher = { ...words, retry: () => runPublisherAction(pluginId, kind, publisher, null) };
    showProgressDialog('publisher', job);
    renderSettingsViews();
  } finally { if (button?.isConnected) button.disabled = false; }
}



/** Remembers typed configuration so a switch change or redraw keeps it. */
function rememberConfigDraft(event) {
  const owner = event.target.form?.dataset?.pluginConfig;
  const plugin = owner && state.managedPlugins.find((candidate) => candidate.id === owner);
  const setting = plugin?.config?.find((item) => item.key === event.target.name);
  if (setting) { pluginConfigDrafts.set(plugin.id, { ...pluginConfigDrafts.get(plugin.id), [setting.key]: configControlValue(setting, event.target) }); notifyPluginUi(); }
  // A committed change of a field another choice depends on reloads that choice's options.
  const dependents = event.type === 'change' && setting ? plugin.config.filter((item) => item.type === 'choice' && item.dependsOn?.includes(setting.key)) : [];
  if (dependents.length) {
    for (const item of dependents) configChoiceResets.add(`${plugin.id}\0${item.key}`);
    renderSettingsViews();
  }
}



async function savePluginConfig(form) {
  const plugin = state.managedPlugins.find((candidate) => candidate.id === form.dataset.pluginConfig);
  const group = form.dataset.configGroup ?? '';
  const fields = plugin ? shownConfigFields(plugin).filter((setting) => (setting.shownWhen ?? '') === group) : [];
  if (!fields.length || pluginPaused(plugin)) return;
  // Hidden destinations keep their stored values: only shown fields are sent.
  const values = Object.fromEntries(fields.map((setting) => [setting.key, configControlValue(setting, form.elements.namedItem(setting.key))]));
  const status = document.getElementById(`plugin-settings-status-${plugin.id}`);
  const showError = (formId, message) => { const box = document.getElementById(`${formId}-error`); if (box) { box.textContent = message; box.hidden = !message; } };
  const controls = () => [...form.elements];
  showError(form.id, '');
  controls().forEach((control) => { control.disabled = true; });
  try {
    const saved = await api('PUT', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config`, { values, revision: plugin.configRevision });
    plugin.configValues = saved.values; plugin.configRevision = saved.revision;
    const draft = { ...pluginConfigDrafts.get(plugin.id) };
    for (const [key, value] of Object.entries(values)) if (draft[key] === value) delete draft[key];
    if (Object.keys(draft).length) pluginConfigDrafts.set(plugin.id, draft); else pluginConfigDrafts.delete(plugin.id);
    notifyPluginUi();
    if (status) { status.hidden = false; status.className = 'state ok'; status.textContent = 'saved'; }
    // Services refreshed: the destination's ready/not configured chip may have changed.
    await loadManagedPlugins().catch(() => {});
    renderSettingsViews();
    await loadProjects().catch(() => {});
  } catch (error) {
    if (!(error instanceof ApiError) || ![400, 409].includes(error.status)) throw error;
    if (error.status === 409 && (error.data?.details?.stale === 'config' || error.data?.details?.saved)) {
      // Show what is on disk now; never overwrite another editor's change.
      const current = await api('GET', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config`);
      plugin.configValues = current.values; plugin.configRevision = current.revision;
      pluginConfigDrafts.delete(plugin.id);
      renderSettingsViews();
      showError(form.id, error.message);
      return;
    }
    showError(form.id, error.message);
  } finally {
    if (form.isConnected) controls().forEach((control) => { control.disabled = configDisabled(plugin); });
  }
}


/**
 * A plugin change that the panel applies with a delay (settings, configuration, enabling) shows a spinner at the right
 * end of that plugin's settings heading, on the Plugins and the Settings page alike. Quick changes show none.
 */

async function whilePluginSaving(id, work) {
  let shown = false;
  const timer = setTimeout(() => { shown = true; settingsSaving.set(id, (settingsSaving.get(id) ?? 0) + 1); notifyPluginUi(); }, SETTINGS_SAVING_DELAY_MS);
  try { return await work(); }
  finally {
    clearTimeout(timer);
    if (shown) { const left = settingsSaving.get(id) - 1; if (left > 0) settingsSaving.set(id, left); else settingsSaving.delete(id); notifyPluginUi(); }
  }
}



async function savePluginSettings(form) {
  const plugin = state.managedPlugins.find((candidate) => candidate.id === form.dataset.pluginSettings);
  const scope = form.dataset.settingsScope;
  const fields = scope === 'panelSettings' ? plugin?.panelSettings : plugin?.settings;
  if (!plugin || pluginPaused(plugin) || !fields || !['settings', 'panelSettings'].includes(scope)) return;
  const current = (scope === 'panelSettings' ? plugin.panelValues : plugin.values) ?? {};
  const values = Object.fromEntries(fields.flatMap((setting) => {
    const input = form.elements.namedItem(setting.key);
    // The request replaces the runtime settings object; absent controls must not erase saved values.
    if (!input) return Object.hasOwn(current, setting.key) ? [[setting.key, current[setting.key]]] : [];
    return [[setting.key, setting.type === 'boolean' ? input.checked : setting.type === 'number' ? Number(input.value) : input.value]];
  }));
  form.querySelectorAll('input[name],button').forEach((control) => { if (!control.form || control.form === form) control.disabled = true; });
  // The Plugins page's settings card has no status label (Settings has one): save there all the same, without it.
  const statusId = `plugin-settings-status-${plugin.id}`, timerKey = plugin.id;
  let status = document.getElementById(statusId) ?? document.createElement('span');
  clearTimeout(pluginSettingsTimers.get(timerKey));
  status.hidden = true;
  status.textContent = '';
  try {
    await api('PUT', `/api/plugins/manage/${encodeURIComponent(plugin.id)}`, { [scope]: values });
    clearTimeout(pluginSettingsTimers.get(timerKey));
    if (scope === 'panelSettings') plugin.panelValues = values;
    else {
      plugin.values = values;
      if (plugin.config?.some((setting) => setting.shownWhen)) {
        // A destination opened or closed: reload its ready/not configured state and redraw (drafts are kept).
        await loadManagedPlugins().catch(() => {});
        renderSettingsViews();
        return;
      }
      if (fields.some(setting => runtimeSettingShown(setting, current) !== runtimeSettingShown(setting, values))) {
        renderSettingsViews();
        status = document.getElementById(statusId) ?? status;
      }
    }
    status.hidden = false;
    status.className = 'state ok';
    status.textContent = 'saved';
    pluginSettingsTimers.set(timerKey, setTimeout(() => {
      status.hidden = true;
      status.textContent = '';
      pluginSettingsTimers.delete(timerKey);
    }, 2500));
  } catch (error) {
    clearTimeout(pluginSettingsTimers.get(timerKey));
    status.hidden = false;
    status.className = 'state err';
    status.textContent = 'save failed';
    throw error;
  } finally {
    form.querySelectorAll('input[name],button').forEach((control) => { if (!control.form || control.form === form) control.disabled = false; });
  }
}


export async function showPage(page) {
  return pageLoading.track(async () => {
  closeMenu();
  if (page === 'plugins') {
    state.dashboardScroll = scrollY;
    await loadManagedPlugins();
    await applyAgentsLink();
  } else if (page === 'settings') {
    await loadManagedPlugins();
    state.settingsReady = true;
  }
  state.page = page;
  clearInterval(inventoryPoll);
  if (page === 'plugins') inventoryPoll = setInterval(probePluginInventory, 2_000);
  $('#dashboard').hidden = page !== 'projects';
  $('#plugins-manager').hidden = page !== 'plugins';
  $('#global-settings').hidden = page !== 'settings';
  document.body.classList.toggle('plugins-page', page === 'plugins');
  document.body.classList.toggle('settings-page', page === 'settings');
  const plugins = page === 'plugins', settings = page === 'settings';
  const title = plugins ? 'Plugins' : settings ? 'Settings' : 'Apps';
  $('#panel-menu-button').textContent = title;
  syncPanelIdentity();
  renderPanelNavigation();
  if (page === 'plugins') { syncPluginServicesToast(state.pluginServices); renderManagedPlugins(); scrollTo(0, 0); }
  else if (page === 'settings') { renderGlobalSettings(); scrollTo(0, 0); }
  else {
    renderProjects(); renderDetail(true); syncEmptyProjectUi();
    scrollTo(0, state.dashboardScroll);
  }
  });
}


function syncPanelIdentity() {
  const plugins = state.page === 'plugins';
  const glyphs = getComputedStyle(document.documentElement);
  const tint = glyphs.getPropertyValue('--ds-glyph-filter').trim();
  const detailTint = glyphs.getPropertyValue('--ds-glyph-detail-filter').trim();
  if (state.page === 'settings') setPageIdentity('Settings', '⚙️', tint);
  else setPageIdentity(plugins ? 'Plugins' : 'Apps', plugins ? '🧩' : APPS_GLYPH, plugins ? tint : detailTint);
}


/** Saves the shared data folder name; a name the panel refuses is named in a toast and the field goes back to the saved one. */
async function saveAppDataFolder(input) {
  try {
    appDataFolder = (await api('PUT', '/api/app-data-folder', { folder: input.value })).folder;
    input.value = appDataFolder;
  } catch (error) {
    toast({ title: 'Shared data folder', message: error.message, tone: 'err' });
    input.value = appDataFolder;
  }
}

/** Plugin settings changed on the Plugins or the Settings page: switches and dropdowns save at once, and Theme applies. */
async function onSettingsChange(event) {
  const form = event.target.closest?.('form[data-plugin-settings]');
  if (form && event.target.form === form) return whilePluginSaving(form.dataset.pluginSettings, () => savePluginSettings(form));  // not a configuration field inside a destination row
  // A committed configuration field saves at once through its group's form, so the spinner and errors match a Save.
  const config = event.target.form?.dataset?.configGroup !== undefined ? event.target.form : null;
  if (config) return config.requestSubmit();
  if (event.target.closest?.('#panel-app-data')) return saveAppDataFolder(event.target);
  if (event.target.closest?.('#panel-appearance')) window.xrbTheme.set(event.target.closest('form').elements.namedItem('theme').value);
}

export let pluginSortMenu;

export function init() {

pluginSortMenu = $('#plugin-sort-menu');

mountPluginsPage({ nav: $('#plugin-nav'), detail: $('#plugin-detail'), sortMenu: pluginSortMenu });
mountSettingsPage({ nav: $('#settings-nav'), content: $('#settings-content') });

pluginSortMenu.addEventListener('keydown', event => {
  if (event.key === 'Tab') dismissPluginSort();
  else menuKeyboard(event, pluginSortMenu, dismissPluginSort);
});

pluginSortMenu.addEventListener('click', event => {
  const sort = event.target.closest('[data-sort]')?.dataset.sort;
  if (!sort) return;
  dismissPluginSort();
  if (state.pluginSort === sort) return;
  state.pluginSort = sort;
  localStorage.setItem('panel.pluginSort', sort);
  renderPluginList(); // Keep the selected plugin and any unsaved fields in its detail pane intact.
});

for (const host of [$('#plugin-detail'), $('#settings-content')]) {
  host.addEventListener('change', (event) => void action(onSettingsChange)(event));
  host.addEventListener('input', rememberConfigDraft);
  host.addEventListener('change', rememberConfigDraft);
}

installShortcutCapture(document);

document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-publisher-action]');
  // Settings cards name their plugin; the Plugins page shows one plugin, the selected one.
  const owner = button?.closest('[data-settings-owner]')?.dataset.settingsOwner ?? state.managedId;
  if (button && !button.disabled && owner) action(() => runPublisherAction(owner, button.dataset.publisherAction, button.dataset.publisher, button))();
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncPanelIdentity);

window.addEventListener('ds-theme-change', () => {
  syncPanelIdentity();
  const input = $('#panel-appearance [name="theme"]');
  if (input) input.value = window.xrbTheme.get();
});
}
