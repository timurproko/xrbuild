## Context

The front (`panel-handoff.ts`) owns the public port and forwards requests to one forked worker. Update finishes with the same warm restart as Restart: a replacement prepares without opening exclusive services, the front drains requests, the old worker locks the transfer, releases its services and exits, and the replacement activates. Before this change, when the old worker exited non-zero (a service threw while closing), when the replacement failed to activate after the lock, or when the active worker exited at any other time, the supervisor emitted `fatal` and closed the front. The page then refused to connect until someone started the panel again. The previous change, `panel-survives-stray-errors`, stops stray errors from ending the worker and logs the worker's error output, but left these exits closing the panel.

## Goals / Non-Goals

**Goals:** The public port stays open and a fresh worker serves it after the active worker ends or a restart fails after the handover. Quit always ends the panel.

**Non-goals:** Keeping the job that ran in a worker that ended, changing preparation failures before the handover, or changing why a service fails to close.

## Decisions

- `recover(reason)` selects no backend, so the front holds new requests, retires every remaining worker, then forks a fresh worker that prepares with startup recovery and activates, as a launch does. The front then forwards held requests to it. Activating the prepared replacement is avoided because it skipped the services the old worker held.
- `retire` asks a worker to shut down and kills it after 10 s, so a worker that cannot stop does not keep the port waiting. The fresh worker starts only after every earlier worker has exited. On Windows, a worker's own non-detached child processes end with it, since Node places them in a job that closes when the worker exits.
- A worker that fails within 60 s of a recovery emits `fatal` and closes the panel as before, so a worker that cannot run is not restarted forever.
- `stopWorker` keeps the `failed` message a stopping worker sends, so the log reads `Panel worker did not release its services: <reason>`. The front logs `<reason>. Starting a fresh panel worker on the same port.` and `A fresh panel worker took over.`
- `stop()` in the worker catches a failed close, sends the failure and exits 1. Quit used to call `void stop()` and depend on the unhandled rejection ending the worker, which the stray error listener now prevents. Without this, the worker stays stopping and the front's close waits for it.
- A restart that is still waiting for the transfer stops when the old worker ends, so it never points the front back at the dead worker's port while a recovery holds requests.

## Risks / Trade-offs

- A service that failed to close in the old worker may have left state outside the process, such as a lock file. The fresh worker then meets it the way a launch after a crash would, and a failure to start closes the panel as before.
- Requests wait while the fresh worker starts, about a second in tests and longer with many plugins. A page that waits more than its two 5 s reads shows Session closed and reloads once the panel answers.

## Validation

Supervisor-level tests start the real front and worker. A Station packager that exits with code 3 during a build leads to a fresh worker on the same port: every `/api/ping` sent while it starts answers 200, and a second exit within a minute closes the panel. A packager whose close throws at restart leads to a fresh worker that opens the service only after the old worker exited, with no other worker opening it. Quit with that packager ends the panel. A real launch of `server.ts` reproduces both failures before the change (the port refuses connections) and shows the fresh worker after it. Each test fails against the code before this change.
