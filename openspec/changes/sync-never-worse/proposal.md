## Why

With Sync render with tracking on, a 4K desktop app with live hand tracking can end up with lower tracking fps than with the switch off. The governor kept a page-rate cut after a one-second reading, counted a tracking rate of 59 fps as short of a 60 fps target, and let the page follow tracking passes without checking that following paid off. The Render and Tracking tooltips also read as one 60 fps budget, which they are not.

## What Changes

- A Tracking value above 58 fps counts as reached at 58 fps, since tracking beside a drawing page gives 55 to 59.5 fps.
- The host keeps a baseline tracking fps per input, measured over a clean 3 s window at the full page rate on the clock, and reverts any page-rate cut or following mode whose 3 s window ends below it.
- The governor judges cuts on 3 s windows that a following trial does not overlap, and the pacer no longer holds cuts for its whole wait before following.
- Following starts a page frame when the hand frame is published, not at the inference timing event, is kept only while it beats the clock, and is rechecked against the clock every 15 s.
- The Render and Tracking fps tooltips say that Render is the lowest page rate Sync may cut to and Tracking is the tracking fps below which Sync acts, not one 60 fps budget.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: cuts and following are judged against a baseline over 3 s windows, and a tracking target above 58 fps counts as reached at 58 fps.
- `control-panel`: the Render and Tracking tooltips state what each setting does.

## Impact

The first cut now waits about 3 s for the baseline and each cut trial takes about 4.4 s. Tracking readings in logs and text say fps instead of Hz. The config keys `frameGovernorTargetHz` and `frameGovernorMinFps` keep their names. The tracker half of the plan, a hand tracker that reads the newest camera frame earlier, is not part of this change.
