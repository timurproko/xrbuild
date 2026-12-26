## Why

A control-panel test worker can remain alive after a test reports a failure or after its teardown deadline. When that happens, the CI group can reach its job limit without a failure summary or a failed-file record for the next run.

## What Changes

- Bound stuck control-panel test worker execution and report the timed-out file independently of its own event loop.
- Fix reproduced browser or rebuild fixture leaks at their owner, with regression tests that exercise the failure ordering.
- Remove the Plugins discovery test's dependence on which startup requests the browser sends before the held scan ends.
- Diagnose and repair recorder library browser startup in Embedded public boundaries, and keep readiness diagnostics if it fails.
- Stabilize the package list's new-build and hover checks and the live-input dropdown's geometry check without weakening their assertions.
- Keep shared test selection, failed-file reruns and nightly planning unchanged.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: Control-panel groups report a named test worker timeout without waiting for the job deadline.

## Impact

Control-panel test execution, fixture cleanup, CI diagnostics and developer documentation. No panel UI or installed-product behavior is planned.
