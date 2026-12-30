import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

// The Apps page script is split into modules under ui/features/apps/ (the plugin manager under ui/features/plugins/), listed in the order app.js starts them, with the ask dialog's controller after api, which opens it. Source-reading
// tests treat the concatenation as the page's script; `export` keywords and hoisted-name declarations are dropped
// so declarations read as they did in one file.
const modules = ['core', 'api', 'ask-dialog-controller', 'loading', 'projects-list', 'sections', 'menus', 'detail', 'run-params', 'workflow', 'host-run', 'debug', 'icon-studio', 'plugin-manager', 'header', 'live-events', 'run-dock'];
const folderOf = (name: string) => name === 'plugin-manager' ? 'plugins' : 'apps';
const extensionOf = (name: string) => name === 'plugin-manager' ? 'ts' : 'js';
// The big controllers keep their init and shared state in their own file and their other code in a folder of the same name, in the order it sat in the single file.
const parts: Record<string, string[]> = {
  detail: ['project-basics', 'run-overrides', 'hand-adjust', 'platform-slots', 'publication', 'project-tools', 'package-setup', 'surface'],
  'run-params': ['preferences', 'run-fields', 'run-edit', 'presets', 'cursor', 'rendering-model', 'number-sliders', 'settings-models', 'settings-card', 'managed-run'],
  workflow: ['card', 'platform-package', 'save-settings'],
};
const files = modules.flatMap(name => [...(parts[name] ?? []).map(part => `features/apps/${name}/${part}.js`), `features/${folderOf(name)}/${name}.${extensionOf(name)}`]);
const urls = ['../ui/pages/app.js', ...files.map(file => `../ui/${file}`)].map(file => new URL(file, import.meta.url));
const join = (texts: string[]) => texts.join('\n').replace(/\r\n/g, '\n').replace(/^export let [^\n]*;\r?\n/gm, '').replace(/^export (?:\{[^}]*\}|\*) from '[^']+';\r?\n/gm, '').replace(/^export (?=(?:async )?function\b|const\b|let\b)/gm, '');

export const appSourceSync = () => join(urls.map(url => readFileSync(url, 'utf8')));
export const appSource = async () => join(await Promise.all(urls.map(url => readFile(url, 'utf8'))));

const withoutImports = (text: string) => text.replace(/^import\b[^;]*?from\s+['"][^'"]+['"];[ \t]*\r?\n/gm, '');
/** The same script with its import statements removed, for tests that evaluate slices of it as a function body. */
export const appCode = async () => withoutImports(await appSource());

const pluginPageFiles = ['shared/models/plugin-model.ts', 'features/plugins/plugins-page.tsx', 'features/settings/settings-page.tsx', 'features/plugins/plugin-settings.tsx', 'features/plugins/plugin-config-view.tsx', 'features/plugins/plugin-view.ts', 'features/plugins/publisher-access.tsx'];
/** The Plugins and Settings pages' components and rules, for tests that read what they draw. Their controller is in the page script above. */
export const pluginPagesSourceSync = () => join(pluginPageFiles.map(file => readFileSync(new URL(`../ui/${file}`, import.meta.url), 'utf8')));
