// Data-only manifest declarations, shared by discovery, launch and portable packages.
import { validDeclaration, DEBUG_MAX_PAYLOAD_BYTES, type DebugDeclaration } from '@app/runtime';
import type { PluginCatalog } from './extension-catalog.ts';
import { pluginEnabled, pluginOwnsPath } from './extension-catalog.ts';
import { settingInUseText, type PluginSetting } from './plugin-manager.ts';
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
/**
 * Per selected input: what its plugin's settings say it uses (`inUse`), as the exact status lines the host matches for the
 * Debug cards (core.session field inUse1, inUse2, ...) and the text each line shows. Read by the host's InputInUse.
 */
export type InputInUseConfig = Record<string, Array<{ label: string; lines: Record<string, string> }>>;
export const IN_USE_MAX = 8, IN_USE_LINES_MAX = 32;
const shownText = (value: unknown, bytes: number): value is string => typeof value === 'string' && value !== '' && Buffer.byteLength(value) <= bytes;
// Text and escaped punctuation only: one group of choices between them is all a pattern may hold to have its lines listed.
const LITERAL = String.raw`(?:[^\\^$.|?*+()[\]{}]|\\[^A-Za-z0-9])*`;
const CHOICES_PATTERN = new RegExp(String.raw`^\^(${LITERAL})\(((?:[^\\^$.?*+()[\]{}]|\\[^A-Za-z0-9])*)\)(${LITERAL})\$$`);
/**
 * Every status line a setting's `inUse` pattern matches, with the text the Hands section shows for it, when the pattern is
 * text around one group of fixed choices, such as ^Hand models run on (CUDA|TensorRT)$; null for any other pattern, whose
 * lines cannot be listed. Each line is checked with the pattern itself, so a line it does not match is never listed.
 */
export function inUseLines(field: PluginSetting): Record<string, string> | null {
  const parts = field.inUse ? CHOICES_PATTERN.exec(field.inUse.pattern) : null;
  if (!parts) return null;
  const unescape = (text: string) => text.replace(/\\(.)/g, '$1');
  const choices = [''];
  for (let i = 0; i < parts[2].length; i++) {
    if (parts[2][i] === '\\') choices[choices.length - 1] += parts[2][++i];
    else if (parts[2][i] === '|') choices.push('');
    else choices[choices.length - 1] += parts[2][i];
  }
  const lines: Record<string, string> = {};
  for (const choice of choices) {
    const line = unescape(parts[1]) + choice + unescape(parts[3]), shown = settingInUseText(field, line);
    if (Object.keys(lines).length < IN_USE_LINES_MAX && shownText(line, 200) && shownText(shown, 200)) lines[line] = shown;
  }
  return Object.keys(lines).length ? lines : null;
}
export function selectedInputInUse(catalog: PluginCatalog, providers: Array<{ name: string; builtin?: boolean; path?: string | null }>, inputs: readonly string[]): InputInUseConfig {
  const result: InputInUseConfig = {};
  for (const name of new Set(inputs)) {
    const provider = providers.find(provider => provider.name === name);
    if (!provider || provider.builtin || !provider.path) continue;
    const plugin = catalog.selected.find(plugin => pluginEnabled(plugin, catalog.prefs) && pluginOwnsPath(plugin, provider.path!));
    const entries = (plugin?.meta.settings ?? []).flatMap(field => {
      const lines = shownText(field.label, 80) ? inUseLines(field) : null;
      return lines ? [{ label: field.label, lines }] : [];
    }).slice(0, IN_USE_MAX);
    if (entries.length) result[name] = entries;
  }
  return result;
}
/** A packaged copy of selectedInputInUse's result, for the selected inputs only; throws on anything else. */
export function packagedInputInUse(raw: unknown, inputs: ReadonlySet<string>): InputInUseConfig {
  const result: InputInUseConfig = {};
  if (raw === undefined) return result;
  const invalid = () => new Error('Invalid packaged in-use lines');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw invalid();
  for (const [provider, entries] of Object.entries(raw)) {
    if (!inputs.has(provider)) continue;
    if (!Array.isArray(entries) || entries.length > IN_USE_MAX) throw invalid();
    result[provider] = entries.map(entry => {
      const lines = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry.lines : null;
      if (Object.keys(entry ?? {}).some(key => key !== 'label' && key !== 'lines') || !shownText(entry.label, 80) || !lines || typeof lines !== 'object' || Array.isArray(lines)
        || !Object.keys(lines).length || Object.keys(lines).length > IN_USE_LINES_MAX || Object.entries(lines).some(([line, shown]) => !shownText(line, 200) || !shownText(shown, 200))) throw invalid();
      return { label: entry.label, lines: { ...lines } };
    });
  }
  return result;
}
export function pluginDebugLibrary(catalog: PluginCatalog) {
  return catalog.selected.map(plugin => ({ id: plugin.id, title: plugin.meta.title ?? plugin.id,
    enabled: pluginEnabled(plugin, catalog.prefs), topics: (plugin.meta.debugTopics ?? []).map(topic => ({ ...topic, op: 'declare' as const, topic: `plugin.${plugin.id}.${topic.topic}` })) })).filter(plugin => plugin.topics.length);
}
