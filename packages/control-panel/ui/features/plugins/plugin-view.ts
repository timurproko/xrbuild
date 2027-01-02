// What the Plugins page shows for a plugin, decided here so the components only draw it. The rules live in
// shared/models/plugin-model.ts; this module is the one place a view reaches them.
import { managerName, managerType, typeLabel, pluginBuildProblem, pluginIssue, pluginOriginLabels, pluginSections, sortPlugins, type Plugin } from '../../shared/models/plugin-model.ts';

/** The sidebar groups with their plugins in the chosen order. */
export function pluginSectionsView(plugins: Plugin[], sort: 'name' | 'type') {
  return pluginSections(plugins).map(({ name, items }) => ({ name, items: sortPlugins(items, sort) }));
}

/** A sidebar row: the plugin's display name and type, and the issue its dot reports. */
export function pluginRowView(plugin: Plugin) {
  return { name: managerName(plugin), type: typeLabel(managerType(plugin)), issue: pluginIssue(plugin) };
}

/** The hero card: name, why the build failed, and the version it shows. */
export function pluginHeroView(plugin: Plugin) {
  const version = plugin.version || plugin.providers.find((item: { version?: string }) => item.version)?.version;
  return { name: managerName(plugin), buildProblem: pluginBuildProblem(plugin), version };
}

/** The detail page's own wording: the description and the labels of the plugin's source choices. */
export function pluginDetailView(plugin: Plugin) {
  const name = managerName(plugin);
  const description = plugin.description || (plugin.packager ? `Builds packages for ${name} apps.` : 'No description provided.');
  return { name, description, originLabels: pluginOriginLabels };
}
