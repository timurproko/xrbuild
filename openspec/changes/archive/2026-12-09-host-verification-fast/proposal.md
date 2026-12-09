## Why

A host rebuild that publishes a new runtime spends about 31 s in `host portable verification`. The investigation
(task `host-verification-cost`) found that 29.8 s of it is `nativeBuildRootLeak` searching every `.exe`/`.dll` for the
author and build roots on one thread, and 26.3 s of that is `libcef.dll` (285 MB), a supplier file that only changes
when dependencies are bumped. A normal host source edit changes only `app-host.exe` (and possibly
`mesh-supervisor.exe`), which take under 0.1 s to scan.

## What Changes

- **Reuse of verified files.** A file of the new runtime whose relative path and content hash equal a file of the
  previous runtime is not scanned again, when that runtime's receipt records that it was verified with the same roots,
  the same reviewed supplier hashes and the same verifier version. The record is a new receipt field,
  `portableCheck`, bound to the runtime by the receipt's existing `portableOutput` fingerprint, which is checked by
  re-hashing the previous runtime before the build. Anything missing, changed or different scans as today. The final
  re-hash of every new file stays.
- **A verifier version with a guard test.** `PORTABLE_VERIFIER` is raised whenever the scan rules change; a guard test,
  like `COMPONENT_RECIPE`'s, records the hash of the rule files and fails until the author decides whether the rules
  changed.
- **Parallel root search.** The same 1 MiB windows (same overlap, same four decodings, same matcher) are spread over a
  pool of worker threads; the verdict is the OR of the window verdicts, as the sequential loop computes. Files of at
  most 4 MiB are scanned on the calling thread. Cancellation and errors end the scan as before.
- **The kept-runtime shortcut also compares the verification.** A host build whose output equals the published runtime
  keeps it only when the runtime was verified with the same `portableCheck`; otherwise it publishes and verifies a new
  runtime. This closes the gap the investigation found: a changed home, workspace or dependency root used to keep a
  runtime verified against the old roots.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: how host portable verification reuses earlier results and when an unchanged host output keeps its
  runtime.

## Impact

- `packages/control-panel/src`: `portable-native.ts`, new `portable-scan.ts` and `portable-scan-worker.ts`,
  `host-artifacts.ts`, `host-build.ts`, `prerequisite-producer.ts` (re-pin with a review note).
- Tests: `portable-runtime.test.ts`, `host-runtime-reuse.test.ts`, a new verifier guard test.
- A runtime published before this change has no `portableCheck`: its first rebuild scans every file once (in
  parallel), and a build whose output equals it publishes a new runtime once instead of keeping it.
- Delivery gates, supplier reviews, the matcher (`containsProtectedAuthorPath`) and the marker scan are unchanged.
