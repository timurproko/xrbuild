# Tasks

## 1. Calibration fixtures cover mounted notices and explicit Rebuild recovery

- [x] 1.1 Resolve the passive Calibration page, prerequisite notice and Rebuild Retry failures without starting a compiler or touching a device.
- [x] 1.2 Preserve the observed warning, result access, failed-build state and successful reload assertions.

## 2. Publication and console fixtures assert settled user-visible states

- [x] 2.1 Reproduce and repair the retained publication, Build-to-Publish and workflow fixture failures without weakening the action, status or styling assertions.
- [x] 2.2 Repair the console, job log and associated layout checks where the recorded failures still reproduce; scope any fix to its established owner.

## 3. Shared page readiness and onboarding checks complete within existing deadlines

- [x] 3.1 Isolate the shared readiness and Settings navigation timeouts; verify affected callers rather than only the helper.
- [x] 3.2 Make the 60-second Chrome onboarding case pass while preserving the original root, route, catalog and no-write checks.

## 4. Launcher renders its own component from an installed embedded workspace

- [x] 4.1 Exercise the existing first-mount geometry check with declared dependencies and preserve its browser assertions under the required embedded job.

## 5. Remaining Windows fixtures complete with their documented prerequisites

- [x] 5.1 Reconcile the remaining historical failures against the latest base and existing owners; repair any still reproduced in this scope.
  - The batch Windows `Public build targets and leak gates` run [#2794](https://github.com/timurproko/xrbuild/actions/runs/50649091897) had one failure in the unchanged `session-closed-browser.test.ts` case: navigation reported `Page not ready`. The same job passed on main in [run #2797](https://github.com/timurproko/xrbuild/actions/runs/50650193294). The subsequent main update was merged normally into the batch before its next hosted run. The batch did not change that test or `browser-fixture.ts`; its workflow update only appended the Retry test after the Session closed case. No in-scope fix is indicated; the isolated hosted navigation failure remains a suspected timing flake.
- [x] 5.2 Record changed-case rejection evidence, clean repeat rounds and exact Windows hosted results. Keep unresolved failures and separate owners explicit.
  - `calibration-retry-browser.test.ts` rejected the prior readiness predicate once; the corrected predicate passed 10 consecutive Chrome rounds with 0 skips.
  - The batch Windows run recorded 79 tests: 78 passed, 1 failed and 0 skipped. The sole failure was the Session closed navigation-readiness case above; the main-branch Windows job passed. The separate `CI required` failure only reflected that public-build failure.
