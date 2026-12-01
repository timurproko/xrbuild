# Tasks

Approved for implementation. Groups match the draft PR's Implementation outcomes in order. Calibration and provider-distance dependency: merged PR 96, main revision `29e3c2f`; scalar extraction preserves the refiner policy.

## 1. Shared robust scalar calibration and geometry primitives preserve refiner behavior

- [x] 1.1 Reconcile the accepted PR 96 calibration and provider-distance revisions before implementation; record exact dependency revisions and stop for a scope decision if the shared extraction cannot preserve its behavior.
- [x] 1.2 Extract canonical topology and dependency-free scalar window, inlier, cooldown, bounded-update and shrink-target helpers without copying refiner base-vector or solver code; focused helper/refiner regressions retain existing defaults and numerical outputs.
- [x] 1.3 Add partial evidence, upper-tail noise, fresh-window/cooldown and multi-step shrink/deadband continuation regressions for shared helpers; document the separate refiner and stabilizer policies beside the helper and run only affected calibration tests.

## 2. A standalone direction-preserving kernel fixes finger segments without moving healthy roots

- [ ] 2.1 Add immutable explicit-state stabilization types and opt-in runtime package subpath with no live import; frozen-input repeat tests cover identity, side, source, epoch, geometry, configuration and clock/reset mappings.
- [ ] 2.2 Implement per-segment provisional/robust/mature learning with the planned median targets, bounded updates and event diagnostics; focused calibration tests assert fixed lengths between revisions and independent partial-finger progress.
- [ ] 2.3 Implement guide-direction outward reconstruction preserving wrist and healthy roots; independent bilateral provider-like tests assert exact lengths, measured directions, all algebraic tip/update bounds and intentionally unchanged palm spokes.
- [ ] 2.4 Add known-geometry thumb/index approach, reversal and stop traces at 30/60 Hz and irregular cadence; tests expose tip, midpoint and aperture error without endpoint pinning or hidden smoothing, and runtime README documents the opt-in capture-only API and limits.

## 3. Palm-local outlier holds retain acquisition evidence and correction-contract provenance

- [ ] 3.1 Implement bounded robust palm transport, simultaneous neighbour/whole-digit gating and persistent-candidate release; targeted tests distinguish isolated faults from fast rigid motion and valid persistent articulation without a global speed cap.
- [ ] 3.2 Implement per-joint local holds, dependency masks, original support references and staggered expiry; tests cover zero-score/nonfinite garbage independence, moving/rotating palms, missing history, isolated wrist failure and unavailable-output reasons.
- [ ] 3.3 Add capture-result conversion to existing unchanged/constrained/inferred/held kinds without process/sample activation; existing contract validation and new provenance tests confirm unchanged scores, wrist, tokens, genuine held references and no fabricated support refresh.
- [ ] 3.4 Document support versus correction provenance and the finite-contract/nonfinite-kernel boundary in runtime/correction docs; focused contract tests and disabled-path import checks show no live filtering, prediction, recording or gesture changes.

## 4. Offline variants expose SDK-relative quality, fault recovery, pinch drift and cost on both recordings

- [ ] 4.1 Add standalone and SDK-composed stabilizer descriptors through existing variant/cost seams, retaining raw/SDK defaults and independent state; new adapter tests cover immutable frames, historical positive scores, rejection reasons and reset parity.
- [ ] 4.2 Reuse reconciled matched capture-distance metrics and add raw-denominator coverage, root/segment splits, per-bone revision CV, evidence/event diagnostics and thumb/index midpoint/aperture results; targeted stability/provider-distance regressions retain existing reference and fault definitions.
- [ ] 4.3 Replay both unchanged recordings and every existing seeded fault through the four primary columns; external deterministic JSON plus a results document record exact revisions, hashes, settings, counts, per-scenario peaks/recovery and every predeclared acceptance pass/failure.
- [ ] 4.4 Reuse the warmed cost runner for complete callback/state/output assembly with optional SDK processing; external timing JSON records environment, mean/P50/P95/P99, CPU and cold/provisional/mature phases against the stated cost gates.
- [ ] 4.5 Publish reproducible focused commands in the stability guide and results document; targeted new/runtime/shared-helper/variant/stability tests and OpenSpec validation are listed with exact outcomes, and remaining gaps explicitly retain non-live experimental status without relaxed thresholds.
