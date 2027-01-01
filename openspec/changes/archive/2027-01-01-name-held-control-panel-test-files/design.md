## Context

`run.mjs` with `XRB_TEST_FILE_LIMIT_MS` starts Node's test coordinator with a preload that each process-isolated test
worker runs: it registers the worker's file and process id with a local watchdog server over a socket. The deadline
began at that registration and ended when the socket closed, which is when the worker process exits.

Node's coordinator finishes a file only after the worker exits and the worker's stdout pipe ends. On Windows a child the
worker started normally dies with it, because libuv puts every child it spawns in a job object that ends its processes
when the parent goes. A detached child does not, and if it inherited the worker's stdout it keeps the file unfinished.
A fixture that starts such a child and returns reproduced it: the worker exited at once, the next file waited for the
child, and no deadline fired.

Several package test scripts start top-level runs together below the fallback scratch folder. Each run's sweep reads
every other run's `.xrb-run.json`, and Windows refuses to rename a file over one another process has open, so a run
adding its test process to its marker at that moment failed with EPERM.

## Goals / Non-Goals

Fail a held file by name within its deadline and let the group go on, keep a stalled group's log, and stop the EPERM
message. Not a goal: a longer job limit or a retry of a stalled file.

## Decisions

- The watchdog adds a reporter to the coordinator (`watch-test-reporter.mjs`). It prints nothing and sends the
  watchdog each file's own `test:complete`, which Node emits once it has finished with the file: the file-level entry
  is the one whose name resolves to its file. A file stays timed from its worker's registration until that message;
  one finished before its registration was read is not timed.
- Adding a reporter drops Node's default, so with none named the default `spec` to stdout is named too; destinations
  are paired by position as Node requires.
- At the deadline a running worker is ended with its process tree as before. For an exited worker the watchdog lists
  the running processes and ends the worker's descendants, each started after its parent, counted from the worker's
  own start (`performance.timeOrigin`, sent at registration), so a process that took a reused id is not ended. The
  failure names each ended process; with none found it says so and the step limit still keeps the log.
- The step limit is 26 minutes: setup takes about a minute and the failure steps seconds, inside the 30-minute job.
  GitHub runs the later `failure()` steps after a step limit; after a cancelled job it kept no log.
- The marker rename is retried every 25 ms for up to two seconds on EPERM, EACCES or EBUSY; another run holds the file
  only while reading it.

## Risks / Trade-offs

- A descendant whose own parent already exited cannot be traced to the file and is not ended; the failure then says no
  process was found.
- Listing processes takes about a second, and only at a deadline.
- A group whose stall starts in its last eight minutes before the step limit fails at the step limit without the file
  record.
