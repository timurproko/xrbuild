// What the Plugins and Settings pages show of a plugin, worked out from its inventory entry. Pure: no DOM and no page
// state, so the React components and the tests read the same rules.
import { publisherAccessShown } from './publisher-account.ts';
import { handMeshDisplayName } from './hand-mesh-name.ts';

export type Plugin = Record<string, any>;
export type PluginSetting = Record<string, any>;

export const pluginOriginLabels: Record<string, string> = { bundled: 'Embedded', workspace: 'Custom' };

const titleCasePluginName = (value: unknown): string => String(value).replace(/^publisher-/, '').split(/[-_\s]+/).filter(Boolean).map((word) => word.toLowerCase() === 'webxr' ? 'WebXR' : word[0]!.toUpperCase() + word.slice(1)).join(' ');

export const managerName = (p: Plugin): string => {
  const name = p.title || titleCasePluginName(p.packager && p.name === p.id ? p.id.replace(/^platform-/, '') : p.name);
  return p.type === 'hand mesh' ? handMeshDisplayName(name) : name;
};

/** The type's name as a label: the manifest's type (plugin, platform, hand mesh) starts with a capital. */
export const typeLabel = (type: string): string => type ? `${type[0].toUpperCase()}${type.slice(1)}` : type;
export const managerType = (p: Plugin): string => p.type || [...new Set([...p.providers.map((v: Plugin) => v.role), ...(p.packager ? ['platform'] : [])])].join(', ') || 'plugin';

/** The badge-worthy issue of a plugin, if any: invalid metadata outranks a missing native build. */
export function pluginIssue(p: Plugin): { tone: string; label: string } | null {
  const buildProblem = !p.built && /native build/i.test(p.problem ?? '');
  if (p.problem && !buildProblem) return { tone: 'err', label: p.selected === false ? 'Source not selected' : 'Invalid' };
  if (!p.built) return { tone: 'rebuild', label: 'Not compiled' };
  return null;
}

/** Plugins grouped by where they come from, like the Apps list: Core (shipped with XR Build), then Custom. */
export function pluginSections(plugins: Plugin[]): Array<{ name: string; items: Plugin[] }> {
  const groups = [{ name: 'Core', items: plugins.filter(p => p.origin === 'bundled') }, { name: 'Custom', items: plugins.filter(p => p.origin !== 'bundled') }];
  return groups.filter(group => group.items.length);
}

/** The plugins in the order a list shows them: by type when asked, then by name. */
export const sortPlugins = (items: Plugin[], sort: string): Plugin[] => [...items].sort((a, b) => (sort === 'type' && managerType(a).localeCompare(managerType(b))) || managerName(a).localeCompare(managerName(b)));

/** A native build failure is why the plugin needs building, not invalid metadata. */
export const pluginBuildProblem = (p: Plugin): string | null => !p.built && /native build/i.test(p.problem ?? '') ? p.problem : null;

export const debugShortcutField = (plugin: Plugin, setting: PluginSetting): boolean => plugin.id?.split(':').at(-1) === 'debug' && setting.key === 'shortcut';

/** Configuration fields a runtime setting controls (`''` for fields shown regardless of settings). */
export const configGroupFields = (plugin: Plugin, group: string): PluginSetting[] => (plugin.config ?? []).filter((setting: PluginSetting) => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting: PluginSetting) => (setting.shownWhen ?? '') === group);

/** Fields whose controlling runtime setting is on; a field without `shownWhen` is always shown. Hidden fields never are. */
export const shownConfigFields = (plugin: Plugin): PluginSetting[] => (plugin.config ?? []).filter((setting: PluginSetting) => !setting.hidden && !debugShortcutField(plugin, setting)).filter((setting: PluginSetting) => !setting.shownWhen || plugin.values?.[setting.shownWhen] === true);

export function runtimeSettingShown(setting: PluginSetting, values: Record<string, unknown> = {}): boolean {
  const condition = setting.shownWhen;
  return !setting.hidden && (!condition || typeof condition !== 'object' || values[condition.key] === condition.equals);
}

/** The Agents plugin declares no settings of its own: core draws its page from the plugin's state (agents-contract.ts). */
export const isAgentsPlugin = (plugin: Plugin): boolean => plugin.key === 'bundled:agents';

export const hasPluginSettings = (plugin: Plugin): boolean => plugin.availability?.state === 'unavailable'
  ? plugin.settingsWereShown === true
  : isAgentsPlugin(plugin) || (plugin.settings?.length ?? 0) > 0 || (plugin.panelSettings?.length ?? 0) > 0 || shownConfigFields(plugin).length > 0 || publisherAccessShown(plugin.destinationStatus?.['']);

export const configFormId = (plugin: Plugin, group: string): string => `plugin-config-${plugin.id}-${group || 'general'}`;

export const configDisabled = (plugin: Plugin): boolean => !plugin.enabled || !!plugin.configProblem;

/** A typed configuration value as the plugin stores it. */
export const configControlValue = (setting: PluginSetting, input: { checked: boolean; value: string }): unknown => setting.type === 'boolean' ? input.checked : setting.type === 'number' ? (input.value.trim() === '' ? input.value : Number(input.value)) : input.value.trim();

export const configValue = (plugin: Plugin, key: string, draft?: Record<string, unknown>): any => Object.hasOwn(draft ?? {}, key) ? draft![key] : plugin.configValues?.[key] ?? plugin.config?.find((item: PluginSetting) => item.key === key)?.default ?? '';

export const configIsDirty = (plugin: Plugin, draft: Record<string, unknown> = {}): boolean => (plugin.config ?? []).some((setting: PluginSetting) => Object.hasOwn(draft, setting.key) && draft[setting.key] !== (plugin.configValues?.[setting.key] ?? setting.default));

/** The values a choice field's options depend on. */
export const choiceDependencies = (plugin: Plugin, setting: PluginSetting, draft?: Record<string, unknown>): Record<string, unknown> => Object.fromEntries((setting.dependsOn ?? []).map((key: string) => [key, configValue(plugin, key, draft)]));

/** The Settings page's filters: All (when a plugin has settings), Apps, then the plugins that have settings. */
export function settingsFilters(plugins: Plugin[]): { plugins: Plugin[]; defaultFilter: string; ids: Set<string> } {
  const withSettings = plugins.filter((plugin) => !plugin.problem && hasPluginSettings(plugin));
  return { plugins: withSettings, defaultFilter: withSettings.length ? 'all' : 'control-panel', ids: new Set([...(withSettings.length ? ['all'] : []), 'control-panel', ...withSettings.map((plugin) => plugin.id as string)]) };
}
