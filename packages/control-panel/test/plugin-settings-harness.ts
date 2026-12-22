// Test-only adapter over the actual UI functions, without evaluating the app's startup code.
import fs from 'node:fs/promises';
import ts from 'typescript';
import { renderField } from '../ui/design-system.js';
import { appSource } from './app-source.ts';

export interface PluginSettingsHarnessOptions {
  plugin: Record<string, any>;
  request(method: string, url: string, body: Record<string, unknown>): Promise<unknown>;
  fieldErrors?: Record<string, string>;
  loadManagedPlugins?(): Promise<unknown>;
  renderSettingsViews?(): void;
}
/** Isolated settings HTML + autosave. Call dispose() to release status timers. Config forms are not settings. */
export async function createPluginSettingsHarness(options: PluginSettingsHarnessOptions) {
  const text = await appSource();
  const source = ts.createSourceFile('app.js', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const declaration = (name: string): string => {
    for (const statement of source.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement.getText(source);
      if (ts.isVariableStatement(statement)) for (const item of statement.declarationList.declarations)
        if (ts.isIdentifier(item.name) && item.name.text === name) return `const ${item.getText(source)};`;
    }
    // A value built at load time is declared `export let x;` and assigned in the page's init function.
    let assigned: string | null = null;
    const visit = (node: ts.Node) => {
      if (assigned === null && ts.isExpressionStatement(node) && ts.isBinaryExpression(node.expression)
        && node.expression.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(node.expression.left) && node.expression.left.text === name) assigned = `const ${name} = ${node.expression.right.getText(source)};`;
      else ts.forEachChild(node, visit);
    };
    visit(source);
    if (assigned) return assigned;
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
