// What the Plugins and Settings pages show of a plugin, worked out from its inventory entry. Pure: no DOM and no page
// state, so the React components and the tests read the same rules.
import { publisherAccessShown } from './publisher-account.js';
import { handMeshDisplayName } from '../hand-mesh-name.js';

export const pluginOriginLabels = { bundled: 'embedded', workspace: 'custom' };

const titleCasePluginName = (value) => String(value).replace(/^publisher-/, '').split(/[-_\s]+/).filter(Boolean).map((word) => word.toLowerCase() === 'webxr' ? 'WebXR' : word[0].toUpperCase() + word.slice(1)).join(' ');

export const managerName = p => {
  const name = p.title || titleCasePluginName(p.packager && p.name === p.id ? p.id.replace(/^platform-/, '') : p.name);
  return p.type === 'hand mesh' ? handMeshDisplayName(name) : name;
};

export const managerType = (p) => p.type || [...new Set([...p.providers.map((v) => v.role), ...(p.packager ? ['platform'] : [])])].join(', ') || 'plugin';

/** The badge-worthy issue of a plugin, if any: invalid metadata outranks a missing native build. */
export function pluginIssue(p) {
  const buildProblem = !p.built && /native build/i.test(p.problem ?? '');
  if (p.problem && !buildProblem) return { tone: 'err', label: p.selected === false ? 'Source not selected' : 'Invalid' };
  if (!p.built) return { tone: 'rebuild', label: 'Not compiled' };
  return null;
}

/** Plugins grouped by where they come from, like the Apps list: Core (shipped with XR Build), then Custom. */
export function pluginSections(plugins) {
  const groups = [{ name: 'Core', items: plugins.filter(p => p.origin === 'bundled') }, { name: 'Custom', items: plugins.filter(p => p.origin !== 'bundled') }];
  return groups.filter(group => group.items.length);
}

/** The plugins in the order a list shows them: by type when asked, then by name. */
export const sortPlugins = (items, sort) => [...items].sort((a, b) => (sort === 'type' && managerType(a).localeCompare(managerType(b))) || managerName(a).localeCompare(managerName(b)));

/** A native build failure is why the plugin needs building, not invalid metadata. */
export const pluginBuildProblem = (p) => !p.built && /native build/i.test(p.problem ?? '') ? p.problem : null;

export const debugShortcutField = (plugin, setting) => plugin.id?.split(':').at(-1) === 'debug' && setting.key === 'shortcut';

/** Configuration fields a runtime setting controls (`''` for fields shown regardless of settings). */
export const configGroupFields = (plugin, group) => (plugin.config ?? []).filter(setting => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting) => (setting.shownWhen ?? '') === group);

/** Fields whose controlling runtime setting is on; a field without `shownWhen` is always shown. Hidden fields never are. */
export const shownConfigFields = (plugin) => (plugin.config ?? []).filter(setting => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting) => !setting.shownWhen || plugin.values?.[setting.shownWhen] === true);

/** The Agents plugin declares no settings of its own: core draws its page from the plugin's state (agents-contract.ts). */
export const isAgentsPlugin = (plugin) => plugin.key === 'bundled:agents';

export const hasPluginSettings = (plugin) => plugin.availability?.state === 'unavailable'
  ? plugin.settingsWereShown === true
  : isAgentsPlugin(plugin) || (plugin.settings?.length ?? 0) > 0 || (plugin.panelSettings?.length ?? 0) > 0 || shownConfigFields(plugin).length > 0 || publisherAccessShown(plugin.destinationStatus?.['']);

export const configFormId = (plugin, group) => `plugin-config-${plugin.id}-${group || 'general'}`;

export const configDisabled = (plugin) => !plugin.enabled || !!plugin.configProblem;

/** A typed configuration value as the plugin stores it. */
export const configControlValue = (setting, input) => setting.type === 'boolean' ? input.checked : setting.type === 'number' ? (input.value.trim() === '' ? input.value : Number(input.value)) : input.value.trim();

export const configValue = (plugin, key, draft) => Object.hasOwn(draft ?? {}, key) ? draft[key] : plugin.configValues?.[key] ?? plugin.config?.find((item) => item.key === key)?.default ?? '';

export const configIsDirty = (plugin, draft = {}) => (plugin.config ?? []).some(setting => Object.hasOwn(draft, setting.key) && draft[setting.key] !== (plugin.configValues?.[setting.key] ?? setting.default));

/** The values a choice field's options depend on. */
export const choiceDependencies = (plugin, setting, draft) => Object.fromEntries((setting.dependsOn ?? []).map((key) => [key, configValue(plugin, key, draft)]));

/** The Settings page's filters: All (when a plugin has settings), Apps, then the plugins that have settings. */
export function settingsFilters(plugins) {
  const withSettings = plugins.filter((plugin) => !plugin.problem && hasPluginSettings(plugin));
  return { plugins: withSettings, defaultFilter: withSettings.length ? 'all' : 'control-panel', ids: new Set([...(withSettings.length ? ['all'] : []), 'control-panel', ...withSettings.map((plugin) => plugin.id)]) };
}
