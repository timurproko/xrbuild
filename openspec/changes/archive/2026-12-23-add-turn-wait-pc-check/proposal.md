## Why

The hand tracker can wait for the page frame's turn before each pass, and the workspace's `bench:hands turn` measures whether that helps. It needs a camera recording from the PC with the 3D display, then four replays with different engine and turn wait settings. A comparison check should make the recording, run every variant by itself and leave one log that covers all of them.

## What Changes

- Add the `turn` check to the PC checks script as number 6. It records the cameras for 20 s with the same still, slow and fast prompts as the `record` check, then runs `pnpm bench:hands turn` on that recording: TensorRT, then CUDA, each with the tracker's turn wait off, then on, with Sync render with tracking on at Render 45, Tracking 60 and Rate step 10.
- Before it opens the cameras, the check confirms that the host and hand tracker are built and current, that Ascendis has a build, and that the workspace's `bench:hands` has the `turn` command. It stops with the step to take when one is missing.
- The log holds the comparison table, a line per run with its tracking and page rates and turn wait totals, whether the wait helps on each engine, and each run's benchmark report.
- `docs/pc-checks.md` lists the check and what it needs.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a sixth check records the cameras and compares the tracker's turn wait off and on, on TensorRT and CUDA, in one run.

## Impact

`tools/pc-checks/pc-checks.mjs`, its tests and a stand-in `bench:hands` for them, and `docs/pc-checks.md`. The check reads the panel's existing host status route and runs the workspace's existing `bench:hands` commands, so no app, panel, host or benchmark code changes.
