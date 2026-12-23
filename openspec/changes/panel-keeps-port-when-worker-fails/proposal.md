## Why

The page could also refuse to connect at the end of an Update. Update finishes by restarting the panel: a replacement worker prepares, the old worker releases its services, and the replacement takes over. When a plugin service failed to close in the old worker, or the worker itself ended, the front closed the whole panel on purpose, so the public port refused connections until someone started the panel again.

## What Changes

- When the active worker exits, or a restart fails after the old worker handed over, the front keeps its public port, holds requests, and starts a fresh worker. The fresh worker starts only after every earlier worker has exited, and it discovers and opens every service itself, as a launch does.
- A worker that fails again within a minute of such a recovery closes the panel as before, so a worker that cannot run is not restarted forever.
- The panel log names why the old worker did not release its services, and when a fresh worker takes over.
- A worker whose services fail to close now exits by itself. Before, Quit in that case relied on the worker crashing on the unhandled rejection, which the previous change keeps from ending the worker.
- The Session closed notes in `docs/development.md` describe the new log lines.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: The warm handoff and the stray error requirements keep the public port when a worker ends or a restart fails after the handover, and Quit ends the panel when a service fails to close.

## Impact

`packages/control-panel/src/panel-handoff.ts`, `panel-front-lifecycle.ts` and `panel-worker.ts`. A job running in a worker that ends is still lost. Restart and preparation failures before the handover behave as before.
