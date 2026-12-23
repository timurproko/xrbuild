## 1. The panel keeps serving after a stray error

- [x] 1.1 Log an uncaught exception or unhandled rejection with its stack and keep serving, in the panel worker and the front.
- [x] 1.2 Write that log line outside a package target's file boundary, so it never fails the build.
- [x] 1.3 Cover a packager build that throws from a timer and drops a rejected promise in a supervisor-level test.

## 2. The panel log keeps a failing worker's output

- [x] 2.1 Read the worker's error output into the panel log, and name the exit code or signal when it exits unexpectedly.
- [x] 2.2 Cover a packager that prints and exits in the same test file.

## 3. The front keeps its port when a worker fails

- [x] 3.1 Start a fresh worker on the same port, holding requests, when the active worker exits or a restart fails after the handover.
- [x] 3.2 Start it only after every earlier worker has exited, and close the panel when a recovered worker fails again within a minute.
- [x] 3.3 Log why the old worker did not release its services and when a fresh worker takes over.
- [x] 3.4 Cover a worker exit during a build and a service that fails to close at restart in supervisor-level tests.

## 4. Quit ends the panel when a service fails to close

- [x] 4.1 Exit the worker with its failure when its stop fails, instead of leaving it stopping.
- [x] 4.2 Cover Quit with a service that fails to close, and update the Session closed notes in `docs/development.md`.
