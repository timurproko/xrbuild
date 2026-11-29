// Data-only manifest declarations, shared by discovery, launch and portable packages.
import { validDeclaration, DEBUG_MAX_PAYLOAD_BYTES, type DebugDeclaration } from '../../runtime/src/protocol.ts';
import type { PluginCatalog } from './extension-catalog.ts';
import { pluginEnabled, pluginOwnsPath } from './extension-catalog.ts';
export type PluginDebugTopic = Omit<DebugDeclaration, 'op'>;
export type PluginDebugConfig = Record<string, { id: string; topics: PluginDebugTopic[] }>;
export function debugTopicDeclarations(id: string, raw: unknown): { debugTopics: PluginDebugTopic[]; debugWarnings: string[] } {
  const debugTopics: PluginDebugTopic[] = [], debugWarnings: string[] = [];
  if (raw === undefined) return { debugTopics, debugWarnings };
  if (!Array.isArray(raw) || raw.length > 64) return { debugTopics, debugWarnings: [`${id}: debugTopics must be a list of at most 64 declarations`] };
  for (const [index, value] of raw.entries()) {
    const scoped = value && typeof value === 'object' && !Array.isArray(value) && typeof value.topic === 'string' ? { ...value, op: 'declare', topic: `plugin.${id}.${value.topic}` } : null;
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(id) || !scoped || !validDeclaration(scoped)
      || Object.keys(value).some(key => !['topic', 'title', 'group', 'kind', 'fields'].includes(key))
      || Buffer.byteLength(JSON.stringify(scoped)) > DEBUG_MAX_PAYLOAD_BYTES || debugTopics.some(topic => topic.topic === value.topic)) {
      debugWarnings.push(`${id}: debugTopics[${index}] is invalid; topic skipped`); continue;
    }
    debugTopics.push({ topic: value.topic, title: scoped.title, group: scoped.group, kind: scoped.kind, fields: structuredClone(scoped.fields) });
  }
  return { debugTopics, debugWarnings };
}
export function selectedPluginDebugTopics(catalog: PluginCatalog, providers: Array<{ name: string; builtin?: boolean; path?: string | null }>, chosen: ReadonlySet<string>): PluginDebugConfig {
  const result: PluginDebugConfig = {};
  for (const provider of providers) {
    if (provider.builtin || !provider.path || !chosen.has(provider.name)) continue;
    const plugin = catalog.selected.find(plugin => pluginEnabled(plugin, catalog.prefs) && pluginOwnsPath(plugin, provider.path!));
    if (plugin?.meta.debugTopics?.length) result[provider.name] = { id: plugin.id, topics: structuredClone(plugin.meta.debugTopics) };
  }
  return result;
}
export function pluginDebugLibrary(catalog: PluginCatalog) {
  return catalog.selected.map(plugin => ({ id: plugin.id, title: plugin.meta.title ?? plugin.id,
    enabled: pluginEnabled(plugin, catalog.prefs), topics: (plugin.meta.debugTopics ?? []).map(topic => ({ ...topic, op: 'declare' as const, topic: `plugin.${plugin.id}.${topic.topic}` })) })).filter(plugin => plugin.topics.length);
}
