// What a plugin's settings forms show: the property each setting draws as, which fields share a configuration form,
// and whether the typed drafts differ from what is saved. The rules live in shared/models/plugin-model.js; the
// components in plugin-settings.tsx draw what this module returns and decide nothing.
import type { Property } from '../../design-system/composites/index.ts';
import { choiceDependencies, configControlValue, configDisabled, configFormId, configGroupFields, configIsDirty, configValue, shownConfigFields, type Plugin, type PluginSetting } from '../../shared/models/plugin-model.js';
import type { PluginContext } from '../../state/models/plugin-view-models.ts';
import { pluginConfigDrafts } from './plugin-ui.ts';

/** What a plugin declares for one setting, as the shared setting renderer draws it. `form` links the control to a configuration form. */
export function pluginProperty(setting: PluginSetting, value: any, disabled: boolean, form?: string): Property {
  const common = { label: setting.label, name: setting.key, hint: setting.hint, disabled, attributes: form ? { form } : undefined };
  if (setting.type === 'boolean') return { ...common, kind: 'boolean', checked: !!value };
  if (setting.type === 'select') {
    const options: string[] = setting.options.map((option: { value: string }) => option.value);
    const labels = Object.fromEntries(setting.options.map((option: { value: string; label: string }) => [option.value, option.label]));
    // What the last run actually used, right after the dropdown (the plugin reports it, e.g. the loaded library version).
    const after = setting.inUseText ? <span className="muted settings-in-use" data-setting-in-use="">{setting.inUseText}</span> : undefined;
    return { kind: 'select', select: { label: setting.label, hint: setting.hint, name: setting.key, value: value ?? '', options, labels, disabled, after, attributes: common.attributes } };
  }
  if (setting.type === 'number') return { ...common, kind: 'number', value: value ?? '', min: setting.min, max: setting.max, step: setting.step };
  return { ...common, kind: 'text', value: value ?? '', shortcut: setting.type === 'shortcut' };
}

/** Whether the plugin's typed configuration differs from the saved one. */
export const configUnsaved = (plugin: Plugin) => configIsDirty(plugin, pluginConfigDrafts.get(plugin.id));

/** A configuration group's fields, split into the shown and the folded ones, with the id of its form. */
export function configGroupView(plugin: Plugin, group: string) {
  const fields = configGroupFields(plugin, group);
  return { formId: configFormId(plugin, group), basic: fields.filter(setting => !setting.advanced), advanced: fields.filter(setting => setting.advanced), hasFields: fields.length > 0 };
}

/** The ids and groups of the empty forms a plugin's configuration fields attach to. */
export const configForms = (plugin: Plugin) =>
  [...new Set(shownConfigFields(plugin).map(setting => setting.shownWhen ?? ''))].map(group => ({ group, id: configFormId(plugin, group) }));

/** Whether a runtime setting switches a destination on, which opens its own configuration group. */
export const isDestination = (plugin: Plugin, setting: PluginSetting) => configGroupFields(plugin, setting.key).length > 0;

/** Consecutive fields of one section form a run; a field without a section stays in the run before it. */
export function sectionRuns(fields: PluginSetting[]) {
  const runs: { section: string | null; fields: PluginSetting[] }[] = [];
  for (const field of fields) {
    const last = runs.at(-1);
    if (last && (!field.section || field.section === last.section)) last.fields.push(field);
    else runs.push({ section: field.section ?? null, fields: [field] });
  }
  return runs;
}

/** What one configuration field draws: its current value (or draft) and whether it is locked. */
export function configControlView(plugin: Plugin, setting: PluginSetting) {
  const draft = pluginConfigDrafts.get(plugin.id);
  return { value: configValue(plugin, setting.key, draft), disabled: configDisabled(plugin) };
}

/** The select property of a `choice` field: loading, stale-value and unmet-dependency states included. */
export function choiceProperty(plugin: Plugin, setting: PluginSetting, ctx: PluginContext, form: string): Property {
  const draft = pluginConfigDrafts.get(plugin.id);
  const value = configValue(plugin, setting.key, draft), dependencies = choiceDependencies(plugin, setting, draft);
  const missing = (setting.dependsOn ?? []).map((key: string) => plugin.config.find((item: PluginSetting) => item.key === key)).filter((item: PluginSetting | undefined) => item && !dependencies[item.key]);
  const link = { form };
  if (missing.length) {
    return { kind: 'select', select: { label: setting.label, name: setting.key, value: value ?? '', options: value ? [value] : [], raw: true, defaultLabel: 'None', disabled: true, attributes: link,
      hint: `Choose ${missing.map((item: PluginSetting) => item.label).join(' and ')} first.` } };
  }
  const disabled = configDisabled(plugin), entry = ctx.choice(plugin, setting);
  const options = entry?.options ?? [], offered = options.some(option => option.value === value);
  // A saved value the plugin no longer offers stays selected and is flagged, never silently replaced.
  const stale = !!value && !entry?.loading && !offered;
  const values = [...options.map(option => option.value), ...(stale ? [value] : [])];
  const labels = Object.fromEntries([...options.map(option => [option.value, option.label]), ...(stale ? [[value, `${value} (not offered)`]] : [])]);
  const details = Object.fromEntries(options.filter(option => option.detail).map(option => [option.value, option.detail!]));
  const hint = entry?.problem || (stale ? 'This saved value is no longer offered. Choose another one.' : setting.hint);
  return { kind: 'select', select: { label: setting.label, name: setting.key, value: value ?? '', options: values, labels, details, raw: true, defaultLabel: options.length ? 'Choose…' : 'None',
    disabled: disabled || !!entry?.loading || !values.length, busyLabel: entry?.loading ? 'Loading…' : null, hint,
    attributes: link, buttonAttributes: stale ? { 'aria-invalid': true, 'data-choice-stale': '' } : undefined } };
}
