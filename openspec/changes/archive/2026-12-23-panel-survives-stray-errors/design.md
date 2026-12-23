## Context

The front (`server.ts` main, `panel-front-lifecycle.ts`) owns the public port and forwards requests to one forked worker (`panel-handoff.ts`, `panel-worker.ts`). If the active worker exits outside Restart or Quit, the supervisor reports a fatal handoff and closes the front, so every page shows Session closed and running jobs end. Neither process registered `uncaughtException` or `unhandledRejection` listeners, so Node's default ended the process on any error nothing caught, including one from plugin code such as a packager. The bootstrap starts the front with its console discarded and the worker inherited it, so the worker's stack trace was lost and the log only read `The panel worker exited unexpectedly (1)`.

A verify pass over 2.3 GB of real tracker files in the same process as `/api/ping` kept every ping under 72 ms (event loop delay at most 48 ms), so a busy worker does not explain Session closed; the page closes the session only when its two confirming reads, each with a 5 s limit, get no answer.

## Goals / Non-Goals

**Goals:** An unhandled error or rejection in the worker or the front is logged with its stack and leaves the panel serving with its jobs running. The panel log keeps what a worker printed before it exited and how it exited.

**Non-goals:** Restarting a crashed worker in place, changing when the page shows Session closed, or changing why any particular build fails.

## Decisions

- `keepServingAfterStrayErrors(processName)` in `stray-errors.ts` registers both listeners and writes `[panel] The <process> kept running after an unexpected error: <stack>` or `... after an unhandled rejection: <stack>`. The worker installs it at module load, since that module only runs as the forked worker; the front installs it in `handleFrontLifetime`, which only a launched front calls, so tests that import `server.ts` keep Node's default.
- A stray error raised from a package target's callback runs in that target's async context, where `target-access.ts` refuses writes outside the target's trees and records the refusal as a violation that fails the build. The listener writes through a new `outsideTargetAccess`, which leaves that context, so the log write is the panel's own.
- Listeners on the process's `stdout` and `stderr` `error` events keep a closed console from ending the panel, and stop a failing console write from being reported through the console again in a loop.
- The worker's error output is a pipe the front reads line by line into `log('[panel worker] ...')`, since a launcher may discard the front's own console. The unexpected-exit message names the exit code, or the signal when there is none.

## Risks / Trade-offs

- After an uncaught exception, the code that threw does not finish its work: a job waiting on it may stay running until cancelled. That is kept over ending the panel, which loses every running job and the page's session.
- Errors that used to end the panel quietly now only appear in the log; the job that hit them reports its own result as before.

## Validation

A new supervisor-level test starts the real front and worker over a fixture Station packager whose build throws from a timer and drops a rejected promise during the target. The build ends done, `/api/ping` answers from the same panel instance, and the panel log holds both errors with stacks pointing into the packager. A second test makes the packager print to its error output and exit with code 3: the front reports `The panel worker exited unexpectedly (3)` and the panel log holds the printed line. Each test fails against the code before this change.
