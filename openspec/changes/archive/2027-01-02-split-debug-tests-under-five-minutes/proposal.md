## Why

Seven Debug Tests still took longer than five minutes from Play to their result, so a person in the headset or at the
cameras waited far longer than the limit allows: Quest connection 6:40, Play on a sleeping headset up to 6:00, Live
Pointer and Input 6:30, Headset Render variants 5:39, Hand shake by speed 7:25, Turn wait 10:40 and Tracker tuning
90:40. The camera tests also closed an app running at Play without asking, which can lose unsaved work in it.

## What Changes

- A test over the limit is split into tests that each run some of its steps with its runner, substeps and
  Prerequisites. The test keeps its id and number for its first part; the others get new numbers and sit beside it.
- Quest connection: Cable, and Wi-Fi with Cable after Wi-Fi.
- Play on a sleeping headset: the off-head wait with the app open ends a minute after adb reads the Quest asleep, and
  waits at most 3 minutes.
- Live Pointer and Input: Live Pointer, and Realistic models with Live Input.
- Headset Render variants: Anti-aliasing with Render scale, and Foveation.
- Hand shake by speed: Sync, and Smoothing.
- Turn wait: TensorRT and CUDA, each replaying the newest kept Camera recording, which is a Prerequisites row; Camera
  recording makes it.
- Tracker tuning: one test per engine for fresh frames and for the sweep settings, each replaying the kept recording;
  its turn wait comparison is the Turn wait tests. The sweep tests stay listed over the limit: bench:hands runs every
  sweep variant at both tracking rates in one call and cannot yet run chosen variants alone.
- Camera recording, Turn wait and Tracker tuning ask before closing an app running at Play; No ends the test and keeps
  the app open.

## Capabilities

### Modified Capabilities

- `pc-checks`: the split tests, the sleeping-headset wait, the kept recording and the question before closing an app.

## Impact

`tools/pc-checks` (a new `splits.mjs` and `camera-tests.mjs`, parts, build-needs, substeps, engine, tune, wake, durations), the control panel's Debug
Tests (`debug-tests.ts`, the test archive's kept recording, the Debug Tests list and needs), `docs/pc-checks.md` and
their tests.
