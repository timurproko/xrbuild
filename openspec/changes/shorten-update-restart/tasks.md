## 1. Keep host status reads from holding the Update handoff

- [x] 1.1 Hold and replay unfinished read-only host status requests during a warm transfer without delaying the switch.
- [x] 1.2 Preserve ordinary request draining, response integrity and recovery if a transfer is abandoned.
- [x] 1.3 Cover already-running reads, handoff retries, disconnects and unrelated requests with focused tests.
- [x] 1.4 Retain the existing activation order and full component readiness check when their proposed optimizations do not meet the evidence threshold.
