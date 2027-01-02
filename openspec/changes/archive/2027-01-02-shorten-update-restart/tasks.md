## 1. Prepare service-free Update work and preserve component readiness

- [x] 1.1 Remember loaded revisions and discover pending workspace plugin work during preparation without claiming or starting it.
- [x] 1.2 Compare a content proof with the full readiness check and retain the full check when reuse is not faster.
- [x] 1.3 Keep all service creation, continuation work and listening after old-worker exit, including recovery and direct startup.
- [x] 1.4 Cover Update continuation safety with focused tests and retain existing component checks.

## 2. Keep host status reads from holding the Update handoff

- [x] 2.1 Hold and replay unfinished read-only host status requests during a warm transfer without delaying the switch.
- [x] 2.2 Preserve ordinary request draining, response integrity and recovery if a transfer is abandoned.
- [x] 2.3 Cover already-running reads, handoff retries, disconnects and unrelated requests with focused tests.
