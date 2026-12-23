## Why

A long package build could end with Session closed on the open page, and the build was lost. Neither the panel worker nor the front handles an error that nothing awaited or caught, such as a throw in a plugin's timer callback or a promise rejection nobody handles, so Node ends that process. When the worker ends, the front closes the whole panel. The worker's error output went to the front's discarded console, so the panel log could only say that the worker exited.

## What Changes

- The panel worker and the front write such an error with its stack to the panel log and keep serving, so the open page keeps its session and a running job continues.
- A stray error raised inside a package target's callback is logged outside that target's file boundary, so the panel's own log write never fails the build.
- The front writes each line the worker prints to its error output into the panel log, and names the exit code or signal when the worker ends unexpectedly.
- The Session closed notes in `docs/development.md` say what the panel log now holds.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: An unhandled error in panel or plugin code is logged and does not end the panel or its running jobs; the panel log keeps a failing worker's error output.

## Impact

`packages/control-panel/src/panel-worker.ts`, `panel-front-lifecycle.ts`, `panel-handoff.ts`, a new `stray-errors.ts`, and `target-access.ts`. Restart, Quit and the Session closed page behaviour are unchanged; a worker that still exits, such as from a native crash or running out of memory, still closes the panel as before.
