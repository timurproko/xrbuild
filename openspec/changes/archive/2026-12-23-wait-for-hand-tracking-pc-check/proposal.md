## Why

A PC check started the app and recorded at once, while the app's hand tracking could still be starting. A first start on TensorRT builds the hand models for minutes, so a delay check recorded a run without tracked hands, then closed the app and threw that build away, while the same app run from the panel tracked hands once the build finished. The log gave no reason, because it held the hand state alone.

## What Changes

- After starting the app, a check waits up to 6 minutes for its hand tracking to run before it records, keeps the app open meanwhile and logs each new status the hand tracker reports.
- A check stops, giving the tracker's reason, when hand tracking needs setup or fails.
- A check that records the 60-second hand timeline restarts the app once when its hand tracking ran 15 s or more after the start, so the timeline covers tracked hands.
- The per-second samples name the tracker's status in any second hand tracking did not run.
- `docs/pc-checks.md` describes the wait and the restart.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a check records only once the app's hand tracking runs.

## Impact

`tools/pc-checks/pc-checks.mjs` and its tests, and `docs/pc-checks.md`. No app, panel or host code changes: the script reads the hand state and the tracker's status text the panel already reports for a run.
