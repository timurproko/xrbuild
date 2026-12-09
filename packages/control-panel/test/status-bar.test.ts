import assert from 'node:assert/strict';
import { test } from 'node:test';
import { latestUpdateFailed, requirePanelAssetsRestart, visibleMaintenance } from '../ui/status-bar.js';

test('only the next maintenance step shows: Update, else Rebuild, else Restart', () => {
  const all = { restart: true, rebuild: true, update: true };
  assert.deepEqual(visibleMaintenance(), []);
  assert.deepEqual(visibleMaintenance(all), ['update']);
  assert.deepEqual(visibleMaintenance({ ...all, rebuild: false }), ['update']);
  assert.deepEqual(visibleMaintenance({ ...all, update: false }), ['rebuild']);
  assert.deepEqual(visibleMaintenance({ restart: true }), ['restart']);
  assert.deepEqual(visibleMaintenance({ rebuild: true }), ['rebuild']);
});

test('a failed Update also offers the next lower needed step, and nothing more', () => {
  const failed = { updateFailed: true };
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: true, update: true }, failed), ['rebuild', 'update']);
  assert.deepEqual(visibleMaintenance({ restart: true, update: true }, failed), ['restart', 'update']);
  assert.deepEqual(visibleMaintenance({ update: true }, failed), ['update']);
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: true }, failed), ['rebuild'], 'without an available Update the ordinary rule holds');
});

test('pending browser assets use Restart before maintenance with stale UI, but a needed Rebuild comes first', () => {
  const pending = { panelAssetsChanged: true };
  assert.deepEqual(visibleMaintenance({}, pending), ['restart']);
  assert.deepEqual(visibleMaintenance({ restart: true, update: true }, pending), ['restart']);
  // Rebuild and Restart both pending: Rebuild only (it restarts the panel); Restart comes back once the rebuild is done.
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: true }, pending), ['rebuild'], 'Rebuild comes before the assets Restart');
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: true, update: true }, pending), ['rebuild']);
  assert.deepEqual(visibleMaintenance({ rebuild: true, update: true }, { ...pending, updateFailed: true }), ['rebuild']);
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: false }, pending), ['restart'], 'after the rebuild, Restart shows if it is still needed');
  assert.deepEqual(visibleMaintenance({ rebuild: true }, { panelAssetsChanged: false }), ['rebuild'], 'a new document returns to normal priority');
});

test('browser asset state survives until a new document and can be recorded before the bar mounts', () => {
  const doc: { xrbPanelAssetsChanged?: boolean; xrbStatusBar?: { syncBlocked(): void } } = {};
  requirePanelAssetsRestart(doc);
  assert.equal(doc.xrbPanelAssetsChanged, true);
  let paints = 0;
  doc.xrbStatusBar = { syncBlocked() { paints++; } };
  requirePanelAssetsRestart(doc);
  assert.equal(paints, 1);
  assert.equal(doc.xrbPanelAssetsChanged, true);
});

test('only the most recent Update job decides whether Update failed', () => {
  const job = (id: number, kind: string, state: string) => ({ id, kind, state });
  assert.equal(latestUpdateFailed(), false);
  assert.equal(latestUpdateFailed([job(1, 'update', 'failed')]), true);
  assert.equal(latestUpdateFailed([job(1, 'update', 'failed'), job(2, 'host-rebuild', 'done')]), true);
  assert.equal(latestUpdateFailed([job(1, 'update', 'failed'), job(2, 'update', 'running')]), false, 'a retry in progress');
  assert.equal(latestUpdateFailed([job(2, 'update', 'done'), job(1, 'update', 'failed')]), false, 'order does not matter');
  assert.equal(latestUpdateFailed([job(1, 'update', 'cancelled')]), false);
  assert.equal(latestUpdateFailed(new Map([[1, job(1, 'update', 'failed')]]).values()), true);
});
