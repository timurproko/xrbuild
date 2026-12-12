# Tasks

Read design.md Start here. Two ordered outcomes; no implementation until plan approval. Synthetic events only; no devices or ports 5192–5195.

## 1. Shared per-kind capture lifecycle preserves Hands behavior

- [ ] 1.1 Extract the existing lifecycle into one coordinator and a hands adapter, keeping the compatibility entry and all current Hands assertions; pass the existing hands-capture tests.
- [ ] 1.2 Keep clocks, Max, reservation, writer/checkpoints, one-save races and verified cleanup in the coordinator; pass the focused capture-writer and capture-recovery regressions listed in design.md.
- [ ] 1.3 Document the adapter registration seam and unchanged Hands boundary in the recorder README; ensure no second lifecycle/parser or unpublished cross-package imports are introduced.

## 2. Capture-ready Desktop mouse tracks share the take and survive reader/replay preflight

- [ ] 2.1 Register mouse plus explicit deferred keyboard/text handling; bind target/run/document/source/surface identities, idle eligibility and post-arm revalidation; add mixed-policy readiness truth-table tests in the existing broker/API/launch suites.
- [ ] 2.2 Map dispatch clocks and implement idempotent shared intent/applied/refused transitions with exclusive sequence fences; synthetic tests cover both uncertain edges, equality/future input, delayed pumps, lost/refused/stale controls, sixty-second Pause and quiet active-time Max.
- [ ] 2.3 Preserve delivered move/buttons/wheel/focus/cancel/capture-loss evidence in one bounded mouse track with original per-kind sequences and honest initial/periodic state checkpoints; tests prove no keyboard/text payload persists and mixed hand/mouse ordering is deterministic.
- [ ] 2.4 Reuse writer/checkpoint/finalization/recovery under stop races, retirement, faults, overflow and clock loss; real-journal tests prove verified incomplete prefixes, no zero-prefix row, no replacement-source adoption and retained activity until cleanup.
- [ ] 2.5 Add capture-to-clip-to-sole-reader-to-existing-mouse-preflight coverage, including recovered prefixes, representable budgets and silent held-state reconstruction; run the focused mouse-capture, mouse-playback and reader/format tests without API-dependent skips.
- [ ] 2.6 Derive optional kind summaries at normal/recovery publication, validate and preserve them through edits, and reuse the existing row detail for Mouse/Hands presence; library/browser fixtures prove legacy compatibility, one selection/transport and Hands-only isolation.
- [ ] 2.7 Update recorder, Desktop source and shared-contract documentation for Mouse+Hands scope, deferred typing and retained native limits; run focused browser fixtures and the CI-critical type/name/module-boundary, prerequisite-producer, public-build and embedded-boundary commands in design.md with short task-owned test roots and no unintended skips.
