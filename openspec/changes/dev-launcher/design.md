## Context

Stop on a Dev server is only as good as the list of processes found afterwards. A Windows Job Object that holds the
command from its first instruction needs no list. `native/mesh-supervisor` already gives the native-artifact pattern
(CMake target, static runtime, portable path policy); the launcher follows it.

## Decisions

- The command is created suspended with a job list attribute naming a fresh kill-on-close job, so it nests inside an
  outer job; membership is verified before it is resumed. Any failure starts nothing (exit 120 or 121).
- The text after the first standalone `--` is passed to `CreateProcessW` as written. The owner quotes a program path
  that has spaces.
- The Node IPC channel travels in the startup information's reserved area; the launcher copies it, swaps the stdin
  entry for NUL and lists every handle in the inherit list.
- Stop is any byte, or the owner closing, on `--control-pipe <name>`. The pipe is the first instance of its name,
  refuses remote clients and allows only the launcher's logon session. A pipe that cannot be served is reported as a
  failure (124), never as a Stop. A client that connects and closes at once counts as a Stop.
- After the root ends, or on Stop, the job is terminated and polled until it has no active process, for at most ten
  seconds. Empty: exit with the root's code. Not empty: exit 122. Codes 120 to 124 are the launcher's own; a root code
  in 120 to 125 becomes 125.
- CI builds the launcher only where `dev-launcher.test.ts` runs. The planner selects a test by the literal
  `new URL(..., import.meta.url)` files it names, so the test names the three native files that way. Nightly bisect
  builds it inside the bisect command for that test, so an unrelated commit never fails on it.

## Limits

Not shown by the tests: access from another logon session, console stream behavior, the control-failure and
unknown-root reports, and the job-wait step (removing it still passes, as terminating the job ends the processes
first). The foreign-pipe test proves refusal of a taken name only.
