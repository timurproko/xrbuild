# Design

## Context

See proposal.md for motivation. Main currently has the immutable capture contract, the standalone constrained refiner and the explicit benchmark-variant seam. The refiner's current main calibration freezes after one full-hand window; PR 96 replaces that with partial per-dimension calibration and persistent guarded re-estimation. Inspected PR 96 head: `2f45f3f57d2c542c5de0b5ca368172d68afc38c7` (open, not merged when planned). Its matched capture-distance results are rig SDK 2.242 mm RMS versus refiner 9.370 mm; touch 1.683 versus 5.549 mm. The older main results document uses a different, display-reference metric and must not be used as if it were capture RMS.

The new module is capture mathematics, not an installed correction plugin. The plugin contract preserves the raw capture wrist and requires a separate temporal owner; a capture-only kernel cannot supply that owner by renaming its output.

## Goals / Non-Goals

**Goals:** correct variable finger segment lengths and reject local corrupt observations with bounded causal per-hand state, preserving provider geometry wherever these two corrections do not require a change. Make every accepted length change, held joint, omitted sample and quality failure inspectable.

**Non-Goals:** no joint limits, compact hand/palm model fit, pose optimization, typical-pose penalty, cross-finger coupling, display-time prediction, general coordinate smoothing, future-frame buffer, gesture-event redesign, native-field rewriting, mesh fitting, live ingress, settings UI, plugin loading or activation. The SDK composition below is an offline comparison only, not the approved eventual plugin stage order.

## Decisions

### 1. Pure explicit-state API and reset boundaries

Add `stabilizeHandStep(raw, previous, options)` with an explicit package subpath. Input has 21 panel-metre positions, unchanged provider scores and optional acquisition evidence, mapped capture time/sequence, hand ID/side, source identity, epoch and geometry revision. No state lives in module globals. Output is available finite joints, per-joint `observed | corrected | held`, residuals, accepted-evidence/dependency masks, last accepted supporting capture references, per-bone lengths/revisions/update events and next immutable state; or explicit unavailability with reason and safe next state.

A context change (source, numeric hand ID, side, epoch, geometry) discards all pose, evidence and calibration history. Configuration/ingress/clock generation changes in a future capture adapter also reset; tests exercise those mappings now. Hand disappearance retires its adapter state. Stop/dispose means discarding state. A duplicate/backward capture returns stale/unavailable without changing state, learning or deadlines. Forward gaps of more than caller grace reset before processing; offline adapters retain the existing benchmark's stricter 50-ms track/roster discontinuity resets. Grace defaults to 250 ms and cannot exceed 400 ms. Identity histories are independent; one hand's loss cannot change another's calibration.

Nonfinite coordinates and zero-score/explicitly unsupported joints are never measurements or learning evidence. Positive finite historical scores above 1 are preserved, not clamped or rejected merely for exceeding 1; this kernel does not require the refiner's probability-domain convention. Unknown score/support is not fabricated as positive evidence. A contradictory explicit support flag cannot override score zero. Invalid scores yield diagnosed unavailable evidence, never normalized confidence.

### 2. Keep the palm and chain roots provider-based

Canonical roots are 1, 5, 9, 13, 17, with three outward edges each. Joint 0 is the wrist. For a supported healthy root, copy its exact provider XYZ, not a reconstruction from an individually normalized wrist spoke. Copy the wrist exactly in every available result. This leaves the provider's palm width, skew and thumb-root articulation intact instead of distorting them through five independent spoke corrections or importing a rigid palm template.

Only the fifteen finger segments are stabilized. The five wrist-to-root lengths may be monitored but are deliberately **not fixed**; the thumb root in particular is not a rigid palm anchor. Publish the original twenty-edge CV and separate fifteen-segment/five-spoke summaries. Near-zero segment CV is not near-zero whole-hand CV. A rigid learned palm template was rejected because it reintroduces root bias/model mismatch and moves all fingertips; radial wrist-spoke normalization was rejected because it does not preserve palm shape. A missing/rejected root is held palm-locally as below, marked held, never treated as a fresh palm measurement.

### 3. Palm motion is a robust transport frame, not a hand fit

Use wrist and non-thumb roots `{0,5,9,13,17}` to estimate a proper scale-fixed raw-to-raw rigid transform between current and last accepted supported anchor snapshots. Reuse rank-two-conditioned `rigidFit` and quaternion primitives from `hand-refiner-math.ts`; normal planar anchors are valid, near-collinear ones are not. Use unit weights for eligible anchors so provider score scales cannot dominate the transport fit. Enumerate at most the full set and five leave-one-out subsets, score each on all eligible anchors using median residual, and retain the largest inlier set with residual <=8 mm (tie: lower median residual, then deterministic subset order). Require at least three noncollinear inliers. Refit once on those inliers. This fixed small workload avoids a nonlinear articulated solve and excludes an isolated corrupt root from its own motion reference.

Compose accepted relative rotations into a per-hand palm frame with origin at the current accepted raw wrist. Cold initialization uses a deterministic orthonormal frame from supported noncollinear roots: choose the largest-area eligible wrist/root/root triangle, ordered by joint index to fix basis signs; normalize its first edge, triangle normal and their cross product. Local positions and directions refer to this frame. Retain each anchor's last accepted raw palm-local snapshot/time, not last output-as-observation. Re-express those snapshots through the previous capture's palm frame before registration so anchors last observed at different times are not mixed as if they shared a world-space capture. Historical anchors older than their original grace cannot support orientation. If orientation support disappears, retain the previous orientation with current supported wrist translation only until the original palm-support grace expires; diagnose orientation-held and prohibit calibration. Cold insufficient palm support or expiry returns unavailable. No transform predicts beyond capture time.

A nonfinite, zero-score or rejected wrist makes the hand unavailable: the capture contract forbids replacing the wrist, and returning a held wrist would violate it. For an isolated wrist jump, fit the four other roots to diagnose it; do not make a shifted entire hand to hide the failure. Whole-hand rigid translation/rotation, however large, is not rejected by absolute velocity: raw-to-raw residuals remain small and current wrist/roots pass through unchanged.

### 4. Gate before learning or computing corrected directions

All admission decisions use raw observations and accepted raw history, never residuals against corrected lengths or fitted output. Apply gates simultaneously so one corrupt joint does not taint its neighbours' histories.

For each currently eligible joint, re-express its accepted raw local snapshot in the previous capture frame, apply the robust fitted raw-to-raw transform, and compute innovation `r[j]` against that transported position. Crucially, compute these innovations with the fit's translation, not by first forcing its origin to the current wrist: otherwise a corrupt wrist could make all good roots appear to jump. Only after admission succeeds is the output/holding frame rooted at the exact current wrist. At elapsed `dt` seconds since the previous processed capture, the isolated-jump threshold is `T = 0.025 + 0.25*dt` metres. Reject a joint if `r[j] > T`, at least one eligible parent/child has innovation below `T/2`, and the median eligible parent/child innovation is below `r[j]/2`. A tip uses its sole parent. For a coherently displaced whole digit, reject that digit if its root innovation exceeds T, at least three other palm anchors remain inliers and its internal relative geometry is unchanged within 8 mm. This covers the existing translated-finger injections without assuming every fast finger articulation is a fault.

After temporal isolation, use operational finite-geometry guards: roots within 180 mm of wrist, finger edges 3..120 mm. Resolve a surviving invalid edge by holding its distal endpoint; never use the bad edge as evidence against an otherwise coherent proximal endpoint. Degenerate directions are unsupported. These are garbage bounds, not joint limits or anatomy proportions. Thresholds, bounds and ambiguous/no-neighbour cases are diagnosed. Cold eligible finite geometry is accepted subject to these bounds because no causal algorithm can identify every first-frame plausible corruption.

For a rejected/missing joint with accepted history, set guide position `g[j] = wristNow + Rnow * lastAcceptedPalmLocal[j]`. Hold for at most `min(callerGrace,400 ms)` since that joint's own last accepted observation. Do not extrapolate its velocity; do not refresh its score, acquisition age or reference sequence. Good evidence returns immediately, without a release ramp: persistent *consistent* articulation must not be locked out by disagreement with the held pose. Specifically, a rejected positive-score candidate with valid incident lengths in >=3 consecutive observations spanning >=30 ms becomes eligible when successive palm-local incident directions differ by <=20 degrees and incident lengths change by <=max(3 mm,10% of the preceding candidate length). Compare candidates to candidates, not to the held pose; a zero-score/nonfinite candidate never becomes eligible through persistence. Pending candidates expire/reset when inconsistent or context changes and cannot seed calibration until admitted. Long rejection beyond grace is unavailable, not an immortal held point. Cold missing history or any expired joint prevents a complete 21-joint available result; missing coverage stays visible.

For an accepted joint, `g[j]` is its exact current raw position. Derive measured directions from these guides only after gating; a rejected garbage coordinate has zero geometric influence. Track whether each direction depends on held evidence. A supported child displaced because an ancestor/edge was held is corrected with `held-dependency` reason, not falsely observed. Its raw acquisition history and output dependency support are separate facts.

### 5. Persistent scalar length learning, without copying the refiner

Extract the scalar evidence-window/robust-inlier/bounded-update machinery from PR 96 into a dependency-free shared helper when that work has landed or been explicitly reconciled. Keep refiner-specific base-vector learning, kinematics and its policy settings in the refiner. Refiner defaults and numerical regressions must remain unchanged after extraction. Share canonical topology and existing geometry directly; do not maintain a second hard-coded parent table or a fork of the calibration function.

The stabilizer supplies fifteen independent raw lengths only when both endpoints and their guide dependencies are currently admitted, endpoint scores >=0.35, palm orientation currently supported and the edge lies in the operational bounds. The known provider-score threshold is a learning heuristic, not confidence normalization; unknown evidence cannot meet it. Provider declarations with different score semantics will need an explicit threshold policy before any later integration. No corrected length, held coordinate, future frame or prediction discrepancy enters the evidence window. Buffers: <=64 samples per bone, <=600 ms, one sample per >=8 ms. Partial fingers can learn without requiring a fully supported hand.

- First admitted pair supplies a provisional fixed length; label it provisional, not calibrated. Until a pair has ever been admitted it has no template default; unavailable missing pairs cannot borrow another hand's lengths.
- Robust seed: >=4 samples spanning >=50 ms; mature acceptance: >=8 spanning >=150 ms. Use median length, MAD <=max(1 mm,3% of median) for mature acceptance, <=max(2 mm,8%) for seed; >=75% inliers within three such tolerances and current observation must also be an inlier.
- Provisional-to-mature changes are bounded to `min(2 mm,10% of active length)` per accepted update, with >=100-ms cooldown and fresh supporting samples after the prior update. Retain the accepted target until reached with fresh evidence; a stage label never implies that a bounded step reached its target.
- After maturity, a persistent median discrepancy >=max(2 mm,8% of active length), >=8 inliers over >=250 ms, gaps <=150 ms, last inlier <=75 ms old and >=1000-ms per-bone cooldown can authorize re-estimation. Select the best endpoint-support band (quality >=max(0.35,upper-quality-quartile minus 0.1)), then use its robust **median**, not upper length quartile, as target to avoid a standing positive fingertip bias.
- Bound each mature change to `min(1 mm,5% of active length)`. Keep an authorized target across fresh, consistent, comparable-quality updates so the trigger deadband does not lock up the last step. Re-estimation never uses a single maximum or the upper tail alone.
- Protect against foreshortening: initial mature shrink additionally needs >=12 inliers over >=500 ms, median endpoint quality >=0.65 and >=0.1 improvement over the stored authorization baseline, and must not cross a protected longer robust good-support mature window. Continuations retain that original baseline/target, require quality within 0.05 of authorization, fresh persistence and cooldown, not another 0.1 gain on every step. This intentionally conservative proxy can refuse a legitimate shrink; diagnose the refusal, never silently ratchet lengths down.

Every event reports bone, provisional/seed/mature/reestimate kind, revision, capture time, old/target/new length, inlier count/span/MAD/quality, cooldown and shrink authorization. Report why a candidate update was refused. Active lengths are bit-stable between events. Default option constants and all quality thresholds appear in variant metadata. There is no per-frame proportional length adaptation masquerading as fixed anatomy.

### 6. Outward reconstruction and exact positional bounds

For each finger with root b, set `y[b]=g[b]`. For the three children j, compute `d[j]=(g[j]-g[parent(j)])/ell[j]`, using gated guides at both ends, then `y[j]=y[parent(j)]+L[j]*d[j]`. Use measured direction, not direction from an already moved parent toward an unmoved child. This makes every stabilized segment exactly L, and preserves every available guide direction, without an iterative solver. A degenerate guide edge uses the last supported palm-local direction within its original deadline, marked held-dependent; otherwise the hand is unavailable. Direction-dependency support includes every guide/direction used from the root to that child, not only its final incident edge.

For an entirely observed chain, the displacement of its k-th child is exactly the vector sum of `(L[i]-ell[i])*d[i]`, and is bounded by the sum of absolute length differences. Root displacement is zero. At a length-update event, additional tip displacement is bounded by the sum of the three changed lengths: <=6 mm during provisional refinement, <=3 mm during mature re-estimation. Those are event bounds, not a universal bound on total raw-to-tip correction.

With all guide and active segment lengths in 3..120 mm, the conservative worst supported-chain raw-to-tip displacement is <=351 mm (three times 117 mm). Practical measured displacement should be far smaller, but the algorithm does **not** promise a 2-mm hard cap. Every output lies within 540 mm of its accepted wrist (180-mm root radius + three 120-mm segments). For an unsupported arbitrary raw point there is **no finite raw-to-output displacement bound**; a 2-m garbage value must be replaced, not obey a small-displacement budget. Nonfinite raw residual is null. Explicitly test these bounds and compute per-frame tighter sums, actual maxima and offending joint IDs.

### 7. Pinch protection means measuring the unavoidable trade-off

A fixed root, unchanged measured directions, exact new lengths and an unchanged tip cannot all be required simultaneously: the forward-chain displacement identity above is a direct counterexample. Do not disguise this with endpoint pinning, translating the root, inverse kinematics or per-joint clipping; each would violate a chosen invariant or distort the palm. Prefer robust central length estimates and small mature updates over the refiner's model defaults/upper-quartile target. Preserve independent finger roots and never couple thumb and index to force contact.

Add explicit thumb/index tip, midpoint and aperture error metrics over every original-supported finite thumb/index pair at matched capture times, without selecting poses by output error or a corrected gesture flag, plus pinch-like approach/reversal/stop synthetic tests with predefined event windows. The displacement bound for midpoint is `(Dthumb+Dindex)/2`; aperture change is <=`Dthumb+Dindex`. Target clean pinch aperture P95 <=2 mm and max <=5 mm relative to provider, and thumb/index capture-reference RMS/P95 within the same SDK margins as other groups below. If length stabilization exceeds those limits, that is a failed experiment requiring a reviewed design decision, not permission to hide tip errors, disable offending frames or relax fixed-length assertions. No gesture false-positive claim follows from geometry metrics alone.

### 8. Provenance matches the existing capture contract without activating it

Kernel observed means bit-identical accepted current coordinates; any supported moved coordinate is corrected (no 2-mm threshold for calling it observed); held means its position/direction comes from earlier accepted evidence, retaining its original source sequence/time. Residual is Euclidean distance to finite raw input, otherwise null. Scores and original acquisition evidence are immutable even if a positive-score outlier is rejected by the corrector.

Provide a capture-result conversion helper exercised with `correctionCaptureOutput`: observed -> `unchanged`; corrected using current supported guides -> `constrained`; corrected using held dependencies -> `inferred`; held -> `held` with genuine historical reference. Reasons are bounded contract-compatible codes. The helper requires a fully finite admitted capture and unchanged wrist; malformed/nonfinite provider input is exercised at the standalone kernel boundary because `correctionCaptureInput` already rejects nonfinite joints. Do not weaken that validator to make a fault test pass. There is no full `HandCorrectionModule.create/process/sample` implementation and no live registration.

### 9. Benchmark columns, metrics and acceptance gates

Use the existing `Variant`/`replayVariant`/`benchmarkFiles` seam and `hand-refiner-cost.ts --variants ...`; create `hand-bone-stabilizer-variants.ts` with exactly two new primary columns:

1. `bone stabilizer` (capture-only, no SDK temporal processing).
2. `bone stabilizer + SDK` (same capture kernel, then untouched current SDK defaults).

Always retain `provider raw` and `SDK defaults`. An optional explicitly imported refiner column may provide context; do not vend a historical fork. Every configuration/scenario gets fresh state and identical original frames and injected schedules. Extend the test-side report only as needed for provenance/calibration/dependency counts and fifteen-segment revision grouping; existing metrics/columns retain their definitions.

Reuse PR 96's matched capture-time distance metrics when available; otherwise port that narrowly scoped metric change through an explicit reconciliation, not change existing benchmark reference definitions. Sample all variants at capture time with zero lead for capture distances; display-reference error remains a separate 30-ms-lead distance. Score original supported finite raw joints independently of corrected support so holding or rejecting cannot hide displacement. Report missing/eligible counts against the full raw denominator, plus matched-intersection diagnostics, startup/provisional/mature phases and support/dependency counts. Every omitted hand and reason remains visible. Report wrist, non-thumb roots, thumb, PIP, DIP and tips, plus thumb/index pinch measures.

Use both existing rig/touch files, exact fixture hashes, seed 12345, lead 30 ms, drops 1/3/10, all thirteen existing independent fault schedules. No fixture editing, hand-picked still windows, error-selected masks or changed SDK options. Keep deterministic quality JSON separate from nondeterministic warmed timing. Output goes outside the checkout.

The following are **predeclared experiment pass targets, not promised measured results**. Apply separately on rig and touch, not an average across recordings. Publish every cell for both new columns:

| Measure | Target against same-run SDK defaults |
| --- | --- |
| All/still capture provider distance | RMS <=SDK+0.5 mm; P95 <=SDK+1.0 mm, overall and each joint group, both new columns |
| Clean still jitter | <=SDK RMS +0.01 mm numerical tolerance, both new columns; historical SDK rig/touch 0.291/0.561 mm |
| Display-reference RMS/P95 | Composed <=SDK+0.5/+1.0 mm; standalone reported separately as zero-prediction capture hold, not a latency-equivalent competitor |
| Learned fifteen-segment CV | Standalone median and worst <=0.01% within each unchanged per-bone revision, with max length residual <=1e-9 m; startup/provisional/update-spanning tracks separately visible |
| Twenty-edge and five-spoke CV | All original values reported; no near-zero claim for intentionally uncorrected roots |
| SDK-composed segment CV | <=SDK per-bone CV; exact lengths are measured before SDK only, never claimed after independent XYZ filtering/prediction |
| Angle jumps | Count and rate <=SDK on matched eligible transitions; raw-denominator/missing counts shown; touch remains zero; jump max/excess also reported |
| Isolated tip and zero-score-garbage faults | Each new column's peak affected-joint clean-reference error <=SDK's for every eligible schedule, >=50% reduction in maximum across those schedules per recording, and zero-score-garbage peak <100 mm |
| Fault recovery | Every eligible existing schedule recovers within 500 ms; isolated-tip/garbage maximum recovery <=50 ms and <=half SDK's maximum for that family; no individual recovery >SDK+one capture interval |
| Clean-coordinate score drops | No garbage dependence, no expiry extension, explicit held provenance; coordinate peak <=SDK+5 mm and recovery <=SDK+one capture interval |
| Whole-finger faults | Recovery <=SDK+one capture interval; peak affected-joint clean-reference error <=SDK+5 mm; all schedules still reported even if not individually improved |
| Coherent whole-hand injection | Intentionally follows motion: capture-only <=1e-9 m deviation from rigidly transforming its own clean output, no false isolated rejection; 80-mm motion is not called successful rejection |
| Clean geometry coverage | Same finite admissible input hand-frame count as raw/SDK; omissions cannot earn a pass; held/accepted-evidence ratios and common-time denominators reported |
| Pinch geometry | Aperture P95 <=2 mm/max <=5 mm; thumb/index/midpoint provider-reference distance within SDK margins; no more than one capture interval additional approach/reversal/stop lag |
| Cost | Standalone mean <=0.03 ms/P95 <0.1 ms per input hand/frame; composed mean <=SDK+0.03 ms/P95 <=SDK+0.1 ms; report P50/P95/P99, CPU, environment and cold/provisional/mature phases |

Capture-only preserves measured direction noise and no general smoother exists in this design: it may fail the SDK still-jitter target. Likewise composed XYZ filtering may reintroduce segment variation. These are explicit risks and failed cells, not reasons to silently add smoothing or claim plugin readiness. If any target fails, publish exact failures and retain this as a non-accepted offline experiment pending a new decision. No automatic live promotion follows even if every target passes.

### 10. Focused implementation checks

Runtime tests cover deep-frozen inputs/prior state, deterministic repeats, all reset boundaries, bilateral poses without a flexion convention, exact lengths/directions/root preservation, algebraic displacement bounds, persistent partial calibration, bounded multi-step recovery, shrink baseline/deadband continuation, upper-tail-noise rejection, isolated versus rigid motion, rotated moving-palm holds, staggered expiry, nonfinite/zero-score garbage independence, wrist failure, support references and contract conversion. Use independent provider-like synthetic poses as well as both recordings, not only refiner-generated truth. Add 30/60-Hz and irregular-cadence clean articulation/pinch cases.

After approval run only the new runtime tests, new variant tests, affected shared-calibration/refiner tests and existing stability/provider-distance regressions. Offline quality/cost runners are targeted evidence, not the full project suite. No device, app or server is needed.

## Risks / Trade-offs

- [Palm lengths remain variable] -> Deliberate root-preservation choice; split all-twenty and fifteen-segment evidence prominently. A requirement for exact palm spokes would be a different design, not an undocumented extension.
- [Exact directions transfer length corrections to tips] -> Central targets, bounded updates, explicit sum bounds and pinch gates; do not claim a small universal positional bound or fix it with hidden model fitting.
- [Direction noise defeats standalone jitter target] -> Publish that failure; composed SDK column tests the practical temporal alternative without expanding this kernel.
- [Support score is not a view-angle sensor] -> Persistent quality-band/shrink guards and diagnosed rejected updates reduce, but cannot eliminate, confidently foreshortened or biased calibration. High-water protection can preserve an incorrectly long bone; no claim of anatomical truth.
- [Fast isolated articulation resembles a glitch] -> Palm-local neighbour evidence and bounded persistent-candidate release; test fast bends, reversals and rigid motion. Plausible first-frame faults remain ambiguous.
- [Partial support contaminates descendants] -> Separate acquisition and direction-dependency masks, historical references and raw-denominator distances; unsupported coordinate error remains scored.
- [Robust palm estimation dominates cost] -> Fixed candidate count and small buffers; time the complete immutable output/state assembly, not just chain arithmetic. Report a missed cost gate rather than weakening checks.
- [Small touch fixture and only right-labelled recordings] -> Publish counts, synthetic bilateral coverage and no left-device/physical-accuracy claim.
- [PR 96 may change or remain unmerged] -> Re-read its actual accepted head before extraction; do not cherry-pick its implementation into this planning PR. If its scalar helper cannot be shared without changing its behavior, obtain a scope decision rather than duplicate it.

## Migration Plan

Planning-only delivery now. After approval, reconcile the calibration/metric dependency, deliver the pure shared helpers and kernel, then evidence adapters and reports in the task order. Export a new opt-in package subpath only; existing imports and default SDK traces are unchanged. Rollback is removal of this opt-in module/adapter: there is no user state migration or runtime switch to unwind. Live correction, temporal ownership and gesture acceptance remain separate work.
