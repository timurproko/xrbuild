import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maintenanceBlockers, requirePanelAssetsRestart, visibleMaintenance, workingLabel } from '../ui/status-bar.js';

test('maintenance shows only the first needed action: Restart, Rebuild, then Update', () => {
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: true, update: true }), ['restart']);
  assert.deepEqual(visibleMaintenance({ restart: true, rebuild: true }), ['restart']);
  assert.deepEqual(visibleMaintenance({ restart: true, update: true }), ['restart']);
  assert.deepEqual(visibleMaintenance({ restart: true }), ['restart']);
  assert.deepEqual(visibleMaintenance({ rebuild: true, update: true }), ['rebuild']);
  assert.deepEqual(visibleMaintenance({ rebuild: true }), ['rebuild']);
  assert.deepEqual(visibleMaintenance({ update: true }), ['update']);
  assert.deepEqual(visibleMaintenance(), []);
});

test('a runnable Update can recover a failed Rebuild without displacing Restart', () => {
  const needs = { rebuild: true, update: true }, failed = { rebuildFailed: true };
  assert.deepEqual(visibleMaintenance(needs, failed), ['update']);
  assert.deepEqual(visibleMaintenance(needs, { ...failed, updateBlocked: true }), ['rebuild']);
  assert.deepEqual(visibleMaintenance({ ...needs, restart: true }, failed), ['restart']);
  assert.deepEqual(visibleMaintenance({ rebuild: true }, failed), ['rebuild']);
});

test('Restart stays available before Update starts, but waits for an active Update', () => {
  assert.equal(maintenanceBlockers().restart, '');
  assert.deepEqual(maintenanceBlockers(['update']), { restart: 'Update in progress', rebuild: 'Update in progress', update: '' });
});

test('pending browser assets count as Restart even if server code is current', () => {
  const pending = { panelAssetsChanged: true };
  assert.deepEqual(visibleMaintenance({}, pending), ['restart']);
  assert.deepEqual(visibleMaintenance({ rebuild: true, update: true }, pending), ['restart']);
  assert.deepEqual(visibleMaintenance({ rebuild: true, update: true }, { panelAssetsChanged: false }), ['rebuild'], 'a new document exposes the next needed action');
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

// Asked for: while any progress-dialog job runs, the bar shows its label with a spinner, even after the dialog closed.
test('the bar names the running progress-dialog job, in priority order, without an ellipsis', () => {
  assert.equal(workingLabel(['package']), 'Building');
  assert.equal(workingLabel(['source-export']), 'Exporting');
  assert.equal(workingLabel(['publication']), 'Publishing');
  assert.equal(workingLabel(['package', 'update']), 'Updating', 'Update first, as before');
  assert.equal(workingLabel(['web-build']), '', 'a web build without a Rebuild need shows no label');
  assert.equal(workingLabel(['web-build'], true), 'Rebuilding', 'a Rebuild need while a web build runs keeps Rebuilding');
  assert.equal(workingLabel([]), '');
});
