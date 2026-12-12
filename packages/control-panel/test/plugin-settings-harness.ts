// Test-only adapter over the actual UI functions, without evaluating the app's startup code.
import fs from 'node:fs/promises';
import ts from 'typescript';
import { renderField } from '../ui/design-system.js';

export interface PluginSettingsHarnessOptions {
  plugin: Record<string, any>;
  request(method: string, url: string, body: Record<string, unknown>): Promise<unknown>;
  fieldErrors?: Record<string, string>;
  loadManagedPlugins?(): Promise<unknown>;
  renderSettingsViews?(): void;
}
/** Isolated settings HTML + autosave. Call dispose() to release status timers. Config forms are not settings. */
export async function createPluginSettingsHarness(options: PluginSettingsHarnessOptions) {
  const text = await fs.readFile(new URL('../ui/app.js', import.meta.url), 'utf8');
  const source = ts.createSourceFile('app.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const declaration = (name: string): string => {
    for (const statement of source.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement.getText(source);
      if (ts.isVariableStatement(statement)) for (const item of statement.declarationList.declarations)
        if (ts.isIdentifier(item.name) && item.name.text === name) return `const ${item.getText(source)};`;
    }
    throw new Error(`Plugin settings testing adapter needs an update: missing UI declaration ${name}`);
  };
  const status = { hidden: true, textContent: '', className: '' };
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const state = { managedPlugins: [options.plugin], fieldErrors: options.fieldErrors ?? {} };
  const code = ['esc', 'optionLabel', 'busyFields', 'fieldBusy', 'field', 'configGroupFields', 'pluginSettingControl', 'pluginSettingsForm', 'savePluginSettings'].map(declaration).join('\n');
  const ui = new Function('state', 'renderField', 'destinationRow', 'api', 'document', 'pluginSettingsTimers', 'loadManagedPlugins', 'renderSettingsViews', `${code}\nreturn { pluginSettingControl, pluginSettingsForm, savePluginSettings };`)(
    state, renderField, () => { throw new Error('Configuration destinations are not plain plugin settings; test their config contract separately.'); }, options.request,
    { getElementById: () => status, createElement: () => status }, timers, options.loadManagedPlugins ?? (async () => {}), options.renderSettingsViews ?? (() => {}),
  ) as { pluginSettingControl(setting: Record<string, unknown>, value: unknown, disabled: boolean): string;
    pluginSettingsForm(plugin: Record<string, any>, scope: string, fields: unknown[], values: object, divided: boolean): string;
    savePluginSettings(form: unknown): Promise<void> };
  return {
    render(scope: 'settings' | 'panelSettings' = 'settings', divided = false): string {
      return ui.pluginSettingsForm(options.plugin, scope, options.plugin[scope] ?? [], options.plugin[scope === 'settings' ? 'values' : 'panelValues'] ?? {}, divided);
    },
    renderControl(setting: Record<string, unknown>, value: unknown, disabled = false): string { return ui.pluginSettingControl(setting, value, disabled); },
    save(form: unknown): Promise<void> { return ui.savePluginSettings(form); },
    status,
    dispose(): void { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); },
  };
}
