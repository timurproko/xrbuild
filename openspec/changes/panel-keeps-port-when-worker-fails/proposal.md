## Why

A long package build could end with Session closed on the open page, and the build was lost. Neither the panel worker nor the front handled an error that nothing awaited or caught, such as a throw in a plugin's timer callback or a promise rejection nobody handles, so Node ended that process. The worker's error output went to the front's discarded console, so the panel log could only say that the worker exited.

The page could also refuse to connect at the end of an Update. Update finishes by restarting the panel: a replacement worker prepares, the old worker releases its services, and the replacement takes over. When a plugin service failed to close in the old worker, or any worker ended, the front closed the whole panel on purpose, so the public port refused connections until someone started the panel again.

## What Changes

- The panel worker and the front write a stray error with its stack to the panel log and keep serving, so the open page keeps its session and a running job continues.
- A stray error raised inside a package target's callback is logged outside that target's file boundary, so the panel's own log write never fails the build.
- The front writes each line the worker prints to its error output into the panel log, and names the exit code or signal when the worker ends unexpectedly.
- When the active worker exits, or a restart fails after the old worker handed over, the front keeps its public port, holds requests, and starts a fresh worker. The fresh worker starts only after every earlier worker has exited, and it discovers and opens every service itself, as a launch does.
- A worker that fails again within a minute of such a recovery closes the panel as before, so a worker that cannot run is not restarted forever.
- The panel log names why the old worker did not release its services, and when a fresh worker takes over.
- A worker whose services fail to close exits by itself, so Quit still ends the panel now that a stray rejection no longer ends the worker.
- The Session closed notes in `docs/development.md` say what the panel log now holds.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: An unhandled error in panel or plugin code is logged and does not end the panel or its running jobs. The warm handoff keeps the public port when a worker ends or a restart fails after the handover, and Quit ends the panel when a service fails to close.

## Impact

`packages/control-panel/src/panel-worker.ts`, `panel-front-lifecycle.ts`, `panel-handoff.ts`, a new `stray-errors.ts`, and `target-access.ts`. A job running in a worker that ends is still lost. Restart and preparation failures before the handover behave as before.
