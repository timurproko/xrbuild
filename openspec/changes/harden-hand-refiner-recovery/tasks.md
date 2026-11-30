# Tasks

Plan approved; implementation follows the six outcomes below. PR 91 is merged; branch base is `5dade3cecc8a45687a2fe6dd8792e6c7cea4d79a`. Each numbered group corresponds, in order, to one PR Implementation outcome. Comparative results and explicit limitations are in `docs/hand-refiner-results.md`.

## 1. Measurement-initialized recovery

- [x] 1.1 Separate current-measurement eligibility from prediction-derived tracking gates and add elapsed-time persistent-disagreement state; focused frozen-input tests must show returning clean measurements remain recovery-eligible.
- [x] 1.2 Fit normal and weaker-prior measured-geometry candidates, compare identical-support measurement objectives and apply validity checks; wrong-palm/wrong-finger exact-model tests must recover within 2 mm within 100 ms and never relearn accepted anatomy.
- [x] 1.3 Recover only affected fingers when possible and reset recovered velocity; tests must preserve unrelated state and prevent next-capture relapse, while matched coherent whole-hand versus isolated-joint motion remains correctly classified.
- [x] 1.4 Update the runtime README recovery/evidence contract and run focused recovery/context/immutability regressions; record exact commands and outcomes alongside the delivered API behavior.

## 2. Palm-local unsupported articulation

- [x] 2.1 Retain last-supported local articulation independently of transient predicted fits and fit only observable DOFs; a missing-finger translating/rotating-palm test must hold local angles while world joints move through FK.
- [x] 2.2 Add elapsed-time unsupported angular-velocity decay and nullable per-joint capture support age; variable-dt/drop tests must agree at matched elapsed times, and positive-score rejected points must not extend support.
- [x] 2.3 Preserve per-articulation and palm grace deadlines, context resets and expiry forgetting; staggered-loss tests must reject deadline renewal and no-palm indefinite extrapolation.
- [x] 2.4 Document holding, decay, age and expiry in the runtime README and run the targeted local-hold/lifetime regressions, preserving the existing zero-score garbage invariance checks.

## 3. Accepted solver state and explicit bounded outcomes

- [x] 3.1 Instrument the existing finite feasible objective-improving DLS acceptance/rollback/damping path; focused tests must show rejected steps cannot alter accepted state or increase accepted objective.
- [x] 3.2 Share a deterministic bounded work allowance across tracking and recovery, preserving the best accepted initial/iterated pose; forced zero/small-budget tests must return finite fixed-bone output with explicit budget exhaustion.
- [x] 3.3 Distinguish convergence, budget exhaustion and insufficient measurements, retaining stale/cold/unknown/expired reasons and per-finger diagnostics; focused available-held and unavailable tests must establish status/support semantics.
- [x] 3.4 Document solver work allowance and outcome handling in the runtime README and run only the solver/status regressions; routine work exhaustion must never request raw runtime bypass.

## 4. Interpretable noise-normalized evidence

- [x] 4.1 Add per-joint provider score, estimated scalar noise, geometric flags, normalized residual, robust weight and support age diagnostics; tests must preserve exact input scores and distinguish geometric rejection from robust downweighting.
- [x] 4.2 Estimate bounded causal per-joint scalar noise from accepted supported history with elapsed-time/stability gating; seeded unequal-noise and coherent-motion tests must show finite estimates without contaminating histories with rejected data.
- [x] 4.3 Whiten residuals before Huber and retain a fixed 8 mm-knee mode; targeted solver/weight tests must verify the cost/derivative weighting, fixed-mode equivalence and zero/nonfinite-measurement independence.
- [x] 4.4 Document defaults/bounds/units/reset behavior and the distinction between influence, support and provider confidence; run focused evidence/noise tests and record reproducible configurations for later benchmark columns.

## 5. Mathematical contract and conditioning

- [x] 5.1 Rename the configuration penalty to articulationContinuity with deprecated shapeConsistency alias and documented new-option precedence; alias/independent-ablation tests must agree and preserve zero rigid-motion penalty.
- [x] 5.2 Express temporal rotation error through shortest relative quaternion rotation with separately scaled angular/translation residuals; sign-equivalence/wrap tests must stay continuous and no mixed Euler/metre subtraction may enter fitting.
- [x] 5.3 Strengthen scale-relative weighted palm conditioning after robust reweighting; nearly collinear perturbation tests must hold or expire without flips, while normal planar positive controls across supported anatomy sizes remain valid with fixed scale.
- [x] 5.4 Add known-motion start/reversal/stop/loss articulation geometry tests, on/off continuity lag and overshoot measurements; runtime README results must distinguish model capture-time geometry from unmeasured gesture events and deferred display prediction.

## 6. Comparable stability variant and measured results

- [x] 6.1 Add the opt-in test-side hand-refiner-variants module using the existing Variant and CLI seam, with capture-only and clearly labeled SDK-composed fixed/adaptive/continuity configurations; focused adapter/CLI tests must prove immutability, context reset, score/clock preservation and no raw substitution on unavailable output.
- [x] 6.2 Run the exact original-refiner revision and hardened configurations against both existing recording hashes and every identical injected fault schedule, retaining raw/today's SDK columns; emit detailed JSON outside the checkout and concise docs tables for recovery, jitter, display-reference lag error, bone variation, angle jumps and sample coverage.
- [x] 6.3 Extend focused cost measurement for pregenerated recording/fault inputs; report warmed elapsed mean/P50/P95/P99 and CPU per hand/frame with counts, environment, timing boundaries and startup/calibration/steady distinctions where applicable.
- [x] 6.4 Update docs/hand-stability-bench.md with runnable commands, fixed-8-mm and continuity ablations, before/after limitations and named display/gesture/fallback follow-ups; targeted refiner, variant, benchmark and entry tests plus strict change validation must pass without running the full suite.
