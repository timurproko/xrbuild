## Why

On a stereo display, the Recorder video test failed every clip it saved: "Video h264 2D: coded 1920x1080, not the
display's 720x810", and the same for each other format, in 3D, and for the resize and app-end clips. The clips were
right. The test compared them with the size the app draws at, which a 75% Render scale and Eye width Panel make
720x810, instead of the picture the host presents and records: 1920x1080 in 2D, and the left 1920x1080 of a 3840x1080
page in 3D. Its failure text repeated the same cause for every clip and was cut off in the test window, and its log
counted the steps as "Step 2 of 2", "Step 3 of 3" and so on.

The request that reported the failure approved this plan; it holds no choice the request leaves open.

## What Changes

- The panel keeps the page the native host presents, as the host's log names it at start, after a 2D/3D switch and
  after a window resize, and returns it with the run state.
- The Recorder video test compares each clip with that page: the whole page in 2D and its left half in 3D. Its page
  rate line gives both the recorded picture and the size the app draws at.
- The log counts the Recorder video steps against their real total.
- A failed Debug Test's reason says a cause once when its check finds it in several parts of one subject, naming each
  part, and Output lists each fault. The test window shows the whole reason, never cut off.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Recorder video test compares clips with the page the host presents.
- `debug-module`: a failed run's reason says a repeated cause once.

## Impact

`packages/control-panel`: the host's run state, the Debug Tests reason and the test window. `tools/pc-checks`: the
Recorder video check and its step total. `docs/pc-checks.md`.
