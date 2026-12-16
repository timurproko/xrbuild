# Tasks

## 1. Update succeeds for ahead-only workspaces and restarts safely

- [x] 1.1 Return success for a freshly fetched ahead-only checkout, preserve its branch, index and files, and keep any ahead note in the log. Add focused Git and Update tooltip tests for ahead-only success, workspace build eligibility, and unchanged divergence refusal.
- [x] 1.2 Present distinct, plain recovery guidance for divergence, a conflicting local source edit, and fetch failure. Cover these and partial success in the result and UI tests.
- [x] 1.3 Own pending Update restart on the originating panel, with no browser restart retries. Exercise automatic restart on a disposable panel, Later then reload and Stop during a live session, and refusal of a stale confirmation on a replacement.
- [x] 1.4 Continue eligible workspace plugin follow-up, with activation-dependent work succeeding as a distinct pending-activation result backed by a scoped receipt. Exercise only that step resuming after restart, stale receipts, genuine failures, no repeat checkout, and no restart loop. Update the README and recovery docs.

## 2. Text App settings save and reach the managed app live

- [x] 2.1 Add shared string, length, URL and effective-payload validation with declaration, saved value, launch codec and document stamp tests. Preserve old types and escaping.
- [x] 2.2 Render a labelled text input in App settings and commit on blur or Enter without duplicate writes. Cover keyboard behavior, validation, read-only rendering and save/reopen in browser tests.
- [x] 2.3 Carry the exact string from saved launch to a run-scoped live override; use a neutral URL consumer to prove that a subscription updates app content and Stop restores the saved value. Document declaration fields, bounds and delivery behavior in the App settings guide.

## Workflow follow-up

- Wire the first real consumer in an authorized checkout of the private app's owning repository, using the text default at startup and regenerating the QR on subscription updates. Keep the public core proof neutral.
