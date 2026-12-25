import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeJobKinds, chipsHiddenWhileWorking, maintenanceBlockers, requirePanelAssetsRestart, visibleMaintenance, workingLabel } from '../ui/features/console/status-bar.js';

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

// Asked for (captain): while a progress job runs, the bar shows only its spinner and label; Rebuild returns when it ends.
test('a running progress job hides the Rebuild and Update chips, and setup keeps them', () => {
  assert.equal(chipsHiddenWhileWorking(['package']), true, 'a build hides Rebuild');
  assert.equal(chipsHiddenWhileWorking(['source-export']), true, 'an export hides them');
  assert.equal(chipsHiddenWhileWorking(['update']), true, 'an update hides them');
  assert.equal(chipsHiddenWhileWorking(['desktop-setup']), false, 'Rebuild stays clickable during desktop setup');
  assert.equal(chipsHiddenWhileWorking([], ''), false, 'an idle bar shows its chips');
  assert.equal(chipsHiddenWhileWorking(['web-build'], 'Rebuilding'), true, 'Rebuilding hides them');
});

// XR2-693 part 2: the captain asked not to be bothered with labels and modals while XR Build rebuilds by itself.
test('a background rebuild is no active job: no Rebuilding label, no blockers, while a person\'s job still counts', () => {
  const background = { kind: 'host-rebuild', state: 'running', background: true }, person = { kind: 'web-build', state: 'queued' };
  assert.deepEqual(activeJobKinds([background]), []);
  assert.deepEqual(activeJobKinds([background, person, { kind: 'run', state: 'done' }]), ['web-build']);
  assert.equal(workingLabel(activeJobKinds([background])), '');
});
