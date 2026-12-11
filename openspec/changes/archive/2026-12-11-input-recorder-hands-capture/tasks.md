## 1. Published capture target and clock metadata

- [x] 1.1 Publish scoped passive capture-target/clock interfaces with exact epochs and enabled-kind policy; verify synthetic target/raw broker tests and no acquisition calls.
- [x] 1.2 Bind actual managed-run and Hands lifecycle/acknowledged Pause, including transition timestamps; verify owner authorization, pause/resume and retirement fixtures.
- [x] 1.3 Preserve managed launch provider version and document/pin the public boundary; verify provider, plugin API surface/browser tests and strict types.

## 2. Owned bounded hands capture lifecycle

- [x] 2.1 Implement passive eligibility/start rechecks, shared activity reservation and raw hand adapters using the existing writer; verify fresh/empty/stale/unsupported-kind and contention fixtures.
- [x] 2.2 Implement pause-aware mappings, bounded admission/watermarks/checkpoints and independent active-time Max; verify fake-clock Pause, no-input/hidden UI deadlines and raw precision.
- [x] 2.3 Implement idempotent finish/drain, target/manual/max races and owner/error cleanup with active-file protection; verify exactly one saved entry and retained partials/leases on failures.

## 3. Approved Input recorder UI integration

- [x] 3.1 Wire generation-bound Record eligibility/commands and Recording/Saving status; verify actual isolated plugin browser fixtures with synthetic capabilities only.
- [x] 3.2 Render the existing live red current/max strip without In/Out and reconcile committed selection once; verify empty capture, saving, Pause, drawer closure and range/library regressions.
- [x] 3.3 Rename user-facing labels without technical/config migration and document usage/limits; run targeted owner/prerequisite/pin/boundary checks and report exact head, known gaps and cleanup.
