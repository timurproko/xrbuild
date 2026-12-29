import type { AgentsFieldDecl, AgentsState, AppAiStorage } from '../../../src/agents-contract.ts';
import { hasPluginSettings, runtimeSettingShown, type Plugin, type PluginSetting } from '../../shared/models/plugin-model.ts';
import { readStored, writeStored } from '../../shared/storage.ts';

// A read-only view, not a settings backup. Free text and dynamic choice values are private by default.
const prefix = 'panel.settingsView.v1:';
const key = (workspace: string, owner: string, scope: string) => prefix + JSON.stringify([workspace, owner, scope]);
const privateField = /secret|password|passphrase|token|credential|(?:api|access|private|license)[ _.-]*key|\bpin\b/i;

function read<T>(workspace: string | null, owner: string, scope: string): T | null {
  if (!workspace) return null;
  try { return JSON.parse(readStored(key(workspace, owner, scope)) ?? 'null'); }
  catch { return null; }
}
function write(workspace: string | null, owner: string, scope: string, snapshot: unknown) {
  if (workspace) writeStored(key(workspace, owner, scope), JSON.stringify(snapshot));
}

function safeValue(field: PluginSetting, value: unknown) {
  if (privateField.test(`${field.key} ${field.label}`)) return undefined;
  if (field.type === 'boolean' && typeof value === 'boolean') return value;
  if (field.type === 'number' && typeof value === 'number' && Number.isFinite(value)) return value;
  if (field.type === 'select' && typeof value === 'string' && field.options?.some((o: PluginSetting) => o.value === value)) return value;
  return undefined;
}
function fieldView(field: PluginSetting, values: Plugin['values']): PluginSetting {
  const { key, label, type, hint, min, max, step, hidden, section, shownWhen, advanced, dependsOn } = field;
  // Keep the last visibility in the read-only view, not a condition literal that may contain private text.
  const visibility = shownWhen && typeof shownWhen === 'object' ? { hidden: !runtimeSettingShown(field, values) } : { hidden, shownWhen };
  const plain = { key, label, type, hint, min, max, step, section, ...visibility, advanced, dependsOn };
  if (privateField.test(`${key} ${label}`)) return { ...plain, type: 'text', hint: undefined };
  return { ...plain, default: safeValue(field, field.default), options: type === 'select' ? field.options?.map(({ value, label }: PluginSetting) => ({ value, label })) : undefined };
}
function fieldsView(fields: PluginSetting[] | undefined, values: Plugin['values']) {
  return { fields: fields?.map(field => fieldView(field, values)), values: Object.fromEntries((fields ?? []).flatMap(field => {
    const value = safeValue(field, values?.[field.key]);
    return value === undefined ? [] : [[field.key, value]];
  })) };
}

export function rememberPluginSettings(workspace: string | null, plugin: Plugin) {
  const runtime = fieldsView(plugin.settings, plugin.values), panel = fieldsView(plugin.panelSettings, plugin.panelValues);
  const config = fieldsView(plugin.config, plugin.configValues);
  const destinationStatus = Object.fromEntries(Object.entries(plugin.destinationStatus ?? {}).map(([id, value]) => {
    const { publisher, configured, account, setup } = value as Plugin;
    return [id, { publisher, configured, account: account ? { state: account.state, name: account.state === 'signedIn' ? 'Signed in' : undefined } : undefined,
      setup: setup ? { state: setup.state, action: setup.action } : undefined }];
  }));
  write(workspace, plugin.id, 'plugin', { key: plugin.key, origin: plugin.origin, sourceRevision: plugin.sourceRevision, settingsWereShown: hasPluginSettings(plugin),
    settings: runtime.fields, values: runtime.values, panelSettings: panel.fields, panelValues: panel.values,
    config: config.fields, configValues: config.values, destinationStatus });
}

export function savedPluginSettings(workspace: string | null, plugin: Plugin) {
  const saved = read<Plugin>(workspace, plugin.id, 'plugin');
  if (!saved || saved.key !== plugin.key || saved.origin !== plugin.origin || saved.sourceRevision !== plugin.sourceRevision) return undefined;
  // Earlier snapshots already contain the visible schema, but not the explicit card-presence flag.
  const settingsWereShown = saved.settingsWereShown ?? hasPluginSettings({ ...plugin, ...saved, availability: undefined });
  return { ...plugin, ...saved, hasKnownContent: true, settingsFromSnapshot: true, settingsWereShown };
}

const agentsFields = (fields: AgentsFieldDecl[]) => fields.map(({ key, label, type, hint, options }) => ({ key, label, type, hint,
  options: type === 'select' ? options?.map(({ value, label }) => ({ value, label })) : undefined }));

export function rememberAgentsSettings(workspace: string | null, owner: string, state: AgentsState) {
  const { selected, state: storageState, options } = state.storage;
  if (storageState === 'signing-in' || storageState === 'unavailable') return;
  const storage = { selected, state: storageState, options: options.map(({ id, label, state }) => ({ id, label, state })) };
  const catalog = state.catalog.map(({ id, label, group, canImage }) => ({ id, label, group, canImage }));
  const providers = state.providers.map(({ id, label, models, keys, defaultModel, imageModel, imageModels, canImage, ready, fields }) => ({
    id, label, models, imageModels, canImage, ready, defaultModel: models.includes(defaultModel) ? defaultModel : '',
    imageModel: imageModels.includes(imageModel) ? imageModel : '', tokensMonth: 0,
    // Keep the table's geometry and switch state, never key names, IDs, hints, timestamps or problems.
    keys: keys.map(({ enabled }, index) => ({ id: `offline-${index}`, name: 'Saved key', enabled, tokensMonth: 0 })),
    fields: fields ? agentsFields(fields) : undefined,
  }));
  const current = state.relay;
  const relay = current ? { state: current.state, permissions: current.permissions, price: current.price, fields: agentsFields(current.fields) } : undefined;
  write(workspace, owner, selected, { version: 1, storage, catalog, providers, relay });
}

export function savedAgentsSettings(workspace: string | null, owner: string, storage: AppAiStorage) {
  const cached = read<AgentsState>(workspace, owner, storage);
  return cached?.version === 1 && cached.storage?.selected === storage && Array.isArray(cached.providers) && Array.isArray(cached.catalog) ? cached : null;
}
