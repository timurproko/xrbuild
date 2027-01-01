## 1. Wipe liveness

- [x] 1.1 Move the process listing and the per-id check into a module both the sweep and the wipe use.
- [x] 1.2 Test: an exited run whose id Windows refuses to open is wiped; a running one is kept; a failed listing keeps the run.

## 2. Workflow test roots

- [x] 2.1 Set `XRB_TEST_ROOT` on the raw hand transport, hand provider worker and hand acquisition steps in the host job and the native lane.
