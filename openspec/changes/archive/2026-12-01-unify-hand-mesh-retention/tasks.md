# Tasks

## 1. Mesh benches attribute unavailable geometry to worker omissions and client rejection rules

- [x] 1.1 Extend `packages/sdk/test/mesh-motion-bench.ts` with paired app/Hands/candidate policies, realistic neutral heavy/light timing profiles, per-hand omission fixtures and deterministic attribution; verify age-only, residual-only, overlap and omission cases against known schedules with focused tests.
- [x] 1.2 Adapt `packages/control-panel/test/fixtures/mesh-motion-wall-bench.ts` and its worker fixture to compare the actual app defaults and Hands policy with real transport, capture source-to-render timing and omission/drop reasons, and close every owned process in cleanup; verify with an explicit disposable run and keep raw output in the task folder.
- [x] 1.3 Record the before-policy comparison and timing methodology in `docs/hand-mesh-motion.md`, including visible residual/source-age distributions and the difference between processor omission and client rejection; verify the tables are reproducible from bench rows and do not double-count transport costs.

## 2. Apps and Hands share bounded pose-checked mesh retention with hysteresis and immediate safety fallback

- [x] 2.1 Add one runtime-owned policy and align client/protocol dispatch allowance with measured candidate limits; remove Hands-local overrides and exercise both production construction paths with focused parity tests that fail on renewed policy divergence.
- [x] 2.2 Replace frozen-transform carry with per-hand elapsed-time hysteresis, current-pose revalidation, bounded soft-limit grace and clean recovery; verify isolated excursions do not flicker, persistent excursions expire and repeated omissions never refresh age or grace.
- [x] 2.3 Clear held/visibility/drawing state on wrong hand or handedness, epoch/revision/generation changes, unsupported or degenerate palms, coasting/loss, failed/malformed exchange and disposal; verify targeted mesh client, motion, generation and drawing-state regressions including in-flight late replies and far-residual rejection.
- [x] 2.4 Document the shared runtime policy and safety/hysteresis semantics in `docs/hand-mesh-motion.md`; verify there is no second standard-consumer policy or documentation claiming frozen carried geometry is current.

## 3. Shared-policy limits and motion documentation match measured visibility and attachment bounds

- [x] 3.1 Execute paired virtual and real-transport benches for still/normal/fast/severe articulation at applicable 30/60 Hz and heavy/light/labelled-slower timing, with isolated and burst omissions; verify unavailable fractions split by age/residual/overlap, worker omission supply, transitions, visible residual/age P50/P95/P99/max and wrist attachment error are retained in task-owned output.
- [x] 3.2 Select the least permissive measured shared bounds within the accepted preview safety envelope, update deterministic boundary regressions and the OpenSpec delta with concrete values, and explain any recommendation differing from the preview; verify ordinary motion improvement without hiding stress, omission or real-rig limitations.
- [x] 3.3 Complete the before/after app-versus-Hands tables and reproducible targeted commands in `docs/hand-mesh-motion.md`; verify policy parity and safety tests pass, OpenSpec validates, every disposable server/browser/worker is stopped, and report any unavailable real-plugin or accelerator evidence honestly.
