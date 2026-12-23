## Why

Hand tracking drops a hand for about 0.2 s during fast moves and trails the real hand. Five tracker settings may fix this: the turn wait, fresher frames, how often a second hand is searched for, the depth sample that matches a box across cameras, and the smoothing. Each has a `bench:hands` comparison, but running them one by one, with settings changed by hand, costs the person on the PC many runs. A single check should make one camera recording, run every comparison on it unattended and end with a verdict per setting.

## What Changes

- Add the `tune` check to the PC checks script as number 7. It records the cameras for 20 s (still, slow, then fast moves) and runs on that recording: `bench:hands turn` (turn wait off and on), `bench:hands fresh` (fresher frames off and on) and `bench:hands sweep --latency-variants` (second-hand search, depth sample and smoothing variants), with TensorRT and CUDA wherever the command takes an engine.
- The log ends with one line per setting (turnWait, freshFrames, second-hand search interval, depth sample, smoothing) saying keep or change with the numbers behind it, hand drops included, and a line saying whether the hand models ran on TensorRT.
- A `bench:hands` command the workspace does not have yet, or one that stops, is reported in plain words and the other comparisons still run.
- The `turn` and `tune` checks share one recording step, one preflight and one replay runner.
- `docs/pc-checks.md` lists the check with what it covers and how long it takes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a seventh check records the cameras once and compares every tracker setting in one run.

## Impact

`tools/pc-checks/pc-checks.mjs`, a new `tools/pc-checks/tune.mjs` that reads the benchmark tables, the tests and the stand-in `bench:hands`, and `docs/pc-checks.md`. No app, panel, host, tracker or benchmark code changes.
