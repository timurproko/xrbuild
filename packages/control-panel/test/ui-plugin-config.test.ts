import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { publicationResultHtml, publisherAccessExplains, publisherAccessHtml } from '../ui/publisher-account.js';

const source = (await fs.readFile(path.resolve(import.meta.dirname, '..', 'ui', 'app.js'), 'utf8')).replace(/\r\n/g, '\n');
const fn = (name: string) => { const start = source.indexOf(`${name}(`); assert.ok(start >= 0, name); return source.slice(start, source.indexOf('\n}\n', start) + 2); };
const constant = (name: string) => { const start = source.indexOf(`const ${name} =`); assert.ok(start >= 0, name); return source.slice(start, source.indexOf(';\n', start) + 2); };
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const renderField = (label: string, control: string) => `<label>${label}${control}</label>`;
const field = () => '<select></select>';
const drafts = new Map<string, Record<string, unknown>>();
const configSource = [constant('debugShortcutField'), fn('function shownConfigFields'), fn('function hasPluginSettings'), fn('function configGroupFields'), constant('configFormId'), constant('configDisabled'),
  fn('function configControlValue'), fn('function pluginSettingControl'), fn('function configControl'), fn('function configBody'),
  fn('function destinationRow'), fn('function generalConfigBlock'), fn('function configForms'), fn('function pluginSettingsForm')].join('\n');
const busy = new Map<string, string>();
const ui = new Function('esc', 'renderField', 'field', 'pluginConfigDrafts', 'publisherAccessHtml', 'publisherAccessExplains', 'publisherBusy', `${configSource}\nreturn { pluginSettingsForm, generalConfigBlock, configForms, hasPluginSettings };`)(
  esc, renderField, field, drafts, publisherAccessHtml, publisherAccessExplains, (name: string) => busy.get(name) ?? null) as {
  hasPluginSettings(plugin: unknown): boolean;
  pluginSettingsForm(plugin: unknown, scope: string, fields: unknown[], values: Record<string, unknown>): string;
  generalConfigBlock(plugin: unknown): string;
  configForms(plugin: unknown): string;
};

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
const card = (p: any) => ui.pluginSettingsForm(p, 'settings', p.settings, p.values) + ui.generalConfigBlock(p) + ui.configForms(p);

test('each destination is one row with its name, description, status and switch', () => {
  const html = card(plugin({ destinationStatus: { localhost: { configured: true }, production: { configured: false, problem: 'Configure production in Settings' } } }));
  assert.deepEqual([...html.matchAll(/data-destination="([^"]+)"/g)].map(m => m[1]), ['localhost', 'production']);
  assert.match(html, /<h2 class="settings-section">Localhost<\/h2><span class="xrb-help">Test on this computer\.<\/span>/);
  assert.match(html, /<span class="state ok">ready<\/span>/);
  assert.match(html, /<span class="state busy" title="Configure production in Settings">not configured<\/span>/);
  assert.match(html, /<label class="xrb-switch"><input type="checkbox" role="switch" name="production" aria-label="Production" checked/);
  assert.match(html, /<p class="xrb-help settings-destination-problem">Configure production in Settings<\/p>/);
  assert.doesNotMatch(html, /xrb-tabs|<label class="toggle"><input type="checkbox" name="production"/, 'no tabs and no duplicate checkbox');
  assert.match(html, /<section class="settings-destination " data-destination="localhost">/, 'the first section has no divider');
  assert.match(html, /<section class="settings-destination xrb-section-divider" data-destination="production">/, 'later sections use the shared divider, not a border');
});

test('a destination that is off shows only its row; its fields and form are not rendered', () => {
  const html = card(plugin({ values: { localhost: true, production: false } }));
  assert.match(html, /<section class="settings-destination xrb-section-divider" data-destination="production">/);
  assert.doesNotMatch(html, /productionOrigin|plugin-config-w-production/);
  assert.match(html, /id="plugin-config-w-localhost" data-plugin-config="w" data-config-group="localhost" hidden/);
});

test('configuration fields belong to their destination form, with Advanced folded and a Save per row', () => {
  const html = card(plugin({ configValues: { productionOrigin: 'https://site.example' } }));
  assert.match(html, /form="plugin-config-w-production" name="productionOrigin" value="https:\/\/site\.example"/);
  assert.match(html, /<details class="xrb-disclosure settings-config-advanced"><summary>Advanced<\/summary><div class="settings-card-fields">[^]*name="productionTimeoutMs"/);
  assert.doesNotMatch(html.slice(0, html.indexOf('<details')), /name="productionTimeoutMs"/, 'advanced fields stay folded');
  assert.equal([...html.matchAll(/<button type="submit" form="plugin-config-w-(localhost|production)" class="action-button" >Save<\/button>/g)].length, 2);
  assert.match(html, /id="plugin-config-w-production-error" data-config-error/);
});

test('typed drafts survive a redraw', () => {
  drafts.set('w', { productionBranch: 'pages' });
  assert.match(card(plugin({ configValues: { productionBranch: 'main' } })), /name="productionBranch" value="pages"/);
  drafts.clear();
});

test('configuration not tied to a setting renders as its own block', () => {
  const p = plugin({ settings: [], values: {}, config: [{ key: 'region', label: 'Region', type: 'text', default: '' }] });
  const html = card(p);
  assert.match(html, /<div class="settings-config">[^]*form="plugin-config-w-general" name="region"/);
  assert.match(html, /id="plugin-config-w-general" data-plugin-config="w" data-config-group=""/);
});

test('disabled plugins and unreadable files keep configuration read-only and say why', () => {
  const disabled = card(plugin({ enabled: false }));
  assert.match(disabled, /name="productionOrigin" value=""\s+disabled/);
  assert.match(disabled, /<button type="submit" form="plugin-config-w-production" class="action-button" disabled>Save<\/button>/);
  const broken = card(plugin({ configProblem: 'Invalid JSON in plugin config: <file>' }));
  assert.match(broken, /<p class="errors" role="alert">Invalid JSON in plugin config: &lt;file&gt;<\/p>/);
  assert.match(broken, /class="action-button" disabled>Save/);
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
  const calls = { render: 0, projects: 0, plugins: 0 }, errors = new Map<string, { textContent: string; hidden: boolean }>();
  const dirtyLabel = { hidden: false }, card = { dataset: { settingsOwner: p.id }, querySelector: (selector: string) => selector === '[data-settings-unsaved]' ? dirtyLabel : null };
  const document = { querySelectorAll: (selector: string) => selector === '[data-settings-owner]' ? [card] : [], getElementById: (id: string) => { if (!errors.has(id)) errors.set(id, { textContent: '', hidden: true }); return errors.get(id); } };
  const local = new Map<string, unknown>([['p', { productionOrigin: 'typed' }]]);
  const save = new Function('state', 'api', 'ApiError', 'document', 'renderSettingsViews', 'loadProjects', 'loadManagedPlugins', 'pluginConfigDrafts',
    `${[constant('debugShortcutField'), fn('function shownConfigFields'), constant('configDisabled'), fn('function configControlValue'), fn('function configIsDirty'), fn('function refreshConfigDirty'), fn('async function savePluginConfig')].join('\n')}\nreturn savePluginConfig;`)(
    { managedPlugins: [p] }, api, ApiError, document, () => { calls.render++; }, async () => { calls.projects++; }, async () => { calls.plugins++; }, local) as (form: unknown) => Promise<void>;
  return { plugin: p, calls, save, drafts: local, dirtyLabel, error: (id: string) => errors.get(`${id}-error`) };
}

test('Save sends only that destination\'s fields, trimmed, with the loaded revision', async () => {
  const sent: any[] = [], f = form({ productionOrigin: ' https://site.example ', productionBranch: 'main', productionTimeoutMs: '20' });
  const h = harness(async (method, url, body) => { sent.push({ method, url, body }); return { revision: 'b'.repeat(64), values: body.values }; });
  h.drafts.set('p', { productionOrigin: 'https://site.example', productionBranch: 'main', productionTimeoutMs: 20 });
  await h.save(f);
  assert.deepEqual(sent, [{ method: 'PUT', url: '/api/plugins/manage/p/config', body: { values: { productionOrigin: 'https://site.example', productionBranch: 'main', productionTimeoutMs: 20 }, revision: 'absent' } }]);
  assert.equal(h.plugin.configRevision, 'b'.repeat(64));
  assert.deepEqual(h.calls, { render: 1, projects: 1, plugins: 1 }, 'the ready/not configured chip and publisher choices refresh');
  assert.equal(h.drafts.has('p'), false, 'a matching saved draft is cleared');
  assert.equal(h.dirtyLabel.hidden, true, 'the real dirty-state helper hides the saved indicator');
  assert.ok(f.controls.every(item => !item.disabled));
});

test('save preserves newer edits and unrelated destination drafts', async () => {
  const h = harness(async (_method, _url, body) => ({ revision: 'new', values: body.values }));
  const retained = { productionOrigin: 'https://newer.example', localPort: 9443 };
  h.drafts.set('p', retained);
  await h.save(form({ productionOrigin: 'https://submitted.example', productionBranch: 'main', productionTimeoutMs: '20' }));
  assert.deepEqual(h.drafts.get('p'), retained);
  assert.equal(h.dirtyLabel.hidden, false, 'preserved edits remain Not saved');
});

test('qualified Debug shortcut configuration stays out of ordinary Settings fields', () => {
  const html = card(plugin({ id: 'bundled:debug', settings: [], values: {}, config: [{ key: 'shortcut', label: 'Shortcut', type: 'text', default: 'Ctrl+KeyD' }] }));
  assert.doesNotMatch(html, /name="shortcut"|plugin-config-bundled:debug/);
});

test('Settings sections require renderable controls, not hidden Debug shortcut metadata', () => {
  for (const id of ['debug', 'bundled:debug', 'workspace:debug']) {
    assert.equal(ui.hasPluginSettings({ id, config: [{ key: 'shortcut' }] }), false);
  }
  assert.equal(ui.hasPluginSettings({ id: 'empty' }), false);
  assert.equal(ui.hasPluginSettings({ id: 'conditional', config: [{ key: 'host', shownWhen: 'production' }], values: { production: false } }), false);
  for (const controls of [{ settings: [{}] }, { panelSettings: [{}] }, { config: [{ key: 'host' }] }]) {
    assert.equal(ui.hasPluginSettings({ id: 'configured', ...controls }), true);
  }
  assert.equal(ui.hasPluginSettings({ id: 'bundled:debug', config: [{ key: 'shortcut' }, { key: 'host' }] }), true);
  assert.match(fn('function renderManagedPlugins'), /const hasSettings = hasPluginSettings\(p\)/);
  assert.match(fn('function renderGlobalSettings'), /!plugin\.problem && hasPluginSettings\(plugin\)/);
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
  const render = fn('function renderGlobalSettings');
  assert.match(render, /if \(event\.target\.form !== form\) return; \/\/ a configuration field inside a destination row/);
  assert.match(render, /addEventListener\('input', rememberConfigDraft\)/);
  const save = fn('async function savePluginSettings');
  assert.match(save, /if \(plugin\.config\?\.some\(\(setting\) => setting\.shownWhen\)\) \{\n\s+\/\/[^\n]*\n\s+await loadManagedPlugins\(\)\.catch\(\(\) => \{\}\);\n\s+renderSettingsViews\(\);/);
  assert.match(save, /if \(!control\.form \|\| control\.form === form\) control\.disabled = true/, 'configuration controls are left alone');
});

test('unconfigured publishers are named "(not configured)" instead of their placeholder host', () => {
  const name = new Function(`${fn('function publisherDisplayName')}\nreturn publisherDisplayName;`)() as (item: unknown) => string;
  assert.equal(name({ name: 'production-web', label: 'Production', origin: '', configured: false }), 'Production (not configured)');
  assert.equal(name({ name: 'production-web', origin: '', configured: false }), 'production-web (not configured)');
  assert.equal(name({ name: 'local-test', label: 'Localhost', origin: 'https://127.0.0.1:8443', configured: true }), '127.0.0.1');
});

test('the Publish card explains a missing configuration and links to that plugin in Settings', () => {
  const fields = fn('function publicationFields');
  assert.match(fields, /selectedItem\?\.configured === false/);
  assert.match(fields, /Publisher not configured/);
  assert.match(fields, /configureHref: selectedItem\.settingsModule \? `\/settings\/\?module=\$\{encodeURIComponent\(selectedItem\.settingsModule\)\}` : null/);
  assert.match(fields, /publicationResultHtml\(\{ tone: 'warn', title: 'Publisher not configured'/, 'not configured is the warning variant');
  assert.match(fields, /publicationResultHtml\(\{ tone: 'error', title: statusTitle/, 'a failure keeps the error variant');
  assert.match(fields, /const result = configure \|\| failure;/);
  assert.match(fields, /const canPublish = !!selectedPublisher && info\.available/, 'the server marks an unconfigured selection unavailable, which disables Publish');
  assert.match(fn('function renderGlobalSettings'), /plugins\.find\(\(plugin\) => plugin\.key === requestedModule\)\?\.id/, 'Settings accepts the linked plugin key');
});

const signedOut = { configured: false, problem: 'Sign in to Azure in Settings to publish here.', publisher: 'azure', account: { state: 'signedOut' } };
const azurePlugin = (status: Record<string, unknown>, extra: Record<string, unknown> = {}) => plugin({
  id: 'bundled:publisher-azure', settings: [{ key: 'azure', label: 'Azure', type: 'boolean', default: false }], values: { azure: true },
  config: [{ key: 'subscription', label: 'Subscription', type: 'text', default: '', shownWhen: 'azure' }], destinationStatus: { azure: status }, ...extra });

test('a publisher with an account shows one account row with Sign in, Sign out or its problem', () => {
  const out = card(azurePlugin(signedOut));
  assert.match(out, /data-publisher-access="azure" data-access-state="signedOut"/);
  assert.match(out, /<strong>Not signed in<\/strong>/);
  assert.match(out, /<button type="button" class="action-button" data-publisher-action="sign-in" data-publisher="azure"[^>]*>Sign in<\/button>/);
  assert.doesNotMatch(out, /settings-destination-problem/, 'the row already says what is missing');
  assert.ok(out.indexOf('data-publisher-access') < out.indexOf('name="subscription"'), 'the account row is above the fields');
  const signedIn = card(azurePlugin({ configured: true, publisher: 'azure', account: { state: 'signedIn', name: 'you@company.example', detail: 'Contoso' } }));
  assert.match(signedIn, /<strong>you@company\.example<\/strong><span class="xrb-help">Contoso<\/span>/);
  assert.match(signedIn, /data-publisher-action="sign-out"[^>]*>Sign out<\/button>/);
  const unavailable = card(azurePlugin({ configured: false, problem: 'x', publisher: 'azure', account: { state: 'unavailable', problem: 'The Azure tool did not answer.' } }));
  assert.match(unavailable, /Sign-in unavailable[^]*The Azure tool did not answer\./);
  assert.doesNotMatch(unavailable, /data-publisher-action=/, 'no Sign in while the account is unavailable');
  busy.set('azure', 'sign-in');
  assert.match(card(azurePlugin(signedOut)), /data-publisher-action="sign-in" data-publisher="azure" aria-busy="true" disabled/, 'a running sign-in keeps its button busy');
  busy.clear();
});

test('a missing prerequisite shows Install with the Prerequisite chip, and a blocked one only the reason', () => {
  const required = card(azurePlugin({ configured: false, problem: 'Install', publisher: 'azure', setup: { state: 'setup-required', reason: 'The Azure command-line tool is not installed.' } }));
  assert.match(required, /<button type="button" class="xrb-setup-install" data-publisher-action="setup" data-publisher="azure"\s*><span>Install<\/span><\/button><span class="state busy">Prerequisite<\/span>/);
  assert.match(required, /The Azure command-line tool is not installed\./);
  assert.doesNotMatch(required, /data-publisher-action="sign-in"/, 'Install replaces the account row');
  const blocked = card(azurePlugin({ configured: false, problem: 'x', publisher: 'azure', setup: { state: 'blocked', reason: 'No package manager on this computer.' } }));
  assert.match(blocked, /data-access-state="blocked"[^]*<span class="state busy">Prerequisite<\/span>[^]*No package manager on this computer\./);
  assert.doesNotMatch(blocked, /data-publisher-action/, 'no Install when it cannot be installed');
  assert.equal(publisherAccessHtml({ configured: true, publisher: 'plain' }), '', 'a publisher without account or setup gets no row');
});

test('the result block has a warning and an error variant, both in the normal text colour', () => {
  const warn = publicationResultHtml({ tone: 'warn', title: 'Publisher not configured', message: 'Sign in to Azure in Settings to publish here.', configureHref: '/settings/?module=bundled%3Apublisher-azure' });
  assert.match(warn, /^<div class="publication-result warn" role="status" >/);
  assert.match(warn, /<span class="publication-result-text">Sign in to Azure in Settings to publish here\.<\/span><a class="publication-configure" href="\/settings\/\?module=bundled%3Apublisher-azure">Configure…<\/a>/);
  const error = publicationResultHtml({ tone: 'error', title: 'Not served right now', message: 'The site <did> not answer' });
  assert.match(error, /^<div class="publication-result error"/);
  assert.match(error, /The site &lt;did&gt; not answer/);
  assert.doesNotMatch(warn + error, /field-error|xrb-help/, 'no red or muted text');
  const css = readFileSync(path.resolve(import.meta.dirname, '..', 'ui', 'style.css'), 'utf8');
  assert.match(css, /\.publication-result\.warn \{ border-color: var\(--warn\); \}/);
  assert.match(css, /\.publication-result\.error \{ border-color: var\(--err\); \}/);
  assert.match(css, /\.publication-result-text \{[^}]*color: var\(--text\)/);
});

test('the Publisher dropdown marks a destination that cannot publish yet with the warning mark', () => {
  const fields = fn('function publicationFields');
  assert.match(fields, /const unconfigured = info\.publishers\.find\(\(item\) => item\.name === name\)\?\.configured === false;\n\s+return \[name, unconfigured \? 'warn' : destination\?\.state === 'published' \? 'ok' : destination\?\.state === 'failed' \? 'warn' : null\];/);
  // The same mapping, evaluated: signed out → warn, live → ok, ready without this app → no mark.
  const marks = (publishers: Array<{ name: string; configured: boolean }>, states: Record<string, string>) => Object.fromEntries(publishers.map(({ name, configured }) =>
    [name, !configured ? 'warn' : states[name] === 'published' ? 'ok' : states[name] === 'failed' ? 'warn' : null]).filter(([, mark]) => mark));
  assert.deepEqual(marks([{ name: 'local', configured: true }, { name: 'prod', configured: true }, { name: 'azure', configured: false }], { local: 'published', prod: 'unpublished' }), { local: 'ok', azure: 'warn' });
});

test('a choice field shows the plugin\'s options, flags a saved value no longer offered and waits for its dependency', async () => {
  const cache = new Map<string, any>(), requests: any[] = [], drafts2 = new Map<string, any>();
  const shown: any[] = [];
  const fieldStub = (label: string, name: string, value: unknown, opts: any) => { shown.push({ label, name, value, ...opts }); return `<button type="button" class="dropdown-btn" name="${name}">`; };
  const source = [constant('configDisabled'), fn('function configValueOf'), fn('function choiceDependencies'), fn('function choiceControl')].join('\n');
  const choice = new Function('esc', 'field', 'pluginConfigDrafts', 'configChoiceCache', 'loadConfigChoices', `${source}\nreturn choiceControl;`)(
    esc, fieldStub, drafts2, cache, (_plugin: unknown, setting: any, dependencies: unknown) => { requests.push([setting.key, dependencies]); }) as (plugin: unknown, setting: unknown, value: unknown) => string;
  const fields = [{ key: 'subscription', label: 'Subscription', type: 'choice' }, { key: 'storage', label: 'Storage account', type: 'choice', dependsOn: ['subscription'] }];
  const p = { id: 'bundled:publisher-azure', enabled: true, config: fields, configValues: { subscription: 's1', storage: 'gone' } };
  // First draw asks the plugin and shows Loading…
  choice(p, fields[1], 'gone');
  assert.deepEqual(requests, [['storage', { subscription: 's1' }]]);
  assert.equal(shown.at(-1).busyLabel, 'Loading…');
  // Loaded: the offered options plus the saved value, flagged.
  cache.set('bundled:publisher-azure\0storage\0{"subscription":"s1"}', { loading: false, options: [{ value: 'xrdemoapps', label: 'xrdemoapps', detail: 'West Europe' }], problem: '' });
  const html = choice(p, fields[1], 'gone');
  assert.deepEqual(shown.at(-1).options, ['xrdemoapps', 'gone']);
  assert.equal(shown.at(-1).labels.gone, 'gone (not offered)');
  assert.equal(shown.at(-1).optionDetails.xrdemoapps, 'West Europe');
  assert.match(shown.at(-1).hint, /no longer offered/);
  assert.match(html, /aria-invalid="true" data-choice-stale/);
  // A changed dependency is a new request; the plugin's problem becomes the hint and the field stays empty.
  drafts2.set(p.id, { subscription: 's2' });
  cache.set('bundled:publisher-azure\0storage\0{"subscription":"s2"}', { loading: false, options: [], problem: 'No storage accounts in this subscription.' });
  choice(p, fields[1], '');
  assert.deepEqual(shown.at(-1).options, []);
  assert.equal(shown.at(-1).hint, 'No storage accounts in this subscription.');
  assert.equal(shown.at(-1).disabled, true);
  // Without its dependency the field waits and says what to choose first.
  drafts2.set(p.id, { subscription: '' });
  choice(p, fields[1], '');
  assert.equal(shown.at(-1).hint, 'Choose Subscription first.');
  assert.equal(requests.length, 1, 'nothing is requested without the dependency');
  const remember = fn('function rememberConfigDraft');
  assert.match(remember, /item\.type === 'choice' && item\.dependsOn\?\.includes\(setting\.key\)/, 'a committed dependency change reloads its dependents');
  assert.match(fn('async function loadConfigChoices'), /if \(value && !configChoiceCache\.get\(cacheKey\)\.options\.some\(\(option\) => option\.value === value\)\) \{\n\s+pluginConfigDrafts\.set\(plugin\.id, \{ \.\.\.pluginConfigDrafts\.get\(plugin\.id\), \[setting\.key\]: '' \}\);/, 'and clears a value no longer offered');
});

test('a setup step after sign-in keeps the account row and names its action; a ready destination shows its site address', () => {
  const hosting = card(azurePlugin({ configured: false, problem: 'x', publisher: 'azure', account: { state: 'signedIn', name: 'you@company.example' },
    setup: { state: 'setup-required', reason: 'Static website hosting is off for xrdemoapps.', action: 'Enable website hosting' } }));
  assert.ok(hosting.indexOf('data-access-state="signedIn"') >= 0 && hosting.indexOf('data-access-state="signedIn"') < hosting.indexOf('data-access-state="setup-required"'), 'account row above the step');
  assert.match(hosting, /data-publisher-action="setup" data-publisher="azure"\s*><span>Enable website hosting<\/span><\/button><span class="state busy">Prerequisite<\/span>/);
  const toolMissing = card(azurePlugin({ configured: false, problem: 'x', publisher: 'azure', account: { state: 'unavailable', problem: 'The Azure command-line tool is not installed.' }, setup: { state: 'setup-required', reason: 'Install it.' } }));
  assert.doesNotMatch(toolMissing, /Sign-in unavailable/, 'a missing tool replaces the account row');
  const ready = card(azurePlugin({ configured: true, origin: 'https://xrdemoapps.z6.web.core.windows.net', publisher: 'azure', account: { state: 'signedIn', name: 'you@company.example' } }));
  assert.match(ready, /<span class="settings-account-label">Site address<\/span><div class="settings-account-who"><span class="settings-account-text">https:\/\/xrdemoapps\.z6\.web\.core\.windows\.net<\/span>/);
});
