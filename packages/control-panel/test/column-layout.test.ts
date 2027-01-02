import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { iconSvg } from '../ui/design-system/design-system.js';
import { navigateTab } from '../ui/design-system/enhancers/tab-reorder.js';
import { appSourceSync, pluginPagesSourceSync } from './app-source.ts';

const read = (name: string) => readFileSync(new URL(`../ui/${name}`, import.meta.url), 'utf8');
const app = appSourceSync();
const css = read('pages/style.css');
const shared = read('design-system/design-system.css');

test('console labels and ordering match the visible actions', () => {
  const html = read('pages/index.html'), consoleSource = read('features/console/console.ts');
  assert.match(consoleSource, /export const CONSOLE_TABS(?:: readonly string\[\])? = Object\.freeze\(\['jobs', 'log', 'debug'\]\);/, 'Jobs, Logs, Debug');
  assert.match(consoleSource, /const TAB_LABELS(?:: Record<string, string>)? = \{ jobs: 'Jobs', log: 'Logs', debug: 'Debug' \};/);
  assert.doesNotMatch(html, /<h2>Analytics<\/h2>|id="camera-toggle"/);
  assert.doesNotMatch(html, /<h2>Running<\/h2>/);
  assert.doesNotMatch(html, /activity-tab|id="log-card"/, 'the Apps page has no Activity card of its own');
  assert.match(consoleSource, /navigateTab\(event, button\)/);
  const children = ['Debug', 'Jobs', 'Logs'].map(label => ({ label, getAttribute: () => 'tab' }));
  const button = Object.assign(children[1], { parentElement: { children } });
  for (const [key, expected] of [['Home', 'Debug'], ['End', 'Logs']]) {
    let prevented = false;
    assert.equal(navigateTab({ key, preventDefault() { prevented = true; } }, button)?.label, expected);
    assert.ok(prevented, `${key} does not scroll the page`);
  }
  // Run's one button is the header's Start (syncRunDock): it has a tooltip only for Start, Stop with the running app or why it cannot run.
  assert.match(app, /const title = state\.lastKnown \? 'Refreshing' : running \? `Stop \$\{runApp\.name\}` : noQuest \?\? blocker \?\? 'Start';/);
});

test('folder glyph is optically raised without moving its SVG container', () => {
  const folder = iconSvg('folder');
  assert.match(folder, /^<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">/);
  assert.match(folder, /<path transform="translate\(0 -1\)"/);
  assert.doesNotMatch(iconSvg('code'), /transform=/);
});

test('column headings share responsive sticky offsets and section-label alignment', () => {
  assert.match(shared, /--ds-workspace-sticky-top: calc\(var\(--ds-app-bar-height, var\(--top-h\)\) \+ var\(--ds-workspace-block-start\)\)/);
  for (const [selector, source] of [['.settings-module-heading, .settings-owner-heading', css], ['.ds-workspace-sidebar', shared]]) {
    const rule = source.slice(source.indexOf(`${selector} {`)).split('}')[0];
    assert.match(rule, /top: var\(--ds-workspace-sticky-top\)/);
    assert.doesNotMatch(rule, /(?:top: calc\(var\(--top-h\) \+ 20px\)|0 -20px)/);
  }
  assert.match(shared, /\.ds-sidebar-list-section > \.ds-sidebar-list-label \{\s*position: sticky; top: 0;/, 'section headings stick to the list scrollport');
  assert.doesNotMatch(app, /<span>Plugins<\/span><\/div>/, 'the Plugins sidebar starts with its Core and Custom sections');
  assert.doesNotMatch(app, /<span>Module<\/span>/, 'the Settings sidebar starts with All and its Core and Custom sections');
  assert.match(pluginPagesSourceSync(), /className="settings-owner-heading ds-card-heading"/);
  assert.doesNotMatch(css, /^\.settings-owner-heading \{[^}]*align-items: center/m, 'outside a card the owner heading keeps baseline alignment');
  assert.match(css, /\.nav-tabs\.ds-section-label \{ flex: none; \}/);
});

test('folder actions live in Project tools, preserve surface targets and remain available without a manifest', () => {
  const source = app.slice(app.indexOf('function projectFolderAction(p)'), app.indexOf('/** The tools menu stays open across a redraw'));
  const calls: unknown[] = [];
  const action = new Function('p', 'surface', 'api', 'projectUrl', `const projectSurface=()=>surface;${source};return projectFolderAction(p);`);
  const get = (surface: string, available: boolean, manifest: unknown = { kind: 'app' }) => action({ id: 'sample', manifest, packaging: { available, channel: 'desktop' } }, surface, (...args: unknown[]) => calls.push(args), (id: string) => `/api/projects/${id}`);
  for (const available of [false, true]) {
    assert.equal(get('publish', available), null, 'Publish has no folder action');
    const run = get('display', available), build = get('build', available);
    assert.equal(run.id, 'open-dir'); assert.equal(run.label, 'Open project folder…'); run.open();
    assert.deepEqual(calls.pop(), ['POST', '/api/projects/sample/open-folder']);
    assert.equal(build.id, available ? 'out-path' : 'open-dir');
    assert.equal(build.label, available ? 'Open package folder…' : 'Open project folder…'); build.open();
    assert.deepEqual(calls.pop(), available ? ['POST', '/api/packages/open-folder', { channel: 'desktop' }] : ['POST', '/api/projects/sample/open-folder']);
    assert.equal(get('publish', available, null).id, 'open-dir', 'a manifest-less project still offers its folder');
  }
});
