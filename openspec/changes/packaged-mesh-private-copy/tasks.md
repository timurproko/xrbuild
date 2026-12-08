## 1. Private verified copy for hard-linked installs

- [x] 1.1 Detect a link-count-only refusal and switch to copy mode; other refusals still fail.
- [x] 1.2 Copy the inventory and supervisor into the per-user generation folder under a per-user lock, publish by rename, verify the copy with the unchanged check and launch from it; reuse, repair once and retire old generations.
- [x] 1.3 Give the copy its own cancellable allowance and report copy progress with step runtime while Verifying.

## 2. Background failure logging

- [x] 2.1 Record an internal cause with each failure and log `[mesh] Failed: <reason> (<cause>)` and the private-copy summary to host.log, without absolute paths or the credential.

## 3. Native hard-linked install test

- [ ] 3.1 Add a hard-linked install fixture with a test-only data root covering Ready through the copy, single-link copies, reuse, tamper repair, hash mismatch and cancellation.

## 4. Documentation and producer pin

- [ ] 4.1 Document the private copy, its location, cost and logging in `docs/hand-mesh-plugins.md`.
- [ ] 4.2 Re-pin `REVIEWED_PREREQUISITE_PRODUCER` and run its test.
