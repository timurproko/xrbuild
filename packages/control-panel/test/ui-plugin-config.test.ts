import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript-5';
import { test } from 'node:test';
import { publicationResultHtml, publisherAccessExplains } from '../ui/shared/models/publisher-account.ts';
import { appSource } from './app-source.ts';

import { configControlValue, configDisabled, configIsDirty, hasPluginSettings, settingsFilters, shownConfigFields } from '../ui/shared/models/plugin-model.ts';
import { loadReact } from './helpers/react-markup.ts';

const source = (await appSource()).replace(/\r\n/g, '\n');
const appFile = ts.createSourceFile('app.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
const declaration = (name: string): string => {
  for (const statement of appFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) return statement.getText(appFile);
    if (ts.isVariableStatement(statement)) for (const item of statement.declarationList.declarations)
      if (ts.isIdentifier(item.name) && item.name.text === name) return `const ${item.getText(appFile)};`;
  }
  throw new Error(`Missing UI declaration ${name}`);
};
const fn = (name: string) => {
  const match = /^(?:async )?function ([A-Za-z_$][\w$]*)$/.exec(name);
  assert.ok(match, name);
  return declaration(match[1]);
};
// The plugin controller now has TypeScript-only annotations; evaluate its transpiled declarations in this isolated harness.
const executable = (name: string) => ts.transpileModule(declaration(name), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;

type Context = { choice(plugin: unknown, setting: any): unknown; busy(publisher: string | undefined): string | null };
type Markup = { render(plugin: unknown, ctx: Context): string; drafts: Map<string, Record<string, unknown>> };
let loaded: Promise<Markup> | undefined;
const entry = `
  import { renderToStaticMarkup } from 'react-dom/server';
  import { PluginSettingsCard } from './features/plugins/plugin-settings.tsx';
  export { pluginConfigDrafts as drafts } from './features/plugins/plugin-ui.ts';
  export const render = (plugin, ctx) => renderToStaticMarkup(<PluginSettingsCard plugin={plugin} heading={() => null} ctx={ctx} onConfigSubmit={() => {}} />);
`;
const busy = new Map<string, string>();
const noChoices = (): Context => ({ choice: () => undefined, busy: name => (name ? busy.get(name) : undefined) ?? null });
const markup = (t: any) => (loaded ??= loadReact<Markup>(t, entry));
const card = async (t: any, p: any, ctx: Context = noChoices()) => (await markup(t)).render(p, ctx);

const settings = [
  { key: 'localhost', label: 'Localhost', type: 'boolean', default: true, hint: 'Test on this computer.' },
  { key: 'production', label: 'Production', type: 'boolean', default: false, hint: 'Publish to your website.' },
];
const config = [
  { key: 'localPort', label: 'Port', type: 'number', default: 8443, shownWhen: 'localhost' },
  { key: 'productionOrigin', label: 'Origin', type: 'text', default: '', shownWhen: 'production' },
  { key: 'productionBranch', label: 'Branch', type: 'text', default: '', shownWhen: 'production' },
  { key: 'productionTimeoutMs', label: 'Timeout', type: 'number', default: 10, shownWhen: 'production', advanced: true },
];
const plugin = (extra: Record<string, unknown> = {}) => ({ id: 'w', enabled: true, settings, config, values: { localhost: true, production: true }, configValues: {}, ...extra });

test('each destination is one row with its name, description, status and switch', async t => {
  const html = await card(t, plugin({ destinationStatus: { localhost: { configured: true }, production: { configured: false, problem: 'Configure production in Settings' } } }));
  assert.deepEqual([...html.matchAll(/data-destination="([^"]+)"/g)].map(m => m[1]), ['localhost', 'production']);
  assert.match(html, /<h2 class="settings-section">Localhost<\/h2><span class="ds-help">Test on this computer\.<\/span>/);
  assert.match(html, /<span class="state ok">Ready<\/span>/);
  assert.match(html, /<span class="state busy" data-ds-tooltip-title="Configure production in Settings">Not configured<\/span>/);
  assert.match(html, /<span class="ds-switch ds-switch-on-off"><input type="checkbox" role="switch" aria-label="Production" name="production" checked=""\/><span class="ds-switch-state" data-state="on" aria-hidden="true">On<\/span>/);
  assert.match(html, /<p class="ds-help settings-destination-problem">Configure production in Settings\.<\/p>/);
  assert.doesNotMatch(html, /ds-tabs/, 'no tabs');
  assert.equal(html.match(/name="production"/g)?.length, 1, 'no second control for the destination setting');
  assert.match(html, /<section class="settings-destination" data-destination="localhost">/, 'the first section has no divider');
  assert.match(html, /<section class="settings-destination ds-section-divider" data-destination="production">/, 'later sections use the shared divider, not a border');
});

test('a boolean plugin setting draws the design system On/Off switch under its label, not a checkbox', async t => {
  const html = await card(t, plugin({ config: [], values: { localhost: true, production: false } }));
  const control = (label: string, name: string) => html.match(new RegExp(`<div class="ds-field-label">${label}<span class="ds-switch ds-switch-on-off">(<input [^>]*name="${name}"[^>]*/>)`))?.[1] ?? '';
  const localhost = control('Localhost', 'localhost'), production = control('Production', 'production');
  // The page saves a boolean setting by reading the checkbox input's `checked`, so the switch must still be one.
  assert.match(localhost, /^<input type="checkbox" role="switch" [^>]*checked=""/, 'a setting that is on draws its switch on');
  assert.match(production, /^<input type="checkbox" role="switch" /);
  assert.doesNotMatch(production, /checked/, 'a setting that is off draws its switch off');
  assert.match(html, /name="localhost"[^]*?<span class="ds-help">Test on this computer\.<\/span><\/div>/, 'the hint stays under its switch');
  assert.doesNotMatch(html, /class="toggle"/);
});

test('a destination that is off shows only its row; its fields and form are not rendered', async t => {
  const html = await card(t, plugin({ values: { localhost: true, production: false } }));
  assert.match(html, /<section class="settings-destination ds-section-divider" data-destination="production">/);
  assert.doesNotMatch(html, /productionOrigin|plugin-config-w-production/);
  assert.match(html, /<form id="plugin-config-w-localhost"[^>]*data-plugin-config="w"[^>]*data-config-group="localhost"[^>]*hidden=""/);
});

test('configuration fields belong to their destination form, with Advanced folded and no Save button', async t => {
  const html = await card(t, plugin({ configValues: { productionOrigin: 'https://site.example' } }));
  assert.match(html, /<input [^>]*name="productionOrigin"[^>]*value="https:\/\/site\.example"|<input [^>]*value="https:\/\/site\.example"[^>]*name="productionOrigin"/);
  assert.match(html, /form="plugin-config-w-production"/);
  assert.match(html, /<details class="ds-disclosure settings-config-advanced"><summary>Advanced<\/summary><div class="settings-card-fields">[^]*name="productionTimeoutMs"/);
  assert.doesNotMatch(html.slice(0, html.indexOf('<details')), /name="productionTimeoutMs"/, 'advanced fields stay folded');
  assert.doesNotMatch(html, /<button[^>]*>Save<\/button>/, 'configuration saves on change, so no Save button is drawn');
  assert.match(html, /<p class="errors" id="plugin-config-w-production-error" data-config-error="" role="alert" hidden=""><\/p>/);
});

// Asked for so a tracker's calibration path and interaction area fold under Advanced inside their own Tracking section,
// with no divider line, as a publisher's configuration folds its rarely changed fields.
test('advanced runtime settings fold into a closed Advanced at the end of their own section, with no divider', async t => {
  const html = await card(t, { id: 't', enabled: true, config: [], values: {}, settings: [
    { key: 'trackingLibrary', label: 'Tracking library', type: 'text', default: '', section: 'Tracking' },
    { key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '', section: 'Tracking', advanced: true },
    { key: 'interactionArea', label: 'Interaction area', type: 'text', default: '', advanced: true },
    { key: 'takeTurns', label: 'Take turns with rendering on GPU', type: 'boolean', default: false, section: 'Tracking' },
    { key: 'minCameras', label: 'Minimum cameras', type: 'number', default: 0, section: 'Cameras' },
    { key: 'exposureUs', label: 'IR exposure (microseconds)', type: 'number', default: 0, section: 'Cameras' },
  ] });
  const form = html.slice(html.indexOf('<form'), html.indexOf('</form>') + '</form>'.length);
  const names = (part: string) => [...part.matchAll(/name="([^"]+)"/g)].map(match => match[1]);
  const fold = '<details class="ds-disclosure settings-advanced"><summary>Advanced</summary><div class="settings-card-fields">';
  const [tracking, rest] = form.split(fold);
  assert.ok(rest, 'one Advanced fold without a divider line');
  const [folded, after] = rest.split('</div></details>');
  assert.deepEqual(names(tracking), ['trackingLibrary', 'takeTurns'], 'Tracking keeps its other fields above the fold');
  assert.deepEqual(names(folded), ['calibrationPath', 'interactionArea'], 'the fold holds both advanced fields');
  assert.match(after, /^<h2 class="settings-section ds-section-divider">Cameras<\/h2>/, 'the fold ends Tracking, right before the Cameras heading');
  assert.deepEqual(names(after), ['minCameras', 'exposureUs']);
  assert.doesNotMatch(form, /<details[^>]* open/, 'Advanced starts collapsed');
  assert.deepEqual([...form.matchAll(/<h2 class="settings-section[^"]*">([^<]+)<\/h2>/g)].map(match => match[1]), ['Tracking', 'Cameras'], 'the fold adds no heading');
});

test('typed drafts survive a redraw', async t => {
  const { drafts } = await markup(t);
  drafts.set('w', { productionBranch: 'pages' });
  try { assert.match(await card(t, plugin({ configValues: { productionBranch: 'main' } })), /name="productionBranch"[^>]*value="pages"|value="pages"[^>]*name="productionBranch"/); }
  finally { drafts.clear(); }
});

test('configuration not tied to a setting renders as its own block', async t => {
  const html = await card(t, plugin({ settings: [], values: {}, config: [{ key: 'region', label: 'Region', type: 'text', default: '' }] }));
  assert.match(html, /<div class="settings-config">[^]*form="plugin-config-w-general"[^]*name="region"|<div class="settings-config">[^]*name="region"[^]*form="plugin-config-w-general"/);
  assert.match(html, /id="plugin-config-w-general"[^>]*data-plugin-config="w"[^>]*data-config-group=""/);
});

test('disabled plugins and unreadable files keep configuration read-only and say why', async t => {
  const disabled = await card(t, plugin({ enabled: false }));
  assert.match(disabled, /<input [^>]*name="productionOrigin"[^>]*disabled=""|<input [^>]*disabled=""[^>]*name="productionOrigin"/);
  assert.doesNotMatch(disabled, /<button[^>]*>Save<\/button>/);
  const broken = await card(t, plugin({ configProblem: 'Invalid JSON in plugin config: <file>' }));
  assert.match(broken, /<p class="errors" role="alert">Invalid JSON in plugin config: &lt;file&gt;<\/p>/);
});

class ApiError extends Error {
  status: number; data: any;
  constructor(status: number, data: any) { super(data?.error); this.status = status; this.data = data; }
}

function form(values: Record<string, string | boolean>, group = 'production') {
  const controls = Object.entries(values).map(([name, value]) => typeof value === 'boolean' ? { name, checked: value, disabled: false } : { name, value, disabled: false });
  const named: any = (name: string) => controls.find(item => item.name === name);
  const elements = Object.assign([...controls], { namedItem: named });
  return { id: `plugin-config-p-${group}`, dataset: { pluginConfig: 'p', configGroup: group }, isConnected: true, controls, elements };
}
function harness(api: (method: string, url: string, body?: any) => Promise<any>, extra: Record<string, unknown> = {}) {
  const p: any = { id: 'p', enabled: true, config, values: { localhost: true, production: true }, configValues: {}, configRevision: 'absent', ...extra };
  const calls = { render: 0, projects: 0, plugins: 0, notified: 0 }, errors = new Map<string, { textContent: string; hidden: boolean }>();
  const document = { getElementById: (id: string) => { if (!errors.has(id)) errors.set(id, { textContent: '', hidden: true }); return errors.get(id); } };
  const local = new Map<string, unknown>([['p', { productionOrigin: 'typed' }]]);
  const save = new Function('state', 'api', 'ApiError', 'document', 'renderSettingsViews', 'loadProjects', 'loadManagedPlugins', 'pluginConfigDrafts', 'shownConfigFields', 'configControlValue', 'configDisabled', 'notifyPluginUi', 'pluginPaused',
    `${executable('pluginSettingInput')}\n${executable('savePluginConfig')}\nreturn savePluginConfig;`)(
    { managedPlugins: [p] }, api, ApiError, document, () => { calls.render++; }, async () => { calls.projects++; }, async () => { calls.plugins++; }, local,
    shownConfigFields, configControlValue, configDisabled, () => { calls.notified++; }, (plugin: { availability?: { state: string } }) => plugin.availability?.state === 'unavailable') as (form: unknown) => Promise<void>;
  return { plugin: p, calls, save, drafts: local, dirty: () => configIsDirty(p, local.get('p') as Record<string, unknown>), error: (id: string) => errors.get(`${id}-error`) };
}

test('Save sends only that destination\'s fields, trimmed, with the loaded revision', async () => {
  const sent: any[] = [], f = form({ productionOrigin: ' https://site.example ', productionBranch: 'main', productionTimeoutMs: '20' });
  const h = harness(async (method, url, body) => { sent.push({ method, url, body }); return { revision: 'b'.repeat(64), values: body.values }; });
  h.drafts.set('p', { productionOrigin: 'https://site.example', productionBranch: 'main', productionTimeoutMs: 20 });
  await h.save(f);
  assert.deepEqual(sent, [{ method: 'PUT', url: '/api/plugins/manage/p/config', body: { values: { productionOrigin: 'https://site.example', productionBranch: 'main', productionTimeoutMs: 20 }, revision: 'absent' } }]);
  assert.equal(h.plugin.configRevision, 'b'.repeat(64));
  assert.deepEqual({ ...h.calls, notified: 0 }, { render: 1, projects: 1, plugins: 1, notified: 0 }, 'the ready/not configured chip and publisher choices refresh');
  assert.equal(h.drafts.has('p'), false, 'a matching saved draft is cleared');
  assert.equal(h.dirty(), false, 'nothing is left unsaved');
  assert.ok(h.calls.notified > 0, 'the Not saved label is told to follow the drafts');
  assert.ok(f.controls.every(item => !item.disabled));
});

test('save preserves newer edits and unrelated destination drafts', async () => {
  const h = harness(async (_method, _url, body) => ({ revision: 'new', values: body.values }));
  const retained = { productionOrigin: 'https://newer.example', localPort: 9443 };
  h.drafts.set('p', retained);
  await h.save(form({ productionOrigin: 'https://submitted.example', productionBranch: 'main', productionTimeoutMs: '20' }));
  assert.deepEqual(h.drafts.get('p'), retained);
  assert.equal(h.dirty(), true, 'preserved edits remain Not saved');
});

test('qualified Debug shortcut configuration stays out of ordinary Settings fields', async t => {
  const html = await card(t, plugin({ id: 'bundled:debug', settings: [], values: {}, config: [{ key: 'shortcut', label: 'Shortcut', type: 'text', default: 'Ctrl+KeyD' }] }));
  assert.doesNotMatch(html, /name="shortcut"|plugin-config-bundled:debug/);
});

test('Settings sections require renderable controls, not hidden Debug shortcut metadata', () => {
  for (const id of ['debug', 'bundled:debug', 'workspace:debug']) {
    assert.equal(hasPluginSettings({ id, config: [{ key: 'shortcut' }] }), false);
  }
  assert.equal(hasPluginSettings({ id: 'empty' }), false);
  assert.equal(hasPluginSettings({ id: 'conditional', config: [{ key: 'host', shownWhen: 'production' }], values: { production: false } }), false);
  for (const controls of [{ settings: [{}] }, { panelSettings: [{}] }, { config: [{ key: 'host' }] }]) {
    assert.equal(hasPluginSettings({ id: 'configured', ...controls }), true);
  }
  assert.equal(hasPluginSettings({ id: 'bundled:debug', config: [{ key: 'shortcut' }, { key: 'host' }] }), true);
  assert.match(fn('function renderManagedPlugins'), /const hasSettings = hasPluginSettings\(p\)/);
  const listed = settingsFilters([{ id: 'broken', problem: 'x', settings: [{}] }, { id: 'empty' }, { id: 'configured', settings: [{}] }] as any[]).plugins.map((item: any) => item.id);
  assert.deepEqual(listed, ['configured'], 'Settings lists plugins with something to set and no load problem');
});

test('the Localhost row saves only Localhost, so other destinations keep their stored values', async () => {
  const sent: any[] = [];
  const h = harness(async (_m, _u, body) => { sent.push(body); return { revision: 'r'.repeat(64), values: body.values }; });
  await h.save(form({ localPort: '9443' }, 'localhost'));
  assert.deepEqual(sent[0].values, { localPort: 9443 });
});

test('invalid values show inline and stale saves reload what is on disk', async () => {
  const f = form({ productionOrigin: 'x', productionBranch: '', productionTimeoutMs: '10' });
  const invalid = harness(async () => { throw new ApiError(400, { error: 'Invalid value for Origin', details: { fields: [{ field: 'productionOrigin' }] } }); });
  await invalid.save(f);
  assert.equal(invalid.error(f.id)!.hidden, false); assert.match(invalid.error(f.id)!.textContent, /Invalid value/);
  assert.equal(invalid.calls.render, 0, 'typed values are kept');

  const stale = harness(async (method) => {
    if (method === 'GET') return { revision: 'c'.repeat(64), values: { productionOrigin: 'https://other.example' } };
    throw new ApiError(409, { error: 'The configuration changed on disk; reload it before saving', details: { stale: 'config' } });
  });
  const g = form({ productionOrigin: 'https://mine.example', productionBranch: '', productionTimeoutMs: '10' });
  await stale.save(g);
  assert.equal(stale.plugin.configRevision, 'c'.repeat(64));
  assert.equal(stale.plugin.configValues.productionOrigin, 'https://other.example');
  assert.equal(stale.calls.render, 1);
  assert.match(stale.error(g.id)!.textContent, /changed on disk/);
});

test('switches save instantly, configuration fields only remember drafts, and a destination switch redraws', () => {
  assert.match(fn('async function onSettingsChange'), /target\.form === form\) return whilePluginSaving\(form\.dataset\.pluginSettings!, \(\) => savePluginSettings\(form\)\);[^\n]*\/\/ not a configuration field inside a destination row/);
  assert.match(source, /host\.addEventListener\('input', rememberConfigDraft\)/);
  const save = fn('async function savePluginSettings');
  assert.match(save, /if \(plugin\.config\?\.some\(\(setting: PluginSetting\) => setting\.shownWhen\)\) \{\n\s+\/\/[^\n]*\n\s+await loadManagedPlugins\(\)\.catch\(\(\) => \{\}\);\n\s+renderSettingsViews\(\);/);
  assert.match(save, /if \(!control\.form \|\| control\.form === form\) control\.disabled = true/, 'configuration controls are left alone');
});

test('unconfigured publishers are named "(not configured)" instead of their placeholder host', () => {
  const name = new Function(`${executable('publisherDisplayName')}\nreturn publisherDisplayName;`)() as (item: unknown) => string;
  assert.equal(name({ name: 'production-web', label: 'Production', origin: '', configured: false }), 'Production (not configured)');
  assert.equal(name({ name: 'production-web', origin: '', configured: false }), 'production-web (not configured)');
  assert.equal(name({ name: 'local-test', label: 'Localhost', origin: 'https://127.0.0.1:8443', configured: true }), '127.0.0.1');
});

test('the Publish card explains a missing configuration and links to that plugin in Settings', () => {
  const fields = fn('function publicationModel');
  assert.match(fields, /selectedItem\?\.configured === false/);
  assert.match(fields, /Publisher not configured/);
  assert.match(fields, /configureHref: selectedItem\.settingsModule \? `\/settings\/\?module=\$\{encodeURIComponent\(selectedItem\.settingsModule\)\}` : null/);
  assert.match(fields, /\{ tone: 'warn', title: 'Publisher not configured'/, 'not configured is the warning variant');
  assert.match(fields, /\{ tone: 'error', title: statusTitle/, 'a failure keeps the error variant');
  assert.match(fields, /result: configure \?\? failure/);
  assert.match(fields, /const canPublish = !!selectedPublisher && info\.available/, 'the server marks an unconfigured selection unavailable, which disables Publish');
  assert.match(fn('function renderGlobalSettings'), /plugins\.find\(\(plugin\) => plugin\.key === requestedModule\)\?\.id/, 'Settings accepts the linked plugin key');
});

const signedOut = { configured: false, problem: 'Sign in to Azure in Settings to publish here.', publisher: 'azure', account: { state: 'signedOut' } };
const azurePlugin = (status: Record<string, unknown>, extra: Record<string, unknown> = {}) => plugin({
  id: 'bundled:publisher-azure', settings: [{ key: 'azure', label: 'Azure', type: 'boolean', default: false }], values: { azure: true },
  config: [{ key: 'subscription', label: 'Subscription', type: 'text', default: '', shownWhen: 'azure' }], destinationStatus: { azure: status }, ...extra });

test('a publisher with an account shows one account row with Sign in, Sign out or its problem', async t => {
  const out = await card(t, azurePlugin(signedOut));
  assert.match(out, /data-publisher-access="azure" data-access-state="signedOut"/);
  assert.match(out, /<strong>Not signed in<\/strong>/);
  assert.match(out, /<button type="button" class="action-button" data-publisher-action="sign-in" data-publisher="azure"[^>]*>Sign in<\/button>/);
  assert.doesNotMatch(out, /settings-destination-problem/, 'the row already says what is missing');
  assert.ok(out.indexOf('data-publisher-access') < out.indexOf('name="subscription"'), 'the account row is above the fields');
  const signedIn = await card(t, azurePlugin({ configured: true, publisher: 'azure', account: { state: 'signedIn', name: 'you@company.example', detail: 'Contoso' } }));
  assert.match(signedIn, /<strong>you@company\.example<\/strong><span class="ds-help">Contoso\.<\/span>/);
  assert.match(signedIn, /data-publisher-action="sign-out"[^>]*>Sign out<\/button>/);
  const unavailable = await card(t, azurePlugin({ configured: false, problem: 'x', publisher: 'azure', account: { state: 'unavailable', problem: 'The Azure tool did not answer.' } }));
  assert.match(unavailable, /Sign-in unavailable[^]*The Azure tool did not answer\./);
  assert.doesNotMatch(unavailable, /data-publisher-action=/, 'no Sign in while the account is unavailable');
  busy.set('azure', 'sign-in');
  assert.match(await card(t, azurePlugin(signedOut)), /data-publisher-action="sign-in"[^>]*aria-busy="true"[^>]*disabled=""|data-publisher-action="sign-in"[^>]*disabled=""[^>]*aria-busy="true"/, 'a running sign-in keeps its button busy');
  busy.clear();
});

test('a missing prerequisite shows Install with the Prerequisite chip, and a blocked one only the reason', async t => {
  const required = await card(t, azurePlugin({ configured: false, problem: 'Install', publisher: 'azure', setup: { state: 'setup-required', reason: 'The Azure command-line tool is not installed.' } }));
  assert.match(required, /<button type="button" class="ds-setup-install" data-publisher-action="setup" data-publisher="azure"\s*><span>Install<\/span><\/button><span class="state busy">Prerequisite<\/span>/);
  assert.match(required, /The Azure command-line tool is not installed\./);
  assert.doesNotMatch(required, /data-publisher-action="sign-in"/, 'Install replaces the account row');
  const blocked = await card(t, azurePlugin({ configured: false, problem: 'x', publisher: 'azure', setup: { state: 'blocked', reason: 'No package manager on this computer.' } }));
  assert.match(blocked, /data-access-state="blocked"[^]*<span class="state busy">Prerequisite<\/span>[^]*No package manager on this computer\./);
  assert.doesNotMatch(blocked, /data-publisher-action/, 'no Install when it cannot be installed');
  const plain = await card(t, azurePlugin({ configured: true, publisher: 'plain' }));
  assert.doesNotMatch(plain, /data-publisher-access/, 'a publisher without account or setup gets no row');
});

test('the result block has a warning and an error variant, both in the normal text colour', () => {
  const warn = publicationResultHtml({ tone: 'warn', title: 'Publisher not configured', message: 'Sign in to Azure in Settings to publish here.', configureHref: '/settings/?module=bundled%3Apublisher-azure' });
  assert.match(warn, /^<div class="publication-result warn" role="status" >/);
  assert.match(warn, /<span class="publication-result-text">Sign in to Azure in Settings to publish here\.<\/span><a class="publication-configure" href="\/settings\/\?module=bundled%3Apublisher-azure">Configure…<\/a>/);
  const error = publicationResultHtml({ tone: 'error', title: 'Not served right now', message: 'The site <did> not answer' });
  assert.match(error, /^<div class="publication-result error"/);
  assert.match(error, /The site &lt;did&gt; not answer/);
  assert.doesNotMatch(warn + error, /field-error|ds-help/, 'no red or muted text');
  const css = readFileSync(path.resolve(import.meta.dirname, '..', 'ui', 'pages/style.css'), 'utf8');
  assert.match(css, /\.publication-result\.warn \{ border-color: var\(--ds-warning\); \}/);
  assert.match(css, /\.publication-result\.error \{ border-color: var\(--ds-error\); \}/);
  assert.match(css, /\.publication-result-text \{[^}]*color: var\(--text\)/);
});

test('the Publisher dropdown marks a destination that cannot publish yet with the warning mark', () => {
  const fields = fn('function publicationModel');
  assert.match(fields, /const unconfigured = info\.publishers\.find\(\(item\) => item\.name === name\)\?\.configured === false;\n\s+return \[name, unconfigured \? 'warn' : destination\?\.state === 'published' \? 'ok' : destination\?\.state === 'failed' \? 'warn' : null\];/);
  // The same mapping, evaluated: signed out → warn, live → ok, ready without this app → no mark.
  const marks = (publishers: Array<{ name: string; configured: boolean }>, states: Record<string, string>) => Object.fromEntries(publishers.map(({ name, configured }) =>
    [name, !configured ? 'warn' : states[name] === 'published' ? 'ok' : states[name] === 'failed' ? 'warn' : null]).filter(([, mark]) => mark));
  assert.deepEqual(marks([{ name: 'local', configured: true }, { name: 'prod', configured: true }, { name: 'azure', configured: false }], { local: 'published', prod: 'unpublished' }), { local: 'ok', azure: 'warn' });
});

test('a choice field shows the plugin\'s options, flags a saved value no longer offered and waits for its dependency', async t => {
  const fields = [{ key: 'subscription', label: 'Subscription', type: 'choice' }, { key: 'storage', label: 'Storage account', type: 'choice', dependsOn: ['subscription'] }];
  const p = { id: 'bundled:publisher-azure', enabled: true, settings: [], values: {}, config: fields, configValues: { subscription: 's1', storage: 'gone' } };
  const { drafts } = await markup(t);
  const draw = (entry: unknown) => card(t, p, { ...noChoices(), choice: (_plugin, setting) => setting.key === 'storage' ? entry : undefined });
  const storage = (html: string) => html.slice(html.indexOf('Storage account'));
  // First draw: the plugin has not answered yet.
  const loading = storage(await draw({ loading: true, options: [], problem: '' }));
  assert.match(loading, /Refreshing/);
  // Loaded: the offered options plus the saved value, flagged.
  const loaded = storage(await draw({ loading: false, options: [{ value: 'xrdemoapps', label: 'xrdemoapps', detail: 'West Europe' }], problem: '' }));
  assert.match(loaded, /gone \(not offered\)/);
  assert.match(loaded, /West Europe/);
  assert.match(loaded, /no longer offered/);
  assert.match(loaded, /<button[^>]*aria-invalid="true"[^>]*data-choice-stale=""|<button[^>]*data-choice-stale=""[^>]*aria-invalid="true"/);
  // A changed dependency has its own answer: the plugin's problem becomes the hint and the field stays empty.
  drafts.set(p.id, { subscription: 's2', storage: '' });
  try {
    const empty = storage(await draw({ loading: false, options: [], problem: 'No storage accounts in this subscription.' }));
    assert.match(empty, /No storage accounts in this subscription\./);
    assert.doesNotMatch(empty, /data-choice-stale/);
    // Without its dependency the field waits and says what to choose first.
    drafts.set(p.id, { subscription: '' });
    assert.match(storage(await draw(undefined)), /Choose Subscription first\./);
  } finally { drafts.clear(); }
  assert.match(fn('function rememberConfigDraft'), /item\.type === 'choice' && item\.dependsOn\?\.includes\(setting\.key\)/, 'a committed dependency change reloads its dependents');
  assert.match(fn('async function loadConfigChoices'), /if \(value && !configChoiceCache\.get\(cacheKey\)!\.options\.some\(\(option\) => option\.value === value\)\) \{\n\s+pluginConfigDrafts\.set\(plugin\.id, \{ \.\.\.pluginConfigDrafts\.get\(plugin\.id\), \[setting\.key\]: '' \}\);/, 'and clears a value no longer offered');
});

test('a setup step after sign-in keeps the account row and names its action; a ready destination shows its site address', async t => {
  const hosting = await card(t, azurePlugin({ configured: false, problem: 'x', publisher: 'azure', account: { state: 'signedIn', name: 'you@company.example' },
    setup: { state: 'setup-required', reason: 'Static website hosting is off for xrdemoapps.', action: 'Enable website hosting' } }));
  assert.ok(hosting.indexOf('data-access-state="signedIn"') >= 0 && hosting.indexOf('data-access-state="signedIn"') < hosting.indexOf('data-access-state="setup-required"'), 'account row above the step');
  assert.match(hosting, /data-publisher-action="setup" data-publisher="azure"\s*><span>Enable website hosting<\/span><\/button><span class="state busy">Prerequisite<\/span>/);
  const toolMissing = await card(t, azurePlugin({ configured: false, problem: 'x', publisher: 'azure', account: { state: 'unavailable', problem: 'The Azure command-line tool is not installed.' }, setup: { state: 'setup-required', reason: 'Install it.' } }));
  assert.doesNotMatch(toolMissing, /Sign-in unavailable/, 'a missing tool replaces the account row');
  const ready = await card(t, azurePlugin({ configured: true, origin: 'https://xrdemoapps.z6.web.core.windows.net', publisher: 'azure', account: { state: 'signedIn', name: 'you@company.example' } }));
  assert.match(ready, /<span class="settings-account-label">Site address<\/span><div class="settings-account-who"><span class="settings-account-text">https:\/\/xrdemoapps\.z6\.web\.core\.windows\.net<\/span>/);
});
