# Design

## Context

See `proposal.md` for motivation and `audit.md` for exact upstream/main line references. PR 91 merged during planning: this plan-only branch has been fast-forwarded to current main `5dade3cecc8a45687a2fe6dd8792e6c7cea4d79a`, not stacked on or duplicating that PR. Scoped diff confirms the audited source/tests are identical to its approved head. The existing module is pure explicit-state capture mathematics: fixed anatomy, weighted rigid palm fit, five independent four-angle finger fits, support deadlines and immutable raw evidence. Its DLS loop already accepts only improving feasible candidates and raises damping after rejection. Main already has the recording/fault harness and trusted local `--variants` import.

The separate correction contract in PR 92 defines `process` at capture time and `sample` at display time. It is not live ingress. This task does not add a plugin adapter or silently satisfy `sample` with capture-only output.

## Goals / Non-Goals

**Goals:** Recover from a plausible but wrong accepted state; hold unsupported articulation in palm-local coordinates; make bounded solver termination and weighting intelligible; measure changes through the existing hierarchy and identical benchmark data.

**Non-Goals:** Display-time smoothing/extrapolation, gesture decisions or false-event measurement, plugin activation/runtime fallback, coupled full-hand optimization, learned reinitializers, model assets, camera visibility inference or provider-specific branches. Raw recording and provider ABI remain untouched. Do not infer physical accuracy from a fixed-bone model or a provider-coordinate reference.

## Decisions

### 1. Tracking and recovery are distinct fits, sharing a measurement-only selector

Keep the current palm-then-fingers architecture and its normal previous-pose initialization. Split immutable current-measurement eligibility (finite/positive score, length and current palm/finger consistency) from prediction-derived tracking gates. Track reliable disagreement over elapsed capture time in bounded state; expose which fingers/palm triggered recovery. Persistent coherent disagreement permits a second solve from current palm alignment and measured finger directions, with weaker temporal/continuity weights.

Score both hypotheses on the same eligible observations using one robust measurement objective and identical noise scales; prediction disagreement and priors cannot make recovery ineligible or distort the shared comparison. Check finite FK, active angular feasibility, palm conditioning and minimum measured support before accepting either. Require meaningful improvement with deterministic tie handling to avoid noise-driven switching. A local finger discrepancy reinitializes only that finger; broad palm-consistent movement updates the whole hand without treating every joint as an isolated outlier. Reset recovered articulation velocity, plus rigid velocity for whole-hand recovery, rather than turning the correction displacement into predicted motion. Do not reset/relearn accepted anatomy on recovery.

Alternative rejected: simply lower all trust thresholds or disable temporal priors globally. That weakens outlier protection without breaking the self-reinforcing prediction gate. Reusing the current measured seed alone is insufficient because its objective and evidence remain tracking-biased.

### 2. Unsupported DOFs have explicit last-supported local state

Retain last-supported local angles separately from transient solver predictions where necessary. During unsupported intervals hold the affected articulation within its original grace deadline, run FK with the newly supported palm, and decay stored angular velocity exponentially using elapsed capture time. Held angles do not integrate that velocity; decay prepares a safe later resume instead of indefinite extrapolation. Rejected positive-score observations are unsupported too. Partial fingers retain unsupported DOFs without needlessly preventing observable proximal articulation from fitting.

Keep existing per-articulation expiry/neutral forgetting and whole-palm expiry policy; palm loss cannot renew an older finger deadline. Expose capture-relative age or null, not zero-age inferred evidence. For total palm loss keep the current non-extrapolating hold within grace. Do not freeze world XYZ during a supported palm move. Alternatives rejected: infinite hold or world-space freezing.

### 3. Instrument monotonic acceptance; bound work deterministically

Retain the current small DLS/Jacobian/rollback machinery. Return accepted-cost history or compact initial/final/best cost, iterations, rejected steps and damping information sufficient for focused tests. Validate tentative finite pose/constraints and actual objective decrease before committing. Share a finite work allowance across normal and recovery solving so a second initialization cannot double unbounded work; a zero iterative budget still has a valid initial accepted FK candidate.

Use an optional deterministic iteration/evaluation budget rather than an ambient wall-clock read inside the pure transition. This preserves repeatability and makes forced exhaustion testable. Elapsed callback/runtime allowances remain the correction-contract owner's concern. Return explicit converged, budget-exhausted and insufficient-measurements statuses (with per-finger termination and top-level support details); existing stale/unknown/expired/cold-unavailable reasons remain distinct. A budget exhaustion result is valid corrected/held output, not an instruction to inject raw coordinates or latch plugin bypass.

### 4. Diagnostics separate evidence from influence; residuals use scalar whitening

Expose provider score, bounded noise scale in metres, missing/nonfinite/length/jump/palm-consistency flags, normalized residual, robust influence weight and nullable age since accepted support. Preserve the existing metre displacement diagnostic and provenance. Support acceptance is not inferred from a low fit residual alone.

Estimate one scalar per joint causally from a bounded robust history of accepted, supported palm-local innovations in stable/coherent intervals, accounting for elapsed time. Exclude rejected samples and reset context-specific histories alongside existing identity/epoch/geometry resets. Use a documented finite startup default, lower/upper bounds and minimum history; do not let current rejected data inflate its own noise or normalize away deliberate rigid/articulation motion. Evaluate `e_j = (FK_j - raw_j) / sigma_j` before Huber, with a dimensionless knee; scale prior residuals consistently. Keep a fixed-noise configuration equivalent to the 8 mm knee for controlled comparison and retain the original-refiner baseline by exact revision outside the repository. Bounds/estimator constants and every effective configuration must be serialized in the benchmark evidence. Full covariance and confidence calibration are not claimed.

### 5. Mathematical terminology and conditioning are corrected, not rebuilt

The existing `shapeConsistency` term compares previous local articulated FK and is not a bone-dimension penalty. Rename the public control/documentation to `articulationContinuity`; preserve `shapeConsistency` as a deprecated alias, with the new option taking precedence when both are provided. Keep independent temporal and continuity controls and zero rigid-motion continuity cost. Measure on/off articulation lag, reversal/stop overshoot and noise/error trade-offs before recommending a default. The delta updates the landed aligned-shape requirement terminology, retaining its scenarios and compatibility alias.

Keep quaternion tangent-space prediction. Define temporal translation residual as `(t - t_pred)/s_t` and rotation residual as `log(q * inverse(q_pred))/s_r`, using shortest relative rotation and separate metre/radian scales; never subtract mixed pose components. Any palm temporal regularization uses this residual and the same accepted-update rules, while finger continuity remains palm-local. There is currently no mixed-Euler bug or existing palm rotation-prior objective to patch; do not claim otherwise or add a coupled optimizer just for terminology.

Strengthen rigid registration with a weighted, scale-relative rank-two/triangle-spread condition on valid source and target anchors. Recheck after robust reweighting. A third nonzero spatial eigenvalue is not required: normal palm geometry is planar. Keep the existing proper rigid transform and frozen active scale, with a labeled insufficient-support result rather than an arbitrary orientation near degeneracy. Alternatives rejected: volume/rank-three tests and free similarity scale.

### 6. The benchmark is an adapter, not production ingress

Add `packages/sdk/test/hand-refiner-variants.ts` exporting `variants` through the existing seam, with per-context pure refiner state, copied raw inputs and retained scores/clocks/identities. Include hardened capture-only fixed/adaptive-noise columns and explicitly labeled refiner + SDK compositions. Do not change built-ins or make refiner + independent SDK XYZ filters sound like the planned correction-plugin temporal path. Available held coordinates retain acquisition scores and separate module diagnostics; absent output is recorded honestly, not silently filled with raw or an expired pose.

For before evidence, use the exact merged PR 91 implementation via disposable modules under the crew task folder, adapting imports there; do not vendor old source or duplicate upstream project files. Compare original default, hardened fixed 8 mm, hardened normalized-noise, continuity on/off, raw and today's SDK at the same benchmark revision, lead, seed and fault schedule. Record any baseline revision differences if PR 91 changes before merge.

Reuse existing quality/recovery definitions and two fixture hashes. Report all 13 fault scenarios per recording, null/skipped/censored outcomes, sample coverage, still jitter, display-reference RMS/P95 lag error, per-track/per-bone CV, angle jumps/eligible and jump magnitudes. Recording display lag remains a distance, not a latency in ms. Synthetic known-motion lag search additionally reports capture-time world/local articulation lag and overshoot, including pinch geometry reversal/stop/loss without asserting gesture events.

Measure warmed per-hand per-frame elapsed mean/P50/P95/P99 and aggregate process CPU with pregenerated inputs, for clean and injected-fault runs and startup/calibration/steady-state where meaningful. Report raw/no-op, SDK and refiner/composed costs with denominators and timing boundaries, excluding fixture parsing, cloning, fault generation, metrics, transport and rendering. Extend the focused cost runner or test-side timing helper, not live runtime instrumentation. Keep detailed generated JSON/logs in the crew task folder; commit reproducible commands, settings and concise result tables/limitations in docs.

## Risks / Trade-offs

- [Recovery trusts coherent but wrong raw geometry] → Require current anatomical consistency, persistence, shared objective improvement and validity; report failure/recovery trade-offs rather than guarantee camera truth.
- [Noise estimator learns real articulation/model mismatch] → Bounded robust accepted-support history, rigid-motion removal, stable-interval gating and fixed-knee ablations; call it estimated measurement scale, not calibrated sensor uncertainty.
- [Holding and new support resets cause discontinuities] → Matched elapsed-time tests, selective recovery velocity reset and explicit age/grace; presentation smoothing remains separate.
- [More candidates increase runtime] → Shared work budget, per-finger recovery and clean/fault cost reporting; no hard real-time guarantee from one development machine.
- [Independent SDK filtering reintroduces variable bones] → Separate capture-only/composed columns and preserve today's SDK as an unchanged reference.
- [Base or contract advances before implementation] → Re-read exact landed code/specs after approval and adapt in place, never duplicate prerequisite files. PR 91 is already merged; PR 92 remains a separate contract boundary.
- [Correction capture output preserves raw wrist but this module fits wrist] → Record the adapter mismatch for the correction-stage owner; do not claim this test adapter is production-contract integration.

## Migration Plan

1. Publish only planning artifacts as a draft PR on this main-based branch; stop for approval. No runtime files or behavior change in the planning commit.
2. PR 91 is verified merged and incorporated by fast-forward before publishing the plan. After approval, re-read landed source/specs and preserve existing entry/API and tests; there is no remaining PR 91 wait and no cherry-pick or recreated dependency files.
3. Implement outcomes in priority order, adding focused tests and ticking each outcome only after its code/tests land. Keep compatibility alias and existing grace/context policies.
4. Publish comparative docs and limitations with focused validation; report immediately after push. No activation, ready marking or merge by this task.

## Follow-up ownership

- `hand-refiner-smoothing`: estimatedPose/displayPose, capture-time versus display-time temporal ownership, constraint-preserving smoothing and prediction, repeated sampling and evidence age.
- Ingress slice: capture pose consumed by gestures, unsupported-articulation admission, capture-count debounce, false pinch/grab initiation and event delay/overshoot/loss measurements.
- Correction-stage contract: plugin/runtime failure policy, soft callback allowance versus routine solver-work exhaustion, exact off-path parity and wrist-preserving capture adaptation. None of these gaps is hidden by a benchmark column.
