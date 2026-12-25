import test from 'node:test';
import assert from 'node:assert/strict';
import { GOVERNOR_TUNING } from '../ui/shared/models/frame-governor-tuning.js';

// Intent: the Render, fps and Tracking, fps steppers say plainly what they do: Render is the lowest page rate Sync may
// cut to, Tracking is the tracking fps below which Sync acts, and the two are not one 60 fps budget.
test('the Render and Tracking tooltips state what each setting is and that they share no 60 fps budget', () => {
  const tooltip = (key: string) => GOVERNOR_TUNING.find(setting => setting.key === key)!.tooltip;
  assert.equal(tooltip('frameGovernorMinFps'),
    'The lowest page frame rate Sync render may cut to. It is a floor, not a target, and it is not part of one 60 fps budget with Tracking: the page and the cameras each run up to 60 fps and share the GPU.');
  assert.equal(tooltip('frameGovernorTargetHz'),
    'The tracking fps below which Sync render acts: it lowers the page frame rate only while busy hand tracking runs below this. It does not add up with Render to one 60 fps budget. A value above 58 counts as reached at 58 fps, since tracking beside a drawing page gives 55 to 59.5 fps.');
});
