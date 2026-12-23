## Why

The workspace's `bench:hands record` records the cameras with the hand tracker's `input-tracker-bench.exe`. The turn check's preflight passed without that file, so the person sat down, the check closed their app and asked them to record, and only then did the recorder stop with a message to pass `--bench-exe`, which a person running the script cannot do.

## What Changes

- The turn check's preflight looks for `input-tracker-bench.exe` where `bench:hands record` looks for it: the file `XRB_TRACKER_BENCH_EXE` names, then the workspace's `plugins/input-tracker/bin`. Without it the check stops before asking the person to record and says to use Update, then Rebuild, so the hand tracker is rebuilt. With it, the log names the file.
- The record check, which uses the same recorder, stops the same way before recording.
- `docs/pc-checks.md` says what both checks need.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: the record and turn checks stop before recording when the tracker's bench exe is missing.

## Impact

`tools/pc-checks/pc-checks.mjs`, its tests and the stand-in `bench:hands`, which now refuses to record without the exe as the real one does, and `docs/pc-checks.md`. No app, panel, host, tracker or benchmark code changes. A development build of the tracker copies the exe into its `bin` folder only once the workspace's tracker build does so; until then Rebuild alone does not supply it.
