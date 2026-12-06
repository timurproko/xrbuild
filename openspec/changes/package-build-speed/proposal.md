## Why

A real hand-mesh station package (22,900 payload files, 3.96 GB) takes about 18 minutes before its archive is
written. A reproducible benchmark that drives the real pipeline over a synthetic closure of the same shape measured
where the time goes: each closure byte is read about 21 times, and each file is opened about 18 times, with
roughly 466 `lstat` calls per file across the build (10.7 million in total). Per-file overhead, not hashing bytes,
is most of the cost.

## What Changes

- Add the benchmark: a disposable synthetic closure driven through `buildDelivery`, attributing every file read to
  the code path and phase that made it, and timing single passes of the real hashing, copy and scan functions and
  of prototypes of each candidate.
- Remove work with no change to any integrity guarantee: the shared prerequisite graph is verified twice in
  staging, and destination-overlap checks walk every source file three times.
- Check each ancestor directory once per pass instead of on every file access, and re-check those directories when
  the pass ends; the accepted cost is a narrower window for a junction swapped in and back within one pass.
- Build the verified-tree fingerprint from the verify pass's own digests, compared with the declared inventory.
  This removes a full pass and closes a gap: today a staged file changed between the leak gate and the fingerprint
  is not detected for targets without archive reconciliation.
- Hash each file while copying it during staging, then digest the staged copy once.
- Run hashing, copying and content scans in a bounded, abortable worker pool that reports results in inventory order.
- Every check that is a content check today at the end of staging and before or after the packager stays a content
  check; replacing re-hashes with a size, time and file-id comparison was considered and not approved.
  `design.md` states exactly which threat each check catches and what is caught more weakly.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: states which changes Build must detect during a package build (a source, a staged file, a
  target's input), so faster passes cannot silently drop one.

## Impact

- `packages/control-panel/src`: `package-content.ts`, `package-staging.ts`, `hand-mesh-package.ts`,
  `hand-mesh-runtime.ts`, `plugin-payload.ts`, `delivery-gates.ts`, `delivery-report.ts`, `build-pipeline.ts`.
- `packages/control-panel/test/fixtures/package-build-bench.ts`: the benchmark (not part of the test suite).
- The implementation is based on the unmerged progress-reporting and versioned-folder work that changes the same
  passes; see `design.md`.
