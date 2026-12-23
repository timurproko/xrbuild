## Context

The workspace's `pnpm bench:hands turn --recording <folder>` replays one camera recording through the host once per engine with the tracker's turn wait off, then on. Each run starts the host itself with Sync render with tracking on at Render 45, Tracking 60 and Rate step 10, waits for the graphics card to cool first, shows the app for about a minute, and deletes the run's host log and work folder afterwards. It prints `turn: <label>` as each run starts, then a comparison table with a Wait helps column, then `saved <comparison file>`. The comparison file names each run's result file, which keeps the median tracking and page rates, the turn wait totals read from the tracker's turn wait lines, the share of pacing reports in which the host followed tracking, and notes such as an engine fallback.

The `record` check already closes the panel's app and runs `bench:hands record` with prompts for a still hand, slow moves and fast moves.

## Goals / Non-Goals

**Goals:** One run that records the cameras and compares turn wait off and on for TensorRT and CUDA, with nothing switched by hand, and one log with the table, each run's turn wait readings and the verdict.

**Non-goals:** Changing `bench:hands`, the tracker, the host or the panel; judging the result beyond the table's own verdict.

## Decisions

- **Record, then replay through `bench:hands`.** The four runs replay one recording, so they see the same hand. The check passes `--recording`, `--engines tensorrt,cuda`, a `--tag` made from its log name so the result files match the log, `--app-dir` with Ascendis's build, and `--host` with the host the panel reports. `bench:hands` sets the Sync render with tracking values and the turn wait for each run itself.
- **Check what the replays need before opening the cameras.** The panel's `GET /api/host` says whether the host is built and whether each hand tracker plugin build is older than its source. The check stops with "press Rebuild" when either is missing or stale, stops when Ascendis has no build, and runs `bench:hands` without a command to confirm its usage lists `turn`. A missing piece costs the person no recording and no wait.
- **Turn wait readings from the result files.** `bench:hands` deletes each run's host log, so the raw turn wait lines are gone when the check reads its results. Each result keeps the totals those lines reported: passes that waited, passes that timed out and the mean wait. The log gives one line per run with those totals and the rates, then each run's benchmark report.
- **The verdict is the table's.** The check reads the Wait helps column by its heading for each engine and repeats it under the table, so a reordered table still reads right.
- **Progress for a long run.** The check logs `Run n of 4` with the engine and turn wait as each run starts and a seconds count every 30 s while it runs, so the window shows the check is alive during the cooling waits.

## Risks / Trade-offs

- The replays need every plugin the host loads. If the workspace's `bench:hands` cannot load one, its runs fail and the check stops with the benchmark's last lines; the fix belongs to `bench:hands`.
- The check takes about 12 minutes, longer when the graphics card is slow to cool before a run.
- The recording holds camera images, about 1 GB per camera; it stays on the PC beside the log, and only the log is sent.
