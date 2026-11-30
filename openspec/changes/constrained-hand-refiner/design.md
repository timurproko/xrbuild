# Design

## Context

See `proposal.md` for motivation. `packages/runtime/src/hand-source.ts` currently prepares geometry then calls `HandInput.push`; `hands.ts` independently filters joint axes, uses positive scores as acquisition support and defaults to 400-ms grace. The Hands consumer can impose a shorter lifetime. Existing optional mesh processing consumes copied final poses and cannot replace input joints. This change supplies mathematics only: none of those paths is edited or implicitly opted in.

## Goals / Non-Goals

**Goals:** An immutable deterministic single-hand transition, reusable forward kinematics, fixed anatomy, bounded causal state and transparent diagnostics. The model and all math are authored without external model assets or runtime dependencies.

**Non-Goals:** Correction-plugin discovery/settings, ingress integration, SDK smoothing changes, native ABI extensions, gesture recomputation, raw-recording changes, mesh changes, collision/contact physics, camera-specific confidence, and the parallel stability harness. Exact lengths apply to this module's output only; downstream independent smoothing can break them and must be addressed by the separate stage task.

## Decisions

### 1. Package-local library and explicit unavailable result

Place the entry at `packages/runtime/src/hand-refiner.ts`, export it as `@app/runtime/hand-refiner` in the runtime package, and do not re-export it through the renderer-bearing main entry. This package already ships standalone `src` snapshots; a future plugin and the benchmark can import the same small module without importing rendering or host code. Math helpers, if needed, stay inside this package and use only TypeScript/JavaScript primitives. A new workspace package would complicate portable snapshots unnecessarily.

Proposed public surface:

- `refineHandStep(frame, previousState, options)` is pure; `previousState` is nullable and all arrays are treated as readonly.
- `frame` contains `joints` (21 xyz tuples, panel metres), `scores` (21 unchanged provider scores), `captureTimeMs` (mapped monotonic capture clock), `handId`, `handedness`, `sourceId`, `epoch` and `geometryRevision`.
- `options.graceMs` is required, finite and constrained to 0..400; callers must supply their existing effective grace (including stricter source-age bounds). There is no hidden extension of the caller's policy. `options.limits` defaults to true and can disable hard angle bounds for comparison; changing it resets the prior context. `options.shapeConsistency` and `options.temporalPrior` independently switch the aligned-previous-shape and motion-predicted-pose terms, both defaulting to true.
- An available result contains `joints[21]`, `provenance[21]`, `residualM[21]`, and new state. An unavailable result has an explicit reason, no pose and null state on expiry/reset failure. A stale capture returns no new pose and does not advance prior state. This discriminated result is necessary to avoid returning a plausible stale hand after grace expiry.
- Expose typed anatomy, bounded pose parameters, default anatomy, topology, joint limits and `forwardHandKinematics` for tests and independent harness adapters. State holds pose/velocity, anatomy/calibration status, bounded calibration samples, accepted raw history, per-joint support times and last usable-palm time; no ambient cache or clock.

Malformed array shapes, invalid scores/times/options fail explicitly without mutation. Nonfinite joint positions are treated as unsupported (even with positive score), never sent into matrix math. Unknown handedness or a cold degenerate/unsupported palm yields unavailability rather than invented chirality or origin. Duplicate/backwards times within one context do not refresh any history. Context changes are checked before time ordering, so a new epoch can legitimately restart its clock.

### 2. Twenty-six parameters and fixed-length forward kinematics

Use wrist translation (3), palm rotation (3, stored as a normalized quaternion with tangent-space updates), and four angles per finger (20). Non-thumb fingers use MCP spread/flexion, PIP flexion and DIP flexion. Thumb uses two CMC opposition/abduction angles followed by MCP and IP flexion, with thumb-specific axes and limits. Fixed wrist-to-base offsets define the five bases; three fixed segments extend each base to its tip. The conventional 21-joint tree therefore has exactly 20 fixed bone lengths. Left/right reflection is explicit, not a reused opposite-side prior.

All output is regenerated from FK after parameter projection; no independent xyz smoothing or bone rescaling follows the solve. Non-thumb wide hard feasibility envelope: MCP spread ±45 degrees, MCP flexion -35..120, PIP -15..150, DIP -25..120. Thumb CMC uses an oblique opposition frame with a -60..130-degree opposition sweep and -75..90-degree abduction, MCP -40..110 and IP -40..120. Bounds are switchable and exclude grossly impossible articulation only; they never add a typical-pose/mean-angle penalty. The limit table and axes are documented with explicit opposed-thumb fixtures, not copied generic swing caps. These are a compact operational model, not a clinical anatomy claim.

A free per-joint projection was rejected: it does not constrain articulation and can preserve implausible correlated motion. A full skinned statistical hand model would introduce unnecessary assets, licensing and dependency cost.

### 3. Short fully supported anatomy calibration

Cold-start defaults have authored neutral dimensions and a scale seeded once from robust current long palm-dimension and finger-chain ratios when enough reliable geometry exists; otherwise use unit scale. Scale shifts smaller than robust dimension disagreement retain unit defaults instead of freezing single-frame noise. Clamp seed scale to a broad finite envelope (0.25..2.5). Hold this seeded default anatomy, rather than chasing noisy dimensions each frame.

Maintain at most 32 fully supported candidate captures, subsampling candidate admission to span 500 ms even above 60 Hz. Accept personalization only with at least 12 captures spanning at least 500 ms, all 21 finite scores at least 0.5, plausible dimensions, no isolated-jump rejection and maximum relative median absolute dimension deviation no more than 1.5%. Measure the 15 finger segments plus five wrist/base distances; estimate palm-local base directions using rigid alignment and robust medians. Translation/rotation of the entire hand is allowed during calibration; dimension stability, not world-space stillness, is the criterion. Reject/reset the candidate window when support or consistency breaks. Accepted lengths and palm layout remain frozen until context/lifetime reset; there is no automatic later anatomy refit in this task. Personalized lengths are never updated from imputed output.

### 4. Trust, prediction and provenance are separate from scores

For each joint derive an internal weight from only:

1. Provider score, treated as an opaque reliability hint rather than a calibrated probability.
2. Relative adjacent measured bone-length discrepancy against active lengths (with a wider startup tolerance to avoid rejecting real anatomy before calibration).
3. Isolated displacement after compensating current coherent palm/neighbour motion.
4. Distance to the pose predicted from previous refined parameters.
5. Elapsed capture time since last accepted support.

Scores are read, never rewritten or returned as synthetic confidence. Zero-score/nonfinite coordinates have zero measurement influence, including calibration and jump history. Geometric outliers do not refresh accepted-support timestamps. Coherent fast palm motion is accounted for before jump tests, and predicted-distance penalties are soft so fresh coherent evidence can override an inaccurate predictor.

Estimate bounded translational/angular velocities only from accepted poses; predict at most 50 ms, with no future frames or buffer. Joint-specific temporal regularization decays toward zero as time since support increases. Unsupported fingers may remain in their prior local articulation within grace while following a currently supported palm; if the palm cannot be fit, hold the last whole pose only until its original support deadline. Reset old joint priors once their support expires, even when other fingers keep the hand alive. A hand with no usable palm cannot refresh hand lifetime through a single distal score.

`observed` means accepted current measurement whose fitted displacement is within a documented small tolerance (initially 2 mm); `corrected` means accepted current evidence moved beyond that tolerance; `held` means no accepted current evidence and placement derives from the model/prior, not a new observation. The labels describe correction provenance, not sensor ground truth. Residual is Euclidean distance to finite raw xyz (including finite rejected coordinates); nonfinite coordinates have null residual, never a fabricated zero. Support age is retained in state separately from residual and provenance.

### 5. Weighted robust palm registration and small finger solves

Fit wrist and MCP/CMC palm anchors by weighted closed-form rigid registration with a proper rotation (weighted centroids and covariance, a small dependency-free quaternion/eigen or 3x3 decomposition implementation). Use robust reweighting around an 8-mm Huber threshold and reject rank-deficient anchors; require a supported noncollinear palm before cold initialization. Warm palm fallback is lifetime-bounded, not silent anatomy relearning.

With palm fixed, solve each four-angle finger independently by damped least squares, warm-started from the predicted previous pose. Objective: sum of internal trust times Huber joint-distance loss plus joint-specific squared distance to the predicted FK pose, with its unsupported-age decay, plus a separately switchable aligned-shape consistency term. The shape term compares to the previous frame's refined joints after rigidly aligning its palm to the current palm; it penalizes articulation/shape changes, not whole-hand translation or rotation. It uses the previous anatomy, is omitted during anatomy calibration transitions, decays with unsupported age and is not a mean-pose penalty. Compute a small numerical Jacobian, solve the damped 4x4 normal equations and accept only finite cost-reducing bounded angle steps. Project candidate angles into the joint-specific limits. Cap work (initially 6 iterations per finger with bounded damping retries); use deterministic cold initialization from measured directions and a thumb-specific opposition seed. Keep the best finite candidate; failed numerical updates do not overwrite a valid prior or fabricate support. Robust loss, limits and temporal regularization serve distinct purposes; none is relabelled acquisition confidence.

### 6. Regression and CPU evidence independent of the parallel harness

Add `packages/runtime/test/hand-refiner.test.ts` and local fixture helpers using the public FK. Generate open, fist, thumb-index pinch, pointing, full opposition and fast rigid-turn/articulation trajectories for both sides at 30 and 60 Hz, including larger/wider personalized anatomy. Use deterministic seeded noise plus isolated fingertip teleport, dropped joint, arbitrary zero-score garbage and one-frame joint jump. Run and report the motion/fault regressions for all four combinations of hard limits and aligned-shape consistency enabled/disabled. Include a temporal-prior-off unit ablation to distinguish the shape term from the prediction term. Test each fault separately and in a combined sequence, not just a pooled average dominated by one huge teleport.

Assertions: each of 20 lengths within 1e-9 m of active anatomy; state/input deep-freeze safety and repeatability; held calibration under later noise/faults; corrupted-sequence RMS and fingertip truth error below raw error; all provenance cases and null residuals; coherent clean fast motion within 3-mm RMS after initialization and best-alignment lag below one capture interval; no held output after 0/250/400-ms grace; every identity/context reset; stale clocks; degenerate palm and cold unsupported input. Include clean exact-model recovery and bilateral opposition so projection cannot pass only because truth and limits share the same accidental clipping.

Add `packages/runtime/test/hand-refiner-bench.ts` as an explicit runner, excluded from timing-sensitive correctness assertions. Report cold/calibration/steady-state mean, P50/P95/P99 ms per hand per frame, sample count, runtime and CPU; pre-generate inputs and warm the JIT before steady-state timing. Target low-single-digit milliseconds, measuring rather than promising a portable hard deadline. Document commands and actual numbers during implementation. No full test suite, camera, app or mesh process is required.

## Risks / Trade-offs

- Compact palm/4-angle model cannot express palm cupping, tissue/contact or arbitrary axial twist → document expressivity limits and report residuals without inventing support.
- A stable but biased provider can calibrate biased lengths → bounded plausible anatomy, fully supported stable windows and synthetic tests; no claim of physical tracking accuracy.
- High provider scores may hide native prediction → provenance describes only evidence available at this API, not inaccessible camera truth.
- Priors/outlier gates can suppress true fast motion → palm-compensated jump logic, soft prediction penalties and clean fast-motion lag regressions.
- FK-generated truth favors this model → deterministic model tests establish solver properties only; independent tracking/benchmark validation remains separate.
- Calibration changes anatomy once → expose calibration status in state; no claim that the transition itself preserves old lengths or is visually imperceptible.
- Independent downstream filtering can break exact constraints → no live wiring or final-render exactness claim in this change.

## Migration Plan

Publish an importable opt-in library only. No data migration, settings change or default processing change. Rollback removes the unused export/module. The separate correction-stage change owns selection, lifecycle plumbing, effective grace, geometry-revision mapping, and any downstream filtering policy; the separate benchmark can adapt this pure API without waiting for that integration.
