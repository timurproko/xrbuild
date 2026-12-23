## 1. Scene detail comparison check in the PC checks script

- [x] 1.1 Add the `scene` check as menu number 7, running Ascendis by default, with its step count.
- [x] 1.2 End the check with a clear message when the app has no Scene detail App setting or lacks a level.
- [x] 1.3 Run the app once per level with the hand timeline, switch the level for that run only, and hold 40 s sampling page, frame time and hand rates.
- [x] 1.4 Read the GPU load of the busiest engine each second and the hand delay from the last 30 s of each level's timeline.
- [x] 1.5 Write per-level readings and the verdict into the log; test the results, the missing-setting stop and the readings; list the check in `docs/pc-checks.md`.
