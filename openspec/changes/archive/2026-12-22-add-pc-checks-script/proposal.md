## Why

Checks that need the PC with the 3D display, hand tracker and cameras were each run with a script written for that one check. The person at the PC had to fetch and set up a new script every time, and each script logged differently.

## What Changes

- Add one script, `tools/pc-checks/pc-checks.cmd` with `pc-checks.mjs`, that offers a menu of checks, also selectable by name or number as an argument.
- Each check finds or opens the control panel, runs the app XR Build is running or ran last (or `--app`), names each step in plain words, tells the person when to move a hand, and writes one log beside the script.
- Checks at first: `hands` (page and hand rates while a hand moves), `delay` (hand timeline from camera to display, with its export), `sync` (Sync render with tracking on, then off) and `record` (a camera recording for the hand benchmark to replay).
- Git ignores the logs, exports and recordings in that folder, so Update keeps working.
- `docs/pc-checks.md` tells the person how to run a check and tells agents to use and extend this script for every PC check.

## Capabilities

### New Capabilities

- `pc-checks`: the standard script for checks on the PC with the display, tracker and cameras, and the log it writes.

### Modified Capabilities

None.

## Impact

New tool package `tools/pc-checks` with tests in the Node tests job, root `.gitignore` and `.gitattributes` entries, the README tools row and two docs. The script reads the control panel's existing HTTP API and changes no saved settings; the `record` check runs the workspace's own `bench:hands` command when the workspace has one.
