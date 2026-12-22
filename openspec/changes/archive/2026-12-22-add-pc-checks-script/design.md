## Context

The control panel already serves everything a check needs over its local HTTP API: the run state with per-second page and hand rates, starting and stopping a run with a portable-run receipt, the hand timeline export, and switching Sync render with tracking for the current run. A check therefore needs no new product code, only a script on the PC that drives that API and writes what it saw.

## Goals / Non-Goals

**Goals:** One script that a person runs by double-clicking it, that needs nothing but Node.js, and whose log alone lets an agent read the result. New checks join the same script.

**Non-goals:** Running checks without a person at the PC, replaying a camera recording, and changing the app or panel.

## Decisions

- **Batch file plus a Node.js module.** `pc-checks.cmd` finds Node.js (the PATH, then the usual install folders), runs `pc-checks.mjs`, and keeps the window open. Node.js is already on every PC that runs XR Build, and the module can be tested in CI. Without Node.js the batch file writes `pc-check-no-node.txt` beside itself.
- **The panel is found, not configured.** The script asks `XRB_PANEL_PORT`, then 5180, 5181 and 5192 for `/api/ping`, and opens XR Build from its Start menu shortcut when none answers. `--port` limits it to one port and never opens XR Build, which is how an agent tries a check against a local panel.
- **The app follows what the person uses.** Without `--app` the script runs the app the panel is running, else the one it ran last, else it asks from the app list. No app name is built into the script.
- **One log per run, named by check and local time.** `pc-check-<check>-<YYYY-MM-DD-HHMMSS>.txt` is written line by line as the check runs, so a check that stops still leaves its log. Exports and recordings share the log's name. A root `.gitignore` rule covers `tools/pc-checks/pc-check-*`, since Update refuses to run with untracked files.
- **Results first, raw lines last.** The log opens with the computer, Node.js version, panel port, workspace, app and core commit, then each step with its time, then the results, then per-second samples, the panel's lines of the run and the run's `host.log` (last 3000 lines).
- **Recording delegates to the workspace.** The `record` check closes any running app, because the recorder opens the cameras itself, and runs the workspace's `pnpm bench:hands record --seconds <n> --out <log name>-recording`. It prompts a still hand, slow moves and fast moves in thirds of the recording, then reports the folder's size and that the recording stays on the PC. Core names no tracker; a workspace without the command stops the check with that reason.
- **Adding a check.** A new check is one entry in `CHECKS`, `RUNNERS` and `STEP_COUNTS`, one row in `docs/pc-checks.md`, and its own pull request.

## Risks / Trade-offs

- The script depends on the panel API's current shape. It ships in the same repository and is updated with it, and a person always runs Update first.
- A camera recording is about 1 GB per camera for 20 s. It stays on the PC and only the log is sent.
