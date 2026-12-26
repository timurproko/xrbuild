## 1. Bound stalled test worker execution

- [x] 1.1 Enforce the control-panel file deadline from outside the test event loop.
- [x] 1.2 Name the timed-out file and retain it in the regular failed-file record.
- [x] 1.3 Cover running stalls, leaked handles and healthy completion through the test runner; update CI documentation.

## 2. Repair fixture teardown at the owner

- [x] 2.1 Release browser fixture resources when its existing shutdown limit expires and cover the inherited-pipe ordering.
- [x] 2.2 Check the service rebuild fixture's shutdown ordering and retain enough evidence to separate assertion failures from teardown failures.
- [x] 2.3 Verify the affected browser and service scenarios, and state what the historical reports do and do not establish.

## 3. Remove the Plugins discovery readiness race

- [x] 3.1 Arrange startup and the held discovery scan so unrelated startup requests cannot consume the test's readiness window.
- [x] 3.2 Exercise the real Plugins view with discovery held, then release it with an error and verify the existing notification.

## 4. Stabilize the embedded recorder library browser test

- [x] 4.1 Preserve the embedded owner step's browser failure traces in the existing diagnostics upload.
- [x] 4.2 Diagnose the recorder's Hands page startup and fix the cause at its owner.
- [x] 4.3 Exercise the real Hands page and library, and repeat the previously flaky test in the isolated browser launcher.

## 5. Stabilize the package-list and live-input browser checks

- [x] 5.1 Synchronize the package-list event with its listener and the hover assertion with the actual row and opacity transition.
- [x] 5.2 Verify the open live-input dropdown anchor without postponing the immediate input and rollback checks.
- [x] 5.3 Retain both files' behavior assertions and repeat the previously flaky tests in the isolated browser launcher.
