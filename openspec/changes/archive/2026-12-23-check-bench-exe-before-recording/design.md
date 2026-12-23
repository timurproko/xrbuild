## Context

`findBenchExe` in the workspace's `tools/bench-hands/lib/record.mjs` takes the first existing file of: the `--bench-exe` option, the `XRB_TRACKER_BENCH_EXE` environment variable, and `<workspace>/plugins/input-tracker/bin/input-tracker-bench.exe`. Without one it throws, and `bench:hands record` exits with "no input-tracker-bench.exe; build the tracker plugin in dev mode ... and pass --bench-exe <path>". The PC checks script runs `bench:hands` from the panel's workspace, passes no `--bench-exe`, and its child inherits the script's environment. The panel's Rebuild builds every enabled workspace plugin into `plugins/<name>/bin`, and the workspace's tracker build is being changed to copy the bench exe there in development builds.

## Goals / Non-Goals

**Goals:** The turn and record checks stop before the person is asked to record when the bench exe is missing, with the step to take.

**Non-goals:** Changing `bench:hands`, the tracker's build or the panel; checking that the exe is current or runs.

## Decisions

- **Look where `bench:hands record` looks, in the same order, minus `--bench-exe`.** A file the recorder would find never stops the check, and a missing one always does. The check does not read the panel's plugin list for this, since the panel does not list the bench exe as a build output.
- **Turn checks it in its preflight; record checks it beside its `bench:hands` check.** Turn stops at its preflight step, before it closes the app. Record stops after closing the app, where it already stops for a workspace without `bench:hands`, and before the recording step.
- **Say Update, then Rebuild.** Rebuild produces the exe only in a workspace whose tracker build copies it into `bin`, so the message names Update first; in a workspace that already has it, Update changes nothing.
- **The stand-in refuses as the real recorder does.** The tests' stand-in `bench:hands record` looks in the same places and fails with the same message, so a test that drops the exe shows what the person would otherwise see.

## Risks / Trade-offs

- If `findBenchExe` gains another place, the check would stop where the recorder would have found the exe; the comment beside the check names `findBenchExe` so the two change together.
- An empty or broken file at the path passes the check; the recorder then fails with its own message, as before.
