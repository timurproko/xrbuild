## Context

The `turn` check records the cameras and runs the workspace's `bench:hands turn` on the recording. `bench:hands fresh` has the same shape (per-engine off and on runs, a table with a verdict column, a comparison file). `bench:hands sweep --latency-variants` runs one engine per call at two tracking rates, prints whether the shipped settings reproduce hand drops and a table whose Ship column judges each variant against the shipped settings, and writes its table file as `wrote <table>.md` beside a sweep file.

## Goals / Non-Goals

**Goals:** one unattended run and one log with a keep or change verdict per setting; no setting switched by hand; the recording and bench code shared with `turn`.

**Non-goals:** changing `bench:hands`, any shipped tracker setting or the verdict rules the benchmark already has.

## Decisions

- **Each comparison is a separate `bench:hands` call in a try block.** The recording is made once. A command the workspace lacks (read from the usage text, including whether `sweep` lists `--latency-variants`) is not called, and one that exits with an error is logged with its last lines; the verdicts of the other settings are still written. The check stops before recording only when none of `turn`, `fresh` and `sweep` exists.
- **The benchmark's own verdict columns decide.** Wait helps, Setting helps and Ship are read by heading from the printed tables, so a reordered table still reads right, and each verdict line repeats the numbers of the rows. Where TensorRT ran it decides; if its runs fell back to CUDA, CUDA decides and the TensorRT line says no.
- **Hand drops come from the sweep.** Only the sweep counts drops, so the turn wait and fresh frames lines quote the shipped settings' drops from the sweep and say that their own replay does not count them.
- **Both sweep rates run.** The sweep's default 28 and 50 fps keep its own reproduction check meaningful; the check takes about 90 minutes in all.
- **Verdict reading is a separate module.** `tune.mjs` only reads tables and result notes, so its readings are tested without a replay.
- **The verdict lines are repeated as the last lines of the log**, after the host log, so a reader finds them without scrolling.

## Risks / Trade-offs

- The sweep's `--latency-variants` option may not be in the workspace until its change reaches the PC; the check says so and compares the rest.
- About 36 replays, each showing Ascendis on the display for about a minute after the graphics card cools: the PC is busy for about 90 minutes.
