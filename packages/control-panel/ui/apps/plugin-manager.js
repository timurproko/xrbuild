// Apps page script: plugin-manager.
import { ApiError } from '../panel-api-error.js';
import { iconSvg, openFloating, renderField, setPageIdentity } from '../design-system.js';
import { menuKeyboard } from '../navigation.js';
import { sidebarEmpty, sidebarItem, sidebarList, sidebarSection } from '../sidebar-list.js';
import { pendingSwitch } from '../pending-switch.js';
import { toast } from '../toast.js';
import { installShortcutCapture } from '../shortcut.js';
import { publisherAccessExplains, publisherAccessHtml } from '../publisher-account.js';
import { pageLoading } from '../page-loading.js';
import { shared } from './core.js';
import { $, esc, projectUrl, state } from './core.js';
import { action, api, ask } from './api.js';
import { loadHost, loadPlugins, loadProjects, syncEmptyProjectUi } from './loading.js';
import { loadNavigation, progressKind, renderPanelNavigation, renderProgressDialog, showProgressDialog } from './header.js';
import { field, openWithStatus, refreshPackageSetup } from './detail.js';
import { closeMenu } from './menus.js';
import { syncPluginServicesToast } from './live-events.js';
import { focusIn, giveFocusBack } from './run-params.js';
import { renderProjects } from './projects-list.js';
import { renderDetail } from './workflow.js';



// ---- plugin manager -----------------------------------------------------------------------

const pluginGlyph = '<span class="plugin-symbol" aria-hidden="true"><span class="plugin-symbol-emoji plugin-symbol-tinted">🧩</span></span>';

export const managerIcon = (p) => p.icon ? `<img src="${esc(p.icon)}" alt="">` : p.glyph ? `<span class="plugin-symbol" aria-hidden="true"><span class="plugin-symbol-emoji plugin-symbol-tinted">${esc(p.glyph)}</span></span>` : pluginGlyph;

const titleCasePluginName = (value) => String(value).replace(/^publisher-/, '').split(/[-_\s]+/).filter(Boolean).map((word) => word.toLowerCase() === 'webxr' ? 'WebXR' : word[0].toUpperCase() + word.slice(1)).join(' ');

const managerName = (p) => p.title || titleCasePluginName(p.packager && p.name === p.id ? p.id.replace(/^platform-/, '') : p.name);

const managerType = (p) => p.type || [...new Set([...p.providers.map((v) => v.role), ...(p.packager ? ['platform'] : [])])].join(', ') || 'plugin';

const pluginOriginLabels = { bundled: 'embedded', workspace: 'custom' };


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
    shared.progressError = error.message; renderProgressDialog();
    while ($('#job-progress').open) await new Promise(resolve => setTimeout(resolve, 300));
    return refreshPackageSetup(p);
  }
  state.jobs.set(job.id, { ...state.jobs.get(job.id), ...job, lines: job.lines?.length ? job.lines : state.jobs.get(job.id)?.lines ?? [] });
  // Closed while starting: the job still runs and the checklist returns when it ends (its progress stays in Jobs).
  if ($('#job-progress').open && progressKind === 'setup' && shared.progressJobId === null) { shared.progressJobId = job.id; renderProgressDialog(); }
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

export async function loadManagedPlugins(afterDiscovery = false) {
  const inventory = await api('GET', afterDiscovery ? '/api/plugins/manage?afterDiscovery=1' : '/api/plugins/manage');
  // A new inventory may follow a sign-in or a saved destination: plugin-supplied options are asked again.
  configChoiceCache.clear();
  state.managedPlugins = inventory.plugins;
  state.pluginServices = inventory.services ?? null;
  if (!state.managedPlugins.some((p) => p.id === state.managedId)) state.managedId = state.managedPlugins[0]?.id ?? null;
  if (state.managedId) localStorage.setItem('panel.managedPlugin', state.managedId);
  else localStorage.removeItem('panel.managedPlugin');
  if (state.page === 'plugins') renderManagedPlugins();
  else if (state.page === 'settings') renderGlobalSettings();
}


/** The badge-worthy issue of a plugin, if any: invalid metadata outranks a missing native build. */
function pluginIssue(p) {
  const buildProblem = !p.built && /native build/i.test(p.problem ?? '');
  if (p.problem && !buildProblem) return { tone: 'err', label: p.selected === false ? 'source not selected' : 'invalid' };
  if (!p.built) return { tone: 'rebuild', label: 'not compiled' };
  return null;
}


/** Plugins grouped by where they come from, like the Apps list: Core (shipped with XR Build), then Custom. */
function pluginSections(plugins) {
  const groups = [{ name: 'Core', items: plugins.filter(p => p.origin === 'bundled') }, { name: 'Custom', items: plugins.filter(p => p.origin !== 'bundled') }];
  return groups.filter(group => group.items.length);
}

const dismissPluginSort = () => { closeMenu(); pluginSortButton.focus(); };


function renderPluginList() {
  const nav = $('#plugin-nav'), list = nav.querySelector('.nav-list');
  const scroll = list?.scrollTop ?? 0;
  const compare = (a, b) => (state.pluginSort === 'type' && managerType(a).localeCompare(managerType(b)))
    || managerName(a).localeCompare(managerName(b));
  const row = (p) => {
    const issue = pluginIssue(p);
    const pill = issue ? `<span class="pill"><span class="run-dot plugin-issue ${issue.tone}" data-tooltip="${esc(issue.label)}" aria-label="${esc(issue.label)}"></span></span>` : '';
    return sidebarItem(`<span class="stripe"></span>${managerIcon(p)}<span class="text"><span class="name">${esc(managerName(p))}</span><span class="meta">${esc(managerType(p))}</span></span>${pill}`, {
      details: true, class: `proj ${p.id === state.managedId ? 'selected' : ''} ${p.enabled ? '' : 'plugin-disabled'}`,
      'data-plugin': p.id, 'aria-current': p.id === state.managedId, 'aria-label': p.enabled ? null : `${managerName(p)}, disabled`,
    });
  };
  const empty = !state.managedPlugins.length;
  $('#plugin-details').hidden = empty;
  list?.remove();
  nav.insertAdjacentHTML('beforeend', sidebarList(empty ? sidebarEmpty('No plugins installed yet.') : pluginSections(state.managedPlugins).map(({ name, items }) =>
    sidebarSection(items.sort(compare).map(row).join(''), { heading: name })).join('')));
  nav.querySelector('.nav-list').scrollTop = scroll;
  nav.querySelectorAll('[data-plugin]').forEach((b) => b.addEventListener('click', () => {
    state.managedId = b.dataset.plugin;
    localStorage.setItem('panel.managedPlugin', state.managedId);
    renderManagedPlugins();
  }));
}


function renderManagedPlugins() {
  renderPluginList();
  const p = state.managedPlugins.find((item) => item.id === state.managedId);
  const el = $('#plugin-detail');
  if (!p) { el.innerHTML = ''; return; }
  const samples = p.samples ?? [];
  const servicesProblem = state.pluginServices?.problem;
  const description = p.description || (p.packager ? `Builds packages for ${managerName(p)} apps.` : 'No description provided.');
  const version = p.version || p.providers.find((v) => v.version)?.version;
  // A native build failure is why the plugin needs building, not invalid metadata.
  const buildProblem = !p.built && /native build/i.test(p.problem ?? '') ? p.problem : null;
  const sentenceCase = text => String(text).replace(/^./, c => c.toUpperCase()).replace(/[.]*$/, '.');
  const hasSettings = hasPluginSettings(p);
  syncPluginServicesToast(servicesProblem);
  el.innerHTML = `<div class="card hero plugin-hero-card">
    <div class="hero-top plugin-hero-top"><div class="plugin-hero-icon">${managerIcon(p)}</div>
      <div class="plugin-identity"><h3>${esc(managerName(p))}</h3></div>
      <div class="plugin-hero-links">
        <button type="button" class="xrb-icon-button plugin-hero-folder" id="open-plugin-folder" data-tooltip="Open plugin folder" aria-label="Open plugin folder">${iconSvg('folder')}</button></div>
      <div class="plugin-hero-actions">
        <label class="xrb-switch plugin-toggle-action" title="Disabled plugins remain installed, but cannot run or package apps. Stop running apps and jobs before changing this setting.">
          <input type="checkbox" class="plugin-enable" role="switch" aria-label="Enable ${esc(managerName(p))}" ${p.enabled ? 'checked' : ''} ${p.selected === false ? 'disabled' : ''}><span>${p.enabled ? 'Enabled' : 'Disabled'}</span>
        </label>
        <div class="plugin-roles">
          ${p.built ? '' : `<span class="state rebuild" ${buildProblem ? `data-tooltip="${esc(sentenceCase(buildProblem))}"` : ''}>not compiled</span>`}
          ${p.problem && !buildProblem ? `<span class="state err" data-tooltip="${esc(sentenceCase(p.problem))}">${p.selected === false ? 'source not selected' : 'invalid'}</span>` : ''}
          ${version ? `<span class="state ok">${esc(version)}</span>` : ''}</div>
      </div>
    </div>
  </div>
  ${(p.availableOrigins?.length > 1 || p.selected === false) ? `<form class="card" id="plugin-source-form">
    ${field('Plugin source', 'origin', p.selectedOrigin ?? (p.selected ? p.origin : ''), { options: p.availableOrigins ?? [], optionLabels: pluginOriginLabels, defaultLabel: 'Choose a source', raw: true })}
    <p class="xrb-help">Selects the whole plugin: services, settings, tools and native providers. Stop running apps and jobs first. Changed tool sources still require a panel restart.</p>
    <button type="submit" class="action-button">Use selected source</button>
  </form>` : ''}
  <div class="card"><p class="plugin-description">${esc(description)}</p>
    ${(p.warnings ?? []).map(warning => `<p class="xrb-help" role="status"><span class="state warn">Warning</span> ${esc(warning)}</p>`).join('')}</div>
  ${hasSettings && !p.problem ? pluginSettingsCard(p).replace(/^(\s*<div class="card[^>]*>)/, `$1<div class="settings-owner-heading xrb-card-heading" data-settings-heading="${esc(p.id)}"><h2>Settings</h2>${configDirtyLabel(p)}${settingsSavingSpinner(p.id)}</div>`) : ''}
  ${samples.length ? `<div class="card"><h2>Sample projects</h2><div class="plugin-sample-list">${samples.map((sample) =>
    `<div class="plugin-sample"><div><h3>${esc(sample.name)}</h3>${sample.description ? `<p class="xrb-help">${esc(sample.description)}</p>` : ''}</div>
      <button type="button" class="action-button" data-import-sample="${esc(sample.id)}">Import</button></div>`).join('')}</div></div>` : ''}`;
  el.querySelectorAll('[data-plugin-settings]').forEach((form) => form.addEventListener('change', action((event) => {
    if (event.target.form !== form) return;
    return whilePluginSaving(form.dataset.pluginSettings, () => savePluginSettings(form));
  })));
  el.querySelectorAll('[data-plugin-config]').forEach(bindPluginConfig);
  if (!el.dataset.configDrafts) { el.dataset.configDrafts = '1'; el.addEventListener('input', rememberConfigDraft); el.addEventListener('change', rememberConfigDraft); }
  el.querySelector('#plugin-source-form')?.addEventListener('submit', action(async event => {
    event.preventDefault();
    const form = event.currentTarget, origin = new FormData(form).get('origin');
    form.querySelector('button[type="submit"]').disabled = true;
    try {
      await api('PUT', `/api/plugins/manage/${encodeURIComponent(p.id)}/origin`, { origin, revision: p.sourceRevision });
      state.managedId = `${origin}:${p.logicalId}`;
      state.packageSetup.clear(); state.packageSetupChecks.clear(); state.publicationOverrides.clear(); state.releaseOverrides.clear(); state.releaseSelection.clear();
      await Promise.all([loadManagedPlugins(), loadPlugins(), loadNavigation(), loadProjects()]);
    } finally { if (form.isConnected) form.querySelector('button[type="submit"]').disabled = false; }
  }));
  el.querySelector('#open-plugin-folder').addEventListener('click', action((e) => openWithStatus(e.currentTarget, () => api('POST', `/api/plugins/manage/${encodeURIComponent(p.id)}/open-folder`))));
  el.querySelectorAll('[data-import-sample]').forEach((button) => button.addEventListener('click', action(() => {
    const sample = samples.find((item) => item.id === button.dataset.importSample);
    return sample ? importPluginSample(p, sample) : Promise.resolve();
  })));
  // Same switch behaviour as every plugin toggle: it moves and locks on click, the label follows the request, and the
  // reloaded page shows the confirmed state; a failure puts it back and reports why.
  const enable = el.querySelector('.plugin-enable');
  pendingSwitch(enable, { label: enable.parentElement.querySelector('span'), labels: ['Disabled', 'Enabled'],
    onError: error => toast({ title: managerName(p), message: error.message, tone: 'err' }),
    commit: next => whilePluginSaving(p.id, async () => {
      await api('PUT', `/api/plugins/manage/${encodeURIComponent(p.id)}`, { enabled: next });
      await loadHost();
      await loadProjects();
      await loadManagedPlugins();
    }) });
}


const APPS_GLYPH = '🎛️';

const settingsGlyph = (symbol, detailed = false) => `<span class="plugin-symbol" aria-hidden="true"><span class="plugin-symbol-emoji plugin-symbol-tinted${detailed ? ' xrb-glyph-detail' : ''}">${symbol}</span></span>`;


function pluginSettingControl(setting, value, disabled) {
  const hint = setting.hint ? `<span class="xrb-help">${esc(setting.hint)}</span>` : '';
  if (setting.type === 'boolean') return `<div class="xrb-stack settings-boolean-field"><label class="toggle"><input type="checkbox" name="${esc(setting.key)}" ${value ? 'checked' : ''} ${disabled ? 'disabled' : ''}> ${esc(setting.label)}</label>${hint}</div>`;
  if (setting.type === 'select') {
    const options = setting.options.map((option) => option.value), labels = Object.fromEntries(setting.options.map((option) => [option.value, option.label]));
    // What the last run actually used, right after the dropdown (the plugin reports it, e.g. the loaded library version).
    const after = setting.inUseText ? `<span class="muted settings-in-use" data-setting-in-use>${esc(setting.inUseText)}</span>` : undefined;
    return field(esc(setting.label), setting.key, value, { options, labels, disabled, hint: setting.hint, after });
  }
  const control = `<input ${setting.type === 'shortcut' ? 'data-shortcut inputmode="none" autocomplete="off" placeholder="Press shortcut keys"' : ''} type="${setting.type === 'number' ? 'number' : 'text'}" name="${esc(setting.key)}" value="${esc(value ?? '')}" ${setting.min !== undefined ? `min="${esc(setting.min)}"` : ''} ${setting.max !== undefined ? `max="${esc(setting.max)}"` : ''} ${setting.step !== undefined ? `step="${esc(setting.step)}"` : ''} ${disabled ? 'disabled' : ''}>`;
  return renderField(esc(setting.label), control, { hint: setting.hint });
}


function pluginSettingsForm(plugin, scope, fields, values, divided = false) {
  if (!fields.length) return '';
  let section = null, hasContent = false;
  const controls = fields.map((field) => {
    const heading = field.section && field.section !== section ? `<h2 class="settings-section ${hasContent ? 'xrb-section-divider' : ''}">${esc(field.section)}</h2>` : '';
    if (field.section) section = field.section;
    const control = scope === 'settings' && configGroupFields(plugin, field.key).length
      ? destinationRow(plugin, field, values[field.key] === true, hasContent)
      : pluginSettingControl(field, values[field.key], !plugin.enabled);
    hasContent = true;
    return `${heading}${control}`;
  }).join('');
  return `<form class="settings-card-fields ${divided ? 'xrb-section-divider' : ''}" data-plugin-settings="${esc(plugin.id)}" data-settings-scope="${scope}">${controls}</form>`;
}


function pluginSettingsCard(plugin) {
  const runtime = plugin.settings ?? [], panel = plugin.panelSettings ?? [];
  return `<div class="card settings-plugin-card ${plugin.enabled ? '' : 'settings-card-disabled'}" data-settings-owner="${esc(plugin.id)}">
    ${plugin.settingsDescription ? `<p class="xrb-supporting-text">${esc(plugin.settingsDescription)}</p>` : ''}
    ${pluginSettingsForm(plugin, 'settings', runtime, plugin.values ?? {})}
    ${pluginSettingsForm(plugin, 'panelSettings', panel, plugin.panelValues ?? {}, runtime.length > 0)}
    ${generalConfigBlock(plugin)}
    ${configForms(plugin)}
  </div>`;
}

function configIsDirty(plugin) {
  const draft = pluginConfigDrafts.get(plugin.id) ?? {};
  return (plugin.config ?? []).some(setting => Object.hasOwn(draft, setting.key) && draft[setting.key] !== (plugin.configValues?.[setting.key] ?? setting.default));
}

function configDirtyLabel(plugin) { return `<span class="xrb-unsaved-label" data-settings-unsaved role="status" ${configIsDirty(plugin) ? '' : 'hidden'}>Not saved</span>`; }

function refreshConfigDirty(plugin) {
  for (const card of document.querySelectorAll('[data-settings-owner]')) if (card.dataset.settingsOwner === plugin.id) {
    const label = card.querySelector('[data-settings-unsaved]'); if (label) label.hidden = !configIsDirty(plugin);
  }
}


const debugShortcutField = (plugin, setting) => plugin.id?.split(':').at(-1) === 'debug' && setting.key === 'shortcut';

/** Fields whose controlling runtime setting is on; a field without `shownWhen` is always shown. Hidden fields never are. */
function shownConfigFields(plugin) {
  return (plugin.config ?? []).filter(setting => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting) => !setting.shownWhen || plugin.values?.[setting.shownWhen] === true);
}

function hasPluginSettings(plugin) {
  return (plugin.settings?.length ?? 0) > 0 || (plugin.panelSettings?.length ?? 0) > 0 || shownConfigFields(plugin).length > 0 || !!publisherAccessHtml(plugin.destinationStatus?.['']);
}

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
  if (!PUBLISHER_JOB_TEXT[kind] || !publisher) return;
  if (button) button.disabled = true;
  try {
    const job = await api('POST', `/api/plugins/manage/${encodeURIComponent(pluginId)}/publishers/${encodeURIComponent(publisher)}/${kind}`, {});
    publisherJobs.set(job.id, { publisher, action: kind });
    // A setup step that is not an installation (for example "Enable website hosting") names itself.
    const label = kind === 'setup' ? button?.textContent.trim() : null;
    const words = label && label !== 'Install' ? { running: label, done: 'Done', failed: `${label} failed`, message: `${label}…`, success: 'Done. You can publish here now.' } : PUBLISHER_JOB_TEXT[kind];
    shared.progressPublisher = { ...words, retry: () => runPublisherAction(pluginId, kind, publisher, null) };
    showProgressDialog('publisher', job);
    renderSettingsViews();
  } finally { if (button?.isConnected) button.disabled = false; }
}

/** Configuration fields a runtime setting controls (`''` for fields shown regardless of settings). */
function configGroupFields(plugin, group) {
  return (plugin.config ?? []).filter(setting => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting) => (setting.shownWhen ?? '') === group);
}

const configFormId = (plugin, group) => `plugin-config-${plugin.id}-${group || 'general'}`;

const configDisabled = (plugin) => !plugin.enabled || !!plugin.configProblem;


function configControl(plugin, setting, formId) {
  const draft = pluginConfigDrafts.get(plugin.id) ?? {};
  const value = Object.hasOwn(draft, setting.key) ? draft[setting.key] : plugin.configValues?.[setting.key] ?? setting.default;
  // Fields belong to their group's own form, so typing never triggers the instant runtime-settings save.
  const control = setting.type === 'choice' ? choiceControl(plugin, setting, value) : pluginSettingControl(setting, value, configDisabled(plugin));
  return control.replaceAll(' name="', ` form="${esc(formId)}" name="`);
}

function configValueOf(plugin, key) {
  const draft = pluginConfigDrafts.get(plugin.id) ?? {};
  return Object.hasOwn(draft, key) ? draft[key] : plugin.configValues?.[key] ?? plugin.config?.find((item) => item.key === key)?.default ?? '';
}

function choiceDependencies(plugin, setting) {
  return Object.fromEntries((setting.dependsOn ?? []).map((key) => [key, configValueOf(plugin, key)]));
}

async function loadConfigChoices(plugin, setting, dependencies, cacheKey) {
  let result;
  try { result = await api('POST', `/api/plugins/manage/${encodeURIComponent(plugin.id)}/config/choices`, { key: setting.key, values: dependencies }); }
  catch (error) { result = { options: [], problem: error.message }; }
  configChoiceCache.set(cacheKey, { loading: false, options: Array.isArray(result?.options) ? result.options : [], problem: result?.problem ?? '' });
  const resetKey = `${plugin.id} ${setting.key}`;
  if (configChoiceResets.has(resetKey) && JSON.stringify(choiceDependencies(plugin, setting)) === JSON.stringify(dependencies)) {
    configChoiceResets.delete(resetKey);
    const value = configValueOf(plugin, setting.key);
    if (value && !configChoiceCache.get(cacheKey).options.some((option) => option.value === value)) {
      pluginConfigDrafts.set(plugin.id, { ...pluginConfigDrafts.get(plugin.id), [setting.key]: '' });
      refreshConfigDirty(plugin);
    }
  }
  if (['settings', 'plugins'].includes(state.page)) renderSettingsViews();
}

function choiceControl(plugin, setting, value) {
  const dependencies = choiceDependencies(plugin, setting);
  const missing = (setting.dependsOn ?? []).map((key) => plugin.config.find((item) => item.key === key)).filter((item) => item && !dependencies[item.key]);
  const disabled = configDisabled(plugin);
  if (missing.length) return field(esc(setting.label), setting.key, value ?? '', { options: value ? [value] : [], raw: true, defaultLabel: 'None', disabled: true, hint: `Choose ${missing.map((item) => item.label).join(' and ')} first.` });
  const cacheKey = `${plugin.id} ${setting.key} ${JSON.stringify(dependencies)}`;
  let entry = configChoiceCache.get(cacheKey);
  if (!entry && !disabled) {
    entry = { loading: true, options: [], problem: '' };
    configChoiceCache.set(cacheKey, entry);
    void loadConfigChoices(plugin, setting, dependencies, cacheKey);
  }
  const options = entry?.options ?? [], offered = options.some((option) => option.value === value);
  // A saved value the plugin no longer offers stays selected and is flagged, never silently replaced.
  const stale = !!value && !entry?.loading && !offered;
  const values = [...options.map((option) => option.value), ...(stale ? [value] : [])];
  const labels = Object.fromEntries([...options.map((option) => [option.value, option.label]), ...(stale ? [[value, `${value} (not offered)`]] : [])]);
  const details = Object.fromEntries(options.filter((option) => option.detail).map((option) => [option.value, option.detail]));
  const hint = entry?.problem || (stale ? 'This saved value is no longer offered. Choose another one.' : setting.hint);
  const html = field(esc(setting.label), setting.key, value ?? '', { options: values, labels, optionDetails: details, raw: true, defaultLabel: options.length ? 'Choose…' : 'None',
    disabled: disabled || !!entry?.loading || !values.length, busyLabel: entry?.loading ? 'Loading…' : null, hint });
  return stale ? html.replace('<button type="button" class="dropdown-btn"', '<button type="button" class="dropdown-btn" aria-invalid="true" data-choice-stale') : html;
}


/** Fields, folded Advanced fields, problems, the inline error and Save for one configuration group. */
function configBody(plugin, group, problem = '') {
  const fields = configGroupFields(plugin, group), formId = configFormId(plugin, group);
  const basic = fields.filter((setting) => !setting.advanced), advanced = fields.filter((setting) => setting.advanced);
  const controls = (list) => `<div class="settings-card-fields">${list.map((setting) => configControl(plugin, setting, formId)).join('')}</div>`;
  return `${plugin.configProblem ? `<p class="errors" role="alert">${esc(plugin.configProblem)}</p>` : ''}
    ${basic.length ? controls(basic) : ''}
    ${advanced.length ? `<details class="xrb-disclosure settings-config-advanced"><summary>Advanced</summary>${controls(advanced)}</details>` : ''}
    ${problem ? `<p class="xrb-help settings-destination-problem">${esc(problem)}</p>` : ''}
    <p class="errors" id="${esc(formId)}-error" data-config-error role="alert" hidden></p>
    <div class="settings-config-actions"><button type="submit" form="${esc(formId)}" class="action-button" ${configDisabled(plugin) ? 'disabled' : ''}>Save</button></div>`;
}


/** One destination as a settings section: heading, description, status and switch; its configuration opens below while on. */
function destinationRow(plugin, setting, on, divided = false) {
  const status = on ? plugin.destinationStatus?.[setting.key] : null;
  const chip = !status ? '' : status.configured
    ? '<span class="state ok">ready</span>'
    : `<span class="state busy" title="${esc(status.problem)}">not configured</span>`;
  return `<section class="settings-destination ${divided ? 'xrb-section-divider' : ''}" data-destination="${esc(setting.key)}">
    <div class="settings-destination-head">
      <div class="settings-destination-title"><h2 class="settings-section">${esc(setting.label)}</h2>${setting.hint ? `<span class="xrb-help">${esc(setting.hint)}</span>` : ''}</div>
      ${chip}
      <label class="xrb-switch"><input type="checkbox" role="switch" name="${esc(setting.key)}" aria-label="${esc(setting.label)}" ${on ? 'checked' : ''} ${plugin.enabled ? '' : 'disabled'}></label>
    </div>
    ${on ? `<div class="settings-destination-body">${publisherAccessHtml(status, { disabled: !plugin.enabled, busy: publisherBusy(status?.publisher) })}${configBody(plugin, setting.key, status && !status.configured && !publisherAccessExplains(status) ? status.problem : '')}</div>` : ''}
  </section>`;
}


/** Configuration not tied to a runtime setting. */
function generalConfigBlock(plugin) {
  // A publisher without an enabling setting shows its account or prerequisite here, above the general fields.
  const status = plugin.enabled ? plugin.destinationStatus?.[''] : null, access = publisherAccessHtml(status, { busy: publisherBusy(status?.publisher) });
  return configGroupFields(plugin, '').length ? `<div class="settings-config">${access}${configBody(plugin, '', status && !status.configured && !publisherAccessExplains(status) ? status.problem : '')}</div>`
    : access ? `<div class="settings-config">${access}</div>` : '';
}


/** One empty form per shown group; its fields and Save button attach through the `form` attribute. */
function configForms(plugin) {
  const groups = [...new Set(shownConfigFields(plugin).map((setting) => setting.shownWhen ?? ''))];
  return groups.map((group) => `<form id="${esc(configFormId(plugin, group))}" data-plugin-config="${esc(plugin.id)}" data-config-group="${esc(group)}" hidden></form>`).join('');
}


function configControlValue(setting, input) {
  return setting.type === 'boolean' ? input.checked : setting.type === 'number' ? (input.value.trim() === '' ? input.value : Number(input.value)) : input.value.trim();
}


function bindPluginConfig(form) {
  form.addEventListener('submit', action((event) => { event.preventDefault(); return whilePluginSaving(form.dataset.pluginConfig, () => savePluginConfig(form)); }));
}


/** Remembers typed configuration so a switch change or redraw keeps it. */
function rememberConfigDraft(event) {
  const owner = event.target.form?.dataset?.pluginConfig;
  const plugin = owner && state.managedPlugins.find((candidate) => candidate.id === owner);
  const setting = plugin?.config?.find((item) => item.key === event.target.name);
  if (setting) { pluginConfigDrafts.set(plugin.id, { ...pluginConfigDrafts.get(plugin.id), [setting.key]: configControlValue(setting, event.target) }); refreshConfigDirty(plugin); }
  // A committed change of a field another choice depends on reloads that choice's options.
  const dependents = event.type === 'change' && setting ? plugin.config.filter((item) => item.type === 'choice' && item.dependsOn?.includes(setting.key)) : [];
  if (dependents.length) {
    for (const item of dependents) configChoiceResets.add(`${plugin.id} ${item.key}`);
    renderSettingsViews();
  }
}


async function savePluginConfig(form) {
  const plugin = state.managedPlugins.find((candidate) => candidate.id === form.dataset.pluginConfig);
  const group = form.dataset.configGroup ?? '';
  const fields = plugin ? shownConfigFields(plugin).filter((setting) => (setting.shownWhen ?? '') === group) : [];
  if (!fields.length) return;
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
    refreshConfigDirty(plugin);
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
const SETTINGS_SAVING_DELAY_MS = 300;

const settingsSavingSpinner = (id) => settingsSaving.has(id) ? '<span class="xrb-spinner xrb-spinner-small xrb-spinner-accent settings-saving" role="status" aria-label="Saving"></span>' : '';

function syncSettingsSaving(id) {
  for (const heading of document.querySelectorAll('.settings-owner-heading[data-settings-heading]')) {
    if (heading.dataset.settingsHeading !== id) continue;
    const spinner = heading.querySelector(':scope > .settings-saving');
    if (settingsSaving.has(id) && !spinner) heading.insertAdjacentHTML('beforeend', settingsSavingSpinner(id));
    else if (!settingsSaving.has(id)) spinner?.remove();
  }
}

async function whilePluginSaving(id, work) {
  let shown = false;
  const timer = setTimeout(() => { shown = true; settingsSaving.set(id, (settingsSaving.get(id) ?? 0) + 1); syncSettingsSaving(id); }, SETTINGS_SAVING_DELAY_MS);
  try { return await work(); }
  finally {
    clearTimeout(timer);
    if (shown) { const left = settingsSaving.get(id) - 1; if (left > 0) settingsSaving.set(id, left); else settingsSaving.delete(id); syncSettingsSaving(id); }
  }
}


function settingsOwnerSection(id, title, card, status = '') {
  const heading = `<div class="settings-owner-heading xrb-card-heading" data-settings-heading="${esc(id)}"><h2>${esc(title)}</h2>${status}${settingsSavingSpinner(id)}</div>`;
  // The title is the card's first row; a card-less body still gets it above.
  const titled = /^\s*<div class="card[^>]*>/.test(card) ? card.replace(/^(\s*<div class="card[^>]*>)/, `$1${heading}`) : heading + card;
  return `<section class="settings-owner-section" data-settings-module="${esc(id)}">${titled}</section>`;
}


function pluginSettingsSection(plugin) {
  const status = `<span id="plugin-settings-status-${esc(plugin.id)}" class="state ${plugin.enabled ? 'ok' : 'none'}" ${plugin.enabled ? 'hidden' : ''}>${plugin.enabled ? '' : 'disabled'}</span>`;
  return settingsOwnerSection(plugin.id, managerName(plugin), pluginSettingsCard(plugin), configDirtyLabel(plugin) + status);
}


/** Plugin settings live on both Settings and Plugins: redraw whichever page is open. */
export function renderSettingsViews() { if (state.page === 'plugins') renderManagedPlugins(); else renderGlobalSettings(); }


function renderGlobalSettings() {
  // Provider scans may finish before the requested settings module/preferences arrive.
  // Do not expose default preferences or discard route intent from an incomplete inventory.
  if (!state.settingsReady) return;
  // A late plugin inventory or a plugin's answer draws the page again, often just after a person chose a Theme or
  // tabbed into a field: focus goes back to that control. Plugins can share field names, so it is looked for again
  // in its own module's section only.
  const focusedModule = document.activeElement?.closest('#settings-content [data-settings-module]'), focused = focusIn(focusedModule);
  const plugins = state.managedPlugins.filter((plugin) => !plugin.problem && hasPluginSettings(plugin));
  const defaultFilter = plugins.length ? 'all' : 'control-panel';
  const filters = new Set([...(plugins.length ? ['all'] : []), 'control-panel', ...plugins.map((plugin) => plugin.id)]);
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
  const nav = $('#settings-nav');
  const rows = [
    ...(plugins.length ? [{ id: 'all', name: 'All', meta: 'settings', icon: settingsGlyph('⚙️') }] : []),
    { id: 'control-panel', name: 'Apps', meta: 'core', icon: settingsGlyph(APPS_GLYPH, true) },
    ...plugins.map((plugin) => ({ id: plugin.id, name: managerName(plugin), meta: managerType(plugin), icon: managerIcon(plugin), enabled: plugin.enabled, custom: plugin.origin !== 'bundled' })),
  ];
  const row = (item) => sidebarItem(`<span class="stripe"></span>${item.icon}<span class="text"><span class="name">${esc(item.name)}</span><span class="meta">${esc(item.meta)}</span></span>`, {
    details: true, class: `proj ${item.id === state.settingsFilter ? 'selected' : ''} ${item.enabled === false ? 'plugin-disabled' : ''}`,
    'data-settings-filter': item.id, 'aria-current': item.id === state.settingsFilter,
  });
  // Like the Plugins list: All on top, then Core (Apps and shipped plugins) and Custom sections.
  const section = (name, items) => items.length ? sidebarSection(items.map(row).join(''), { heading: name }) : '';
  const all = rows.filter((item) => item.id === 'all'), rest = rows.filter((item) => item.id !== 'all');
  nav.innerHTML = sidebarList(all.map(row).join('') + section('Core', rest.filter((item) => !item.custom)) + section('Custom', rest.filter((item) => item.custom)));
  nav.querySelectorAll('[data-settings-filter]').forEach((button) => button.addEventListener('click', () => {
    state.settingsFilter = button.dataset.settingsFilter;
    const url = new URL(location.href);
    if (state.settingsFilter === 'all') url.searchParams.delete('module');
    else url.searchParams.set('module', state.settingsFilter);
    history.replaceState(null, '', url);
    renderGlobalSettings();
  }));
  const shownPlugins = state.settingsFilter === 'all' ? plugins : plugins.filter((plugin) => plugin.id === state.settingsFilter);
  const apps = ['all', 'control-panel'].includes(state.settingsFilter) ? settingsOwnerSection('control-panel', 'Apps',
    `<div class="card"><form id="panel-appearance" class="settings-card-fields">${field('Theme', 'theme', window.xrbTheme.get(), {
      options: ['system', 'light', 'dark'], raw: true,
      optionLabels: { system: 'System', light: 'Light', dark: 'Dark' },
    })}</form></div>`) : '';
  $('#settings-content').innerHTML = apps + shownPlugins.map(pluginSettingsSection).join('');
  $('#panel-appearance')?.addEventListener('change', event => window.xrbTheme.set(event.currentTarget.elements.namedItem('theme').value));
  $('#settings-content').querySelectorAll('[data-plugin-settings]').forEach((form) => form.addEventListener('change', action((event) => {
    if (event.target.form !== form) return; // a configuration field inside a destination row
    return whilePluginSaving(form.dataset.pluginSettings, () => savePluginSettings(form));
  })));
  $('#settings-content').addEventListener('input', rememberConfigDraft);
  $('#settings-content').addEventListener('change', rememberConfigDraft);
  $('#settings-content').querySelectorAll('[data-plugin-config]').forEach(bindPluginConfig);
  const redrawnModule = focused && $('#settings-content').querySelector(`[data-settings-module="${CSS.escape(focusedModule.dataset.settingsModule)}"]`);
  if (redrawnModule) giveFocusBack(redrawnModule, focused);
}


async function savePluginSettings(form) {
  const plugin = state.managedPlugins.find((candidate) => candidate.id === form.dataset.pluginSettings);
  const scope = form.dataset.settingsScope;
  const fields = scope === 'panelSettings' ? plugin?.panelSettings : plugin?.settings;
  if (!plugin || !fields || !['settings', 'panelSettings'].includes(scope)) return;
  const values = Object.fromEntries(fields.map((setting) => {
    const input = form.elements.namedItem(setting.key);
    return [setting.key, setting.type === 'boolean' ? input.checked : setting.type === 'number' ? Number(input.value) : input.value];
  }));
  form.querySelectorAll('input[name],button').forEach((control) => { if (!control.form || control.form === form) control.disabled = true; });
  // The Plugins page's settings card has no status label (Settings has one): save there all the same, without it.
  const status = document.getElementById(`plugin-settings-status-${plugin.id}`) ?? document.createElement('span'), timerKey = plugin.id;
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
  } else if (page === 'settings') {
    await loadManagedPlugins();
    state.settingsReady = true;
  }
  state.page = page;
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
  if (page === 'plugins') { renderManagedPlugins(); scrollTo(0, 0); }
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
  const tint = glyphs.getPropertyValue('--xrb-glyph-filter').trim();
  const detailTint = glyphs.getPropertyValue('--xrb-glyph-detail-filter').trim();
  if (state.page === 'settings') setPageIdentity('Settings', '⚙️', tint);
  else setPageIdentity(plugins ? 'Plugins' : 'Apps', plugins ? '🧩' : APPS_GLYPH, plugins ? tint : detailTint);
}

export let pluginSortButton;
export let pluginSortMenu;
export let pluginSettingsTimers;
export let pluginConfigDrafts;
export let publisherJobs;
export let configChoiceCache;
export let configChoiceResets;
export let settingsSaving;

export function init() {


pluginSortButton = $('#plugin-sort');
pluginSortMenu = $('#plugin-sort-menu');

pluginSortButton.addEventListener('click', () => {
  if (!pluginSortMenu.hidden) return closeMenu();
  closeMenu();
  for (const option of pluginSortMenu.querySelectorAll('[data-sort]')) {
    option.setAttribute('aria-checked', String(option.dataset.sort === state.pluginSort));
  }
  pluginSortButton.setAttribute('aria-expanded', 'true');
  openFloating(pluginSortMenu, { anchor: pluginSortButton, align: 'end', focus: false });
  pluginSortMenu.querySelector('[aria-checked="true"]').focus();
});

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

installShortcutCapture(document);

pluginSettingsTimers = new Map();


/** Unsaved typed configuration values per plugin; they survive switch changes and redraws until saved. */
pluginConfigDrafts = new Map();


/** Running Install, Sign in and Sign out jobs by publisher name, so their button shows busy until the job ends. */
publisherJobs = new Map();

document.addEventListener('click', (event) => {
  const button = event.target.closest?.('[data-publisher-action]');
  // Settings cards name their plugin; the Plugins page shows one plugin, the selected one.
  const owner = button?.closest('[data-settings-owner]')?.dataset.settingsOwner ?? state.managedId;
  if (button && !button.disabled && owner) action(() => runPublisherAction(owner, button.dataset.publisherAction, button.dataset.publisher, button))();
});


/**
 * Options of plugin-supplied `choice` fields, per plugin, field and the values of the fields it depends on. The
 * plugin lists them (for example from a signed-in account); a new inventory (plugins-changed) asks again.
 */
configChoiceCache = new Map();

/** Choice fields whose dependency the person changed: once their options reload, a value no longer offered is cleared. */
configChoiceResets = new Set();

settingsSaving = new Map();

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncPanelIdentity);

window.addEventListener('xrb-theme-change', () => {
  syncPanelIdentity();
  const input = $('#panel-appearance [name="theme"]');
  if (input) input.value = window.xrbTheme.get();
});
}
