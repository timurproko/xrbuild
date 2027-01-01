# Tasks

## 1. Launcher

- [x] 1.1 Add `native/dev-launcher` (CMake target `xrb-dev-launcher`, static runtime, portable path policy).
- [x] 1.2 Job at creation, suspended start, verbatim command line, inherited environment, NUL stdin, passed-through streams and Node IPC channel, control pipe limited to the launcher's logon session, exit report.

## 2. Proof

- [x] 2.1 `dev-launcher.test.ts`: fast-forking child, parent exiting before its grandchild, Stop, owner closing the pipe, launcher killed, child failure and exit-code collision, nested jobs, quoting, folder and stdin EOF, IPC, missing executable, foreign pipe, version and usage, built binary without runtime DLL or elevation.
- [x] 2.2 Guards removed one at a time and the matching test shown failing, except removing the wait on the empty job, which still passes. The foreign-pipe test proves refusal of a taken name only. The built-binary check reads only the listed runtime DLL names and the asInvoker marker; it failed for a dynamic-runtime build and for a requireAdministrator manifest. Not shown: the logon-session restriction, console streams, the control-failure and unknown-root reports, the early-disconnect and result-race paths. Ten clean rounds at the delivered head.

## 3. CI

- [x] 3.1 Build the launcher only where `dev-launcher.test.ts` runs (control-panel group, named-files dispatch, and inside the nightly bisect command for that file); the test names the native files in literal `new URL` calls so a native-only change selects it, checked with the planner.
