import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { restartReason, visibleMaintenance } from '../ui/features/console/status-bar.js';
import { appCode } from './app-source.ts';
const ui = path.resolve(import.meta.dirname, '..', 'ui');

test('panel freshness updates Restart in More without displacing the Update chip', async () => {
  const app = await appCode();
  const index = await fs.readFile(path.join(ui, 'pages/index.html'), 'utf8');
  const navigation = await fs.readFile(path.join(ui, 'features/shell/navigation.js'), 'utf8');
  assert.doesNotMatch(index, /data-maintenance=/, 'no header maintenance chips');
  assert.doesNotMatch(navigation, /menu-dot/, 'no maintenance dots in the menu');
  assert.match(app, /setInterval\([^\n]*loadPanelFreshness\(\)[^\n]*, 30000\)/, 'refreshed with the host timer');
  assert.match(app, /addEventListener\('focus', \(\) => loadPanelFreshness\(\)/, 'refreshed when the page regains focus');

  // Run the real render function against a stand-in status bar.
  const start = app.indexOf('function renderPanelFreshness()');
  const source = app.slice(start, app.indexOf('\nfunction ', start + 1));
  const shown: Record<string, { needed: boolean; reason: string }> = {};
  const statusBar = { set: (id: string, value: { needed: boolean; reason: string }) => { shown[id] = value; } };
  const state: { panel: unknown } = { panel: null };
  const render = new Function('state', 'statusBar', 'restartReason', `${source}; return renderPanelFreshness;`)(state, statusBar, restartReason) as () => void;

  render();
  assert.deepEqual(shown.restart, { needed: false, reason: '' }, 'grey before the first answer');
  state.panel = { outdated: true, newestSource: 'packages/control-panel/src/http.ts' };
  render();
  assert.equal(shown.restart.needed, true);
  assert.equal(shown.restart.reason, 'Panel code changed');
  const visible = () => { const needs = { restart: shown.restart.needed, update: true }; return visibleMaintenance(needs); };
  assert.deepEqual(visible(), ['update'], 'Restart stays in More and does not displace Update');
  state.panel = { outdated: false, newestSource: null };
  render();
  assert.deepEqual(shown.restart, { needed: false, reason: '' });
  assert.deepEqual(visible(), ['update'], 'fresh panel code leaves Update as the next chip');
});
