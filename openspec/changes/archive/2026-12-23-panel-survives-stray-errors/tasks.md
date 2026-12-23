## 1. The panel keeps serving after a stray error

- [x] 1.1 Log an uncaught exception or unhandled rejection with its stack and keep serving, in the panel worker and the front.
- [x] 1.2 Write that log line outside a package target's file boundary, so it never fails the build.
- [x] 1.3 Cover a packager build that throws from a timer and drops a rejected promise in a supervisor-level test.

## 2. The panel log keeps a failing worker's output

- [x] 2.1 Read the worker's error output into the panel log, and name the exit code or signal when it exits unexpectedly.
- [x] 2.2 Cover a packager that prints and exits in the same test file, and update the Session closed notes in `docs/development.md`.
