# Tasks

## 1. Launcher

- [x] 1.1 Add `native/dev-launcher` (CMake target `xrb-dev-launcher`, static runtime, portable path policy).
- [x] 1.2 Job at creation, suspended start, verbatim command line, inherited environment, NUL stdin, passed-through streams and Node IPC channel, control pipe limited to the launcher's logon session, exit report.

## 2. Proof

- [x] 2.1 `dev-launcher.test.ts`: fast-forking child, parent exiting before its grandchild, Stop, owner closing the pipe, launcher killed, child failure and exit-code collision, nested jobs, quoting, folder and stdin, IPC, missing executable, foreign pipe, version and usage.
- [x] 2.2 Each guard removed once and the matching test shown failing; ten clean rounds at the delivered head.

## 3. CI

- [x] 3.1 Build the launcher only where `dev-launcher.test.ts` runs (control-panel group, named-files dispatch, nightly bisect); the test reads the native sources so a native-only change selects it.
