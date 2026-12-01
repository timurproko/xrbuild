# Design

## Context

See `proposal.md` for motivation. `hand-bone-gating.ts` already implements raw-to-raw robust palm transport, neighbour isolation, translated-digit rejection, persistent-candidate release and per-joint holds. It does not import learned active lengths. `hand-bone-stabilizer.ts` adds length learning and outward reconstruction afterwards; those stages are deliberately absent here.

The shared gate currently also checks absolute root/edge ranges and builds direction dependencies for reconstruction. Those are not grounds to move an otherwise supported non-jumping joint in gate-only mode. The test-side `Variant` seam already composes a capture corrector before the unchanged SDK and runs identical schedules. Existing distance/pinch metrics score original eligible provider points independently of corrected support.

The ingress PR 98 is open at planning time. Its proposed `pre-filter` policy retains SDK filters/prediction and additionally restores accepted capture lengths at sampling. That is distinct from the current offline seam's plain SDK composition; neither path should be mislabeled as the other. The default-branch correction contract currently describes plugin-owned temporal processing only.

## Goals / Non-Goals

**Goals:** exact admitted coordinates; only observed/held kernel provenance; independently bounded historical support; local fault containment; transparent clean-motion false-gate evidence; materially cheaper processing than the length-replacing kernel.

**Non-Goals:** learned anatomy, length stabilization, joint limits, model fitting, smoothing, prediction, new provider ABI, private replay export, gesture-event accuracy claims, alternate ingress, new UI, automatic enablement or changing today's SDK defaults. Rigid palm registration for hold transport is not an articulated-hand model fit.

## Decisions

### 1. Reuse shared admission, not stabilized output

Add `packages/runtime/src/hand-joint-gate.ts` with explicit per-hand state and a pure step API following existing source/epoch/hand/side/generation/time fences. Reuse `admitGuides` for eligibility, raw palm transport, isolation, persistent recovery and bounded support history. Add a narrow gate-only policy to the shared implementation if necessary, leaving existing stabilizer defaults unchanged and covered by focused regressions.

In gate-only mode, standalone absolute anatomical range checks and reconstruction-direction completeness must not reject an otherwise supported finite non-outlier joint. Missing history for a required held point or missing/expired palm support still yields explicit unavailability. Unknown scores/support are not invented as positive evidence. An invalid current wrist cannot be replaced under the checked capture contract.

For an admitted joint copy its exact original scalar coordinates, with `Object.is` checks including signed zero; do not reconstruct it from its parent or pass it through a world/local round trip. For a rejected joint use only its own last admitted palm-local point transported through the supported palm. In particular a held PIP must not move an admitted DIP or tip. Preserve all scores, including historical positive scores outside the checked capture contract's domain, at the standalone/offline boundary without changing that contract.

Keep the existing 250-ms default grace, configurable up to the existing 400-ms ceiling, independent original support references, and persistent-candidate release after at least three consistent observations spanning 30 ms. No rejected sample refreshes support. Expiry releases reusable history through explicit unavailability, never raw-garbage fallback. An admissible healthy sample releases a hold immediately.

**Alternative rejected:** call the stabilizer and undo its length corrections. That retains unnecessary cost, displacement/dependency effects and learned state.

### 2. Detection uses raw geometry, not learned anatomy

The existing isolated-jump detector compares displacement from palm-transported prior raw observations with chain-neighbour motion, using `25 mm + 0.25 m/s * dt` as its current local threshold. Whole-digit checks compare current raw relative digit geometry with transported raw geometry while other palm anchors confirm stability. Persistent release compares candidates to each other. None of these requires learned segment lengths, so no additional running length reference is planned. Document these exact detection dependencies and thresholds in the results.

Do not add a per-bone learned reference merely to reproduce the stabilizer's output. Inspect clean gates, especially sequence 4802, before changing thresholds. Any necessary gate-only refinement stays in shared admission, is justified by raw neighbour/palm consistency and is regression-tested on genuine fast articulation and injected corruption; no sequence-specific exception or future-frame access is allowed. Existing stabilizer behavior must remain covered or any deliberately changed shared behavior be disclosed.

**Alternative rejected:** compare to fixed active anatomy or smooth raw coordinates to avoid false positives; both violate exact provider pass-through.

### 3. Additive benchmark and auditable clean events

Add `packages/sdk/test/hand-joint-gate-variants.ts` exporting gate-only and gate-only + SDK variants. Keep raw and SDK built-ins unchanged and run the existing stabilizer variants on the same revision/settings as a fault comparator. Reuse capture distance, still/display, matched-angle, pinch, fault recovery and cost runners; add generic gate evidence rather than pretending there are active lengths or calibration events.

Track each clean rejected joint-frame with recording frame index, original `HandsMessage.seq`, capture time, hand/side/joint, reason, held support sequence/time, age and displacement. Publish every rig event, alongside total eligible/rejected/available/unavailable counts and per-track coverage. Distinguish frame-local rejection from contiguous event summaries so no single rejection is lost. Inspect the source-sequence 4802 ring joints and neighbouring captures explicitly. If a sequence is absent or ambiguous, report that limitation rather than equating it to adapter invocation 4802; do not access or modify another repository to invent missing evidence.

Assert exactness for every admitted joint and unchanged scores across both recordings; verify the SDK composition independently. Fault streams retain all thirteen schedules per fixture and missing/censored outcomes. Coherent whole-hand injection is followed, not suppressed; a high error against the unshifted recording in that scenario is not a local-gating failure. Report that scenario separately with capture equivariance and unchanged SDK filtering response.

### 4. Predeclare acceptance; report failures without tuning the yardstick

These are experimental acceptance targets, not claims that results already pass:

| Target | Predeclared rule on each recording |
| --- | --- |
| Exact clean admission | Every admitted XYZ scalar is identical to provider input, with unchanged scores; no missing output hidden by support masks. |
| Small clean gate fraction | At most 0.1% of eligible provider joint-frames rejected; publish the numerator/denominator and every rig rejection, including sequence 4802 disposition. |
| SDK-composed capture/display distance | All/still and each capture joint group RMS no more than SDK +0.1 mm and P95 no more than SDK +0.25 mm; display RMS/P95 use the same margins. |
| SDK-composed still jitter | No more than SDK +0.01 mm. |
| SDK-composed angle jumps | Count and rate on matched eligible transitions no greater than SDK; retain original coverage, magnitude and excess diagnostics. |
| Pinch aperture | P95 absolute thumb-index aperture error no more than SDK +0.5 mm for both new columns; retain thumb/index/midpoint errors and coverage. |
| Isolated-tip and zero-score-garbage peaks | Each schedule better than SDK; each family's worst peak at least 50% lower than SDK and no more than same-run stabilizer +2 mm. |
| Recovery | Tip/garbage family maximum no more than 50 ms and half SDK maximum; each schedule no worse than SDK plus one capture interval and no more than stabilizer plus one interval; all eligible schedules recovered within 500 ms. |
| Clean-coordinate drop / whole-finger faults | Publish each peak/recovery against SDK and stabilizer; peaks no more than SDK +5 mm and stabilizer +2 mm, recovery follows the preceding per-schedule rule. |
| Coherent whole-hand motion | Standalone exact pass-through with no isolated rejection; composed response matches today's SDK for that same coherent input within numerical precision. |
| Cost | P95 below 0.1 ms per input hand/frame for each new column on every clean/injected stream, with warmed mean/P50/P95/P99, sample counts and environment. |

Use the existing seed 12345, 30-ms display lead and thirteen independent schedules unchanged. Measure timing separately from deterministic quality, including full callback, state/provenance/output assembly and optional SDK push/sample; document exclusions. Outputs and disposable evidence stay in the crew task folder. Publish concise owner-facing measured results, commands, fixture hashes and explicit pass/fail for all five requested target families. Never loosen a failed threshold or imply provider reference is physical truth.

### 5. Conditional shared-hook registration

Declare `pre-filter` intent in module/adapter metadata and documentation. At implementation time check whether PR 98's reviewed registration hook is actually on the default branch. If absent, keep the module benchmark-only, do not cherry-pick or recreate ingress machinery, and state exactly that shared-hook registration, hook-specific validation/reset mapping and live preset availability remain deferred. Corrector-owned `sample` smoothing/prediction is not supplied or required by this gate.

If the hook is already merged, use its existing module registration and unchanged provenance mapping (`observed` to `unchanged`, `held` with genuine references), reset and pre-filter scheduling contracts. Do not invent another selection/delivery path. Distinguish the hook's final capture-length restoration from the benchmark's plain SDK-composed column; disclose any effect on the SDK-relative target rather than silently treating that operation as gate behavior. Do not register against an unmerged API or claim measured offline results prove live quality.

## Risks / Trade-offs

- [Real articulation can resemble an isolated jump] → Audit every clean rig event and sequence 4802, retain persistence recovery and causal bilateral fast-articulation tests; publish false gates and failed targets.
- [A plausible three-frame fault can satisfy persistent recovery] → Keep the bounded existing release policy visible and score every 1/2/3-frame schedule rather than claiming universal containment.
- [Rigid registration, allocation and evidence assembly may exceed 0.1 ms] → Remove learning/reconstruction work first, profile only if necessary, preserve gate semantics in any shared optimization and publish actual P95 failures.
- [A held joint can distort a chain without moving its healthy descendants] → Preserve exact supported joints as requested, exposing held provenance rather than reconstructing neighbours to hide the distortion.
- [Partial cold input or expiry has no defensible held coordinate] → Explicit unavailable coverage; no synthetic observation, indefinite hold or raw-garbage substitution.
- [Hook not merged or its pre-filter postprocessing changes final SDK geometry] → Keep offline experiment self-contained; document pending registration and distinguish hook-specific behavior and measurements.

## Migration Plan

Deliver additively after plan approval; existing apps and SDK defaults remain unchanged. No saved data migration is needed. Opt-in offline use is removed by omitting the new variants; any later registered module remains Off by default and uses the shared hook's existing failure/reset policy. This plan does not authorize implementation until approval.
