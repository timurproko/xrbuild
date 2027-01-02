import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeJobKinds, chipsHiddenWhileWorking, maintenanceBlockers, requirePanelAssetsRestart, visibleMaintenance, workingLabel } from '../ui/features/console/status-bar.js';

// XR2-693 part 3: the bar never offers Rebuild; background work rebuilds what changed.
test('Update is the only idle action on the right, even when Restart or Rebuild is needed', () => {
  const pending = { restart: true, rebuild: true, update: true };
  assert.deepEqual(visibleMaintenance(pending), ['update']);
  pending.update = false;
  assert.deepEqual(visibleMaintenance(pending), []);
  assert.deepEqual(visibleMaintenance(), []);
});

test('Restart stays available before Update starts, but waits for an active Update', () => {
  assert.equal(maintenanceBlockers().restart, '');
  assert.deepEqual(maintenanceBlockers(['update']), { restart: 'Update in progress', rebuild: 'Update in progress', update: '' });
  assert.equal(maintenanceBlockers(['host-rebuild']).restart, 'Rebuild in progress');
  assert.equal(maintenanceBlockers(['desktop-setup']).restart, 'Desktop setup in progress');
  for (const kind of ['packager-setup', 'tool-setup', 'headset-runtime', 'mesh-setup']) assert.equal(maintenanceBlockers([kind]).restart, 'Install in progress');
  assert.equal(maintenanceBlockers(['publication']).restart, 'Publication in progress');
});

// Asked for: "when app running restart also need to be disabled and when it is rebuilding rebuild need to be disabled in menu".
test('More disables Restart while an app runs and Rebuild while a rebuild runs', () => {
  assert.deepEqual(maintenanceBlockers([], { appRunning: true }), { restart: 'Stop the running app first', rebuild: 'Stop the running app first', update: '' });
  assert.deepEqual(maintenanceBlockers(['host-rebuild']), { restart: 'Rebuild in progress', rebuild: 'Rebuild in progress', update: 'Rebuild in progress' });
});

// Asked for: "make restart allways avaliable in case user need gray out is not good design since it is more option for edge
// cases need to be avaliable allways as rebuild". A launch that hangs before the app runs, or while it stops, is such a case.
test('a launch still starting or stopping leaves Restart available while Rebuild waits for it', () => {
  assert.deepEqual(maintenanceBlockers([], { appRunning: true, appStarted: false }), { restart: '', rebuild: 'Stop the running app first', update: '' });
  assert.equal(maintenanceBlockers([], { appRunning: true, appStarted: true }).restart, 'Stop the running app first');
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
  assert.equal(workingLabel(['web-build']), '', 'a web build shows no label');
  assert.equal(workingLabel([]), '');
  assert.equal(workingLabel(['voice-model-download']), 'Downloading', 'a download says Downloading; Jobs and the tooltip name it');
});

// Asked for (captain): while a progress job runs, the bar shows only its spinner and label; Rebuild returns when it ends.
test('a running progress job or accepted Update hides the Update action, including setup', () => {
  assert.equal(chipsHiddenWhileWorking(['package']), true, 'a build hides Update');
  assert.equal(chipsHiddenWhileWorking(['source-export']), true, 'an export hides them');
  assert.equal(chipsHiddenWhileWorking(['update']), true, 'an update hides them');
  assert.equal(chipsHiddenWhileWorking(['desktop-setup']), true, 'Setting up alone occupies the right slot');
  assert.equal(chipsHiddenWhileWorking([], 'Update waiting'), true);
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

// Asked for: when the runtime installs, the bar says Installing, not Setting up. The runtime install is its own job kind.
test('A headset runtime install reads Installing on the bar, while the tools setup still reads Setting up', () => {
  assert.equal(workingLabel(['headset-runtime']), 'Installing');
  assert.equal(workingLabel(['tool-setup']), 'Setting up');
});
