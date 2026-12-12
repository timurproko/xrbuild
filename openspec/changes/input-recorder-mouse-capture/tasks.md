# Tasks

## 1. Shared per-kind capture coordinator preserves Hands behavior

- [x] 1.1 Add literal Hands baseline cases before refactoring and pass them against the original implementation without changing existing assertions.
- [x] 1.2 Extract the common lifecycle into one coordinator and register the hands adapter through the existing compatibility entry; preserve payloads, eligibility, clocks, Max, checkpoints, one-save races and verified cleanup in the focused owner regressions.
- [x] 1.3 Document the adapter seam and unchanged behavior in the recorder README; pass the focused browser fixture and run the CI-critical type/name/module-boundary, prerequisite-producer, public-build and embedded-boundary checks in design.md, reporting every failure or unavailable check exactly.

Coverage handoff: owner regressions, recorder browser, types, names, module boundaries, producer pins and canonical-path public build passed. Embedded workflow failed during UI Kit preparation; the fresh native compiler fixture reached browser checks but failed on missing providerSchemas. Drive-alias attempts also failed path canonicalization and were retried canonically for public/embedded fixtures. These broader fixture failures are reported for the coordinator's combined CI/review fix round, not represented as passing checks. No native/core/UI production code was changed to conceal them.
