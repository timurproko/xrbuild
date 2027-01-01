## Why

A Dev server is started through a cmd wrapper and its children are tracked afterwards by listing processes. A child that
forks before the tracker looks, or whose parent exits first, escapes it, so Stop can report success while a process
survives. A Windows Job Object that exists before the command's first instruction contains every descendant without
tracking.

## What changes

- A standalone Windows launcher, `xrb-dev-launcher`, starts a command inside its own kill-on-close Job Object, keeps
  the command's quoting, environment, streams and Node IPC channel, works inside an outer job, and, on success, exits only once
  the job is empty, saying so on its last stderr line. If the job is not empty after ten seconds it exits 122 and says so.
- Its CMake target follows the portable native artifact policy of the mesh supervisor.
- A control-panel test drives it on a disposable process tree. CI builds the launcher only for a group or dispatch that
  runs that test, and nightly bisect builds it when the commit has it.
- Nothing in the panel uses it yet: the release artifact, the panel's download check and the replacement of the process
  tracker come in a later change.
