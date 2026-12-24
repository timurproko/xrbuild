## Context

The front (`server.ts` main, `panel-front-lifecycle.ts`, `panel-handoff.ts`) owns the public port and forwards requests to one forked worker (`panel-worker.ts`). Update finishes with the same warm restart as Restart: a replacement prepares without opening exclusive services, the front drains requests, the old worker locks the transfer, releases its services and exits, and the replacement activates.

Neither process registered `uncaughtException` or `unhandledRejection` listeners, so Node's default ended the process on any error nothing caught, including one from plugin code such as a packager. The bootstrap starts the front with its console discarded and the worker inherited it, so the worker's stack trace was lost and the log only read `The panel worker exited unexpectedly (1)`. When the active worker exited at any time, when the old worker exited non-zero during a restart (a service threw while closing), or when the replacement failed to activate after the lock, the supervisor emitted `fatal` and closed the front. Every page then showed Session closed or refused to connect, and running jobs ended.

A verify pass over 2.3 GB of real tracker files in the same process as `/api/ping` kept every ping under 72 ms (event loop delay at most 48 ms), so a busy worker does not explain Session closed; the page closes the session only when its two confirming reads, each with a 5 s limit, get no answer.

## Goals / Non-Goals

**Goals:** An unhandled error or rejection in the worker or the front is logged with its stack and leaves the panel serving with its jobs running. The panel log keeps what a worker printed before it exited and how it exited. The public port stays open and a fresh worker serves it after the active worker ends or a restart fails after the handover. Quit always ends the panel.

**Non-goals:** Keeping the job that ran in a worker that ended, changing preparation failures before the handover, changing when the page shows Session closed, or changing why any particular build or service fails.

## Decisions

- `keepServingAfterStrayErrors(processName)` in `stray-errors.ts` registers both listeners and writes `[panel] The <process> kept running after an unexpected error: <stack>` or `... after an unhandled rejection: <stack>`. The worker installs it at module load, since that module only runs as the forked worker; the front installs it in `handleFrontLifetime`, which only a launched front calls, so tests that import `server.ts` keep Node's default.
- A stray error raised from a package target's callback runs in that target's async context, where `target-access.ts` refuses writes outside the target's trees and records the refusal as a violation that fails the build. The listener writes through a new `outsideTargetAccess`, which leaves that context, so the log write is the panel's own.
- Listeners on the process's `stdout` and `stderr` `error` events keep a closed console from ending the panel, and stop a failing console write from being reported through the console again in a loop.
- The worker's error output is a pipe the front reads line by line into `log('[panel worker] ...')`, since a launcher may discard the front's own console. The unexpected-exit message names the exit code, or the signal when there is none.
- `recover(reason)` selects no backend, so the front holds new requests, retires every remaining worker, then forks a fresh worker that prepares with startup recovery and activates, as a launch does. The front then forwards held requests to it. Activating the prepared replacement is avoided because it skipped the services the old worker held.
- `retire` asks a worker to shut down and kills it after 10 s, so a worker that cannot stop does not keep the port waiting. The fresh worker starts only after every earlier worker has exited. On Windows, a worker's own non-detached child processes end with it, since Node places them in a job that closes when the worker exits.
- A worker that fails within 60 s of a recovery emits `fatal` and closes the panel as before, so a worker that cannot run is not restarted forever.
- `stopWorker` keeps the `failed` message a stopping worker sends, so the log reads `Panel worker did not release its services: <reason>`. The front logs `<reason>. Starting a fresh panel worker on the same port.` and `A fresh panel worker took over.`
- `stop()` in the worker catches a failed close, sends the failure and exits 1. Quit used to call `void stop()` and depend on the unhandled rejection ending the worker, which the stray error listener now prevents. Without this, the worker stays stopping and the front's close waits for it.
- A restart that is still waiting for the transfer stops when the old worker ends, so it never points the front back at the dead worker's port while a recovery holds requests.

## Risks / Trade-offs

- After an uncaught exception, the code that threw does not finish its work: a job waiting on it may stay running until cancelled. That is kept over ending the panel, which loses every running job and the page's session.
- Errors that used to end the panel quietly now only appear in the log; the job that hit them reports its own result as before.
- A service that failed to close in the old worker may have left state outside the process, such as a lock file. The fresh worker then meets it the way a launch after a crash would, and a failure to start closes the panel as before.
- Requests wait while the fresh worker starts, about a second in tests and longer with many plugins. A page that waits more than its two 5 s reads shows Session closed and reloads once the panel answers.

## Validation

Supervisor-level tests start the real front and worker over fixture Station packagers. A build that throws from a timer and drops a rejected promise during the target ends done, `/api/ping` answers from the same panel instance, and the panel log holds both errors with stacks pointing into the packager. A packager that prints to its error output and exits with code 3 during a build leaves the printed line and `The panel worker exited unexpectedly (3)` in the log and leads to a fresh worker on the same port: every `/api/ping` sent while it starts answers 200, and a second exit within a minute closes the panel. A packager whose close throws at restart leads to a fresh worker that opens the service only after the old worker exited, with no other worker opening it. Quit with that packager ends the panel. A real launch of `server.ts` reproduces both restart failures before the change (the port refuses connections) and shows the fresh worker after it. Each test fails against the code before this change.
