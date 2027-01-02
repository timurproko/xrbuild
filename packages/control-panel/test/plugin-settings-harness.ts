// Test-only adapter over the actual UI functions, without evaluating the app's startup code.
import fs from 'node:fs/promises';
import ts from 'typescript-5';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { runtimeSettingShown } from '../ui/shared/models/plugin-model.ts';
import { appSource } from './app-source.ts';
import { loadReactIn } from './helpers/react-markup.ts';

const settingsEntry = `
  import { renderToStaticMarkup } from 'react-dom/server';
  import { SettingControl, SettingsForm } from './features/plugins/plugin-settings.tsx';
  export const form = (plugin, scope, fields, values, divided) => renderToStaticMarkup(<SettingsForm plugin={plugin} scope={scope} fields={fields} values={values} divided={divided} ctx={{ choice: () => undefined, busy: () => null }} />);
  export const control = (setting, value, disabled) => renderToStaticMarkup(<SettingControl setting={setting} value={value} disabled={disabled} />);
`;

export interface PluginSettingsHarnessOptions {
  plugin: Record<string, any>;
  request(method: string, url: string, body: Record<string, unknown>): Promise<unknown>;
  loadManagedPlugins?(): Promise<unknown>;
  renderSettingsViews?(): void;
}
/** Isolated settings HTML + autosave. Call dispose() to release status timers. Config forms are not settings. */
export async function createPluginSettingsHarness(options: PluginSettingsHarnessOptions) {
  const text = await appSource();
  const source = ts.createSourceFile('pages/app.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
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
  const directory = await temporaryDirectory(undefined, { prefix: 'plugin-settings' });
  const markup = await loadReactIn<{ form(...args: unknown[]): string; control(...args: unknown[]): string }>(directory, settingsEntry);
  const status = { hidden: true, textContent: '', className: '' };
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const state = { managedPlugins: [options.plugin] };
  const code = ['pluginPaused', 'savePluginSettings'].map(declaration).join('\n');
  // The controller can carry TypeScript-only annotations; erase them before evaluating its extracted browser functions.
  const executable = ts.transpileModule(code, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const ui = new Function('state', 'api', 'document', 'pluginSettingsTimers', 'loadManagedPlugins', 'renderSettingsViews', 'extensionGap', 'runtimeSettingShown', `${executable}\nreturn { savePluginSettings };`)(
    state, options.request, { getElementById: () => status, createElement: () => status }, timers, options.loadManagedPlugins ?? (async () => {}), options.renderSettingsViews ?? (() => {}), () => null, runtimeSettingShown,
  ) as { savePluginSettings(form: unknown, input: unknown): Promise<void> };
  return {
    render(scope: 'settings' | 'panelSettings' = 'settings', divided = false): string {
      return markup.form(options.plugin, scope, options.plugin[scope] ?? [], options.plugin[scope === 'settings' ? 'values' : 'panelValues'] ?? {}, divided);
    },
    renderControl(setting: Record<string, unknown>, value: unknown, disabled = false): string { return markup.control(setting, value, disabled); },
    save(form: unknown, input: unknown): Promise<void> { return ui.savePluginSettings(form, input); },
    status,
    dispose(): void { for (const timer of timers.values()) clearTimeout(timer); timers.clear(); void fs.rm(directory, { recursive: true, force: true }); },
  };
}
