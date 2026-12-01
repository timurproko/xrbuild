# Design

## Context

See proposal.md for the two defects. The current checkout contains the original refiner, while PR #95 adds recovery, support retention, bounded solver work, noise evidence and the offline variant/cost adapters. Planning inspected both versions read-only. Implementation starts only after that PR is merged into the default branch and the plan is approved; no dependency code will be duplicated or cherry-picked.

The existing tests predominantly call the refiner's own forward kinematics to construct observations. Existing calibration admits only a completely supported hand for 12 samples spanning 500 ms with 1.5% relative MAD, then freezes all dimensions at once. The existing scale seed cannot correct individual palm/finger proportions. Initial implementation showed that freezing an early stable but foreshortened dimension can reject later valid joints; the maintainer explicitly approved sustained bounded re-estimation and shrink protection.

## Goals / Non-Goals

**Goals:** Fix capture-time geometry without relaxing angle limits; obtain robust early personal anatomy despite partial support; preserve recovery, evidence immutability, bounded state and exact active bones; make all anatomy transitions observable; measure quality honestly against unchanged SDK behavior.

**Non-Goals:** Display smoothing/prediction, production ingress/correction-plugin wiring, gestures, provider label/coordinate changes, native synthetic-provider feature additions, new model assets or dependencies. The separately queued budget-status, noise-scaled recovery-threshold and re-anchor-weight reviews are left to their owners, not bundled here.

## Decisions

### 1. Correct the flexion convention, retain the X mirror and labels

Observed source evidence:

- `native/plugin-sdk/include/xrb_plugin.h` defines panel metres as +X right, +Y up, +Z toward the viewer, and handedness 0 left / 1 right. `packages/runtime/src/protocol.ts` agrees.
- `embedded/plugins/input-hands/src/synthetic.cpp` authors the hand with thumb/index at positive X, middle along +Y. It labels that untranslated pose left (0), then mirrors **X only** and labels the mirror right (1). Both retain identical Y/Z; the right hand's thumb is at negative X, matching the refiner's canonical right anatomy. Its native tests also assert bilateral X mirroring.
- `packages/runtime/src/webxr.ts` preserves the input source's left/right label in `wireHand`. `VirtualPanel` uses a quaternion, translation and unit scale, not a reflection, to convert joints into panel coordinates. `packages/runtime/src/hands.ts` maps numeric handedness back to the same sides.
- The refiner's local-X reflection already matches these contracts. In the right-hand canonical frame (thumb -X, fingers +Y), +Z is dorsal; palmward curl is -Z. Reflecting X for a left hand preserves this palmward Z direction. A label swap or a Z reflection would contradict the provider contract rather than fix flexion.

Therefore change the flexion Z sign and the inverse measured-elevation seed together, including thumb elevation where the same convention applies. Keep hard angle ranges unchanged. Document positive palmward flexion and update any old test expectation that explicitly encoded dorsal curl.

The provider's authored synthetic poses are planar (including its pinch motion); they are evidence for labels/mirroring, **not an existing curled-hand measurement**. Tests will reproduce its points/translation/mirror with source provenance and separately author a curl toward -Z using independent segment geometry, not imports of refiner FK. Apply proper rigid rotations to ensure the test is not only a world-Z assertion. Assert both positive fitted MCP/PIP/DIP angles inside limits and palmward output on both sides. Retain the original provider-open poses as independent bilateral shape regressions.

Alternative rejected: negate only right-hand flexion or swap provider labels to fit the two right-only recordings. Neither would establish bilateral correctness.

### 2. Robust early seeding followed by per-dimension calibration

Replace the all-or-nothing calibration buffer with bounded per-dimension evidence. A bone needs finite supported endpoints, plausible absolute length and local consistency; unrelated missing fingers do not invalidate it. Palm bases additionally need a reliable, non-collinear wrist/base frame. Derive that frame from supported raw palm geometry and canonical chirality, avoiding a small-template mismatch becoming a permanent rejection of correct larger hands. Candidate evidence must not use held joints, zero-score garbage or prediction as observations.

Use two explicit stages:

1. An early robust seed for each observed dimension after repeated consistent samples (initial design: at least four samples spanning 50 ms). Seed measured palm-base offsets and individual segment lengths, not merely a uniform template scale. Unobserved dimensions retain a bounded scaled fallback. The seed remains provisional, not permanently calibrated by one frame.
2. A stronger multi-frame acceptance per dimension (initial design: at least eight samples spanning 150 ms), using median and an absolute-plus-relative MAD gate (initial design: 1 mm or 3% of length, whichever is larger), robust discontinuity rejection and plausible anatomy bounds. Accepted dimensions remain fixed between explicit updates; other dimensions continue accumulating independently. Early provisional dimensions may be replaced by this stronger accepted update, not drift continuously. The approved follow-up replaces freeze-until-reset with persistent dimension recovery, described below.

These are conservative starting gates to check on the supplied clean/noisy traces, not measured success claims. Final constants and rationale will be documented. Changing the approach or weakening agreed quality bounds needs plan revision, not silent tuning. A one-frame outlier must neither freeze the wrong dimension nor destroy other dimensions' progress. Supported moderate-confidence bones can contribute without requiring all 21 scores >=0.5; initially use endpoint score >=0.35 plus consistency screening. Keep storage/time windows bounded; sparse observations expire rather than accumulating across unrelated distant samples.

Expose calibration diagnostics separately from the solver's joint evidence: active revision, accepted update kind (early seed, calibration or re-estimation), capture time, changed dimension indices, old/new length and base vector where applicable, evidence count/span/quality, per-dimension provisional/accepted state and support/sample counts. Keep legacy `calibrated` meaningful as completion of full anatomy rather than pretending partial calibration is complete. Any active base/length change increments the revision and appears in that frame's diagnostics. Refit palm/articulation using the accepted anatomy; skip old-anatomy continuity for changed fingers, as the current implementation already does for its single calibration transition. Do not refresh observation support because anatomy changed.

Between accepted seed/calibration/re-estimation events anatomy values remain identical and every FK bone matches active lengths within 1e-9 m. Context resets retire buffers/revisions with the hand. Brief injected faults cannot trigger relearning.

Approved revision: persistent dimension recovery uses a starting 8% or 2-mm discrepancy threshold, at least eight independent admitted captures spanning 250 ms, a per-dimension 1-s cooldown after final acceptance/re-estimation, and at most a 25% length/vector step per event. Provisional seed-to-final refinement has a separate 100-ms cooldown and a bounded 50% initial step. Recovery inliers may have gaps of at most 150 ms, must include a fresh admitted point within 75 ms, and their actual inlier span/count (not rejected samples) must satisfy the window. The discrepancy trigger uses the median, so noise's upper tail alone cannot cause growth. Final constants are documented alongside measurements; the shorter-than-2-s cooldown permits bounded multi-step correction of startup mis-sizing on short tracks without accepting brief 1–3-frame faults.

Calibration admission must reject missing/nonfinite, isolated-jump and displaced-whole-finger observations using current raw geometry and raw-to-raw rigid palm motion, independent of the model's possibly wrong length. A model-length rejection alone cannot permanently prevent relearning; calibration admission diagnostics remain distinct from fitted support. No rejected calibration observation enters its window.

Prefer the best-supported observations within each sustained window, and a robust upper length quartile of its consistent inliers rather than a single longest sample. This is a conservative proxy for least foreshortening; panel joints contain no optical-view/occlusion truth. Keep a per-dimension high-water length from robust good-support windows. Shrink requires at least twelve admitted captures spanning 500 ms, endpoint quality at least 0.65 and at least 0.1 better than the prior accepted quality; it cannot cross a longer good-support high-water length. Thus a prolonged foreshortened view cannot erase an established longer dimension. Neither template proportions nor anthropometric ratios select a preferred hand. Broad absolute finite-length safety bounds exclude garbage without learning a template prior.

Alternatives rejected: enlarge the global template, increase only a uniform scale, learn every frame, or lower one whole-hand confidence threshold. None simultaneously addresses proportions, partial support and fixed-bone robustness.

### 3. Independent regression and metric coverage

Add a focused runtime provider-convention test file and helpers with no dependency on refiner FK for input construction. Read the actual `packages/sdk/test/data/rig-2026-10-08.hands` and `touch-2026-10-09.hands` fixtures through the existing recording parser; retain identities, clocks, original scores and file hashes. Replay causally with production defaults and no offline anatomy fitted using future frames. Select clean still frames by raw support/finite checks and the existing index-tip speed threshold (<0.03 m/s), not by the refiner's output error. Identify startup, seed and calibrated samples explicitly; never skip outputs merely because error is high.

Initial acceptance bounds after an eligible early seed, RMS distance per supported joint group on clean still samples:

| Group | Bound (mm) |
| --- | ---: |
| wrist (0) | 10 |
| MCP bases (5,9,13,17) | 8 |
| thumb (1..4) | 12 |
| PIP (6,10,14,18) | 12 |
| DIP (7,11,15,19) | 12 |
| tips (8,12,16,20) | 15 |

Both recordings must have nonempty eligible samples in each group and meaningful seeding coverage, with counts asserted/reported. Provider-open and independently curled synthetic hands target <=3 mm group RMS after eligible seeding. These are regression targets informed by the diagnosis, not claims of achieved or physical accuracy; failures are reported, not concealed by raising bounds or cherry-picking frames. Add explicit early-window size/proportion checks, partial-hand calibration with no all-joint-supported frame, zero-score-garbage invariance, single outlier, unstable windows, sparse/alternating support, exact bones between updates and context reset tests. Preserve relevant existing recovery and clean-motion assertions.

Extend the existing offline metrics only as necessary to add same-capture-time provider-reference all-joint RMS/P95, still RMS/P95 and the six group distances. SDK and each refiner variant are sampled at the same requested capture time for these metrics, distinct from the existing 30-ms-lead display-reference metric. Eligibility comes from untouched provider evidence; fitted support masks do not hide displaced joints. Record absent outputs, denominators, startup/calibration coverage and an all-frames summary as well as still subsets. Unit tests cover metric arithmetic and unavailable-output handling. Do not change the existing jitter/CV/jump/fault definitions.

### 4. Matched before/after benchmark publication

After PR #95 merges, extract its exact merged refiner and math sources into external task scratch. Use the existing kernel-injection variant adapter so no historical source is committed. Record the before SHA and implemented kernel SHA. Run both recordings with unchanged seed 12345, lead 30 ms, drop lengths 1/3/10, identical schedules and admission rules. Keep raw and current SDK columns; show before and after fixed-8-mm, adaptive, continuity-off and SDK-composed configurations separately, with actual option metadata. Include capture-only columns; do not imply SDK composition is a constraint-preserving temporal adapter.

Replace `docs/hand-refiner-results.md` refiner tables with capture-reference distances (all/still/groups), existing still jitter, display-reference RMS/P95, median/worst and per-bone CV, jump count/eligibility/magnitude, every eligible fault's recovery and quality/coverage, elapsed and CPU cost mean/percentiles. Report anatomy events and distinguish length variation caused by accepted updates from variation between updates. Preserve null/skipped/censored/unrecovered status rather than inventing zeroes. Use independently warmed timing runs, no hard wall-time assertions in correctness tests.

Report every metric still worse than SDK, including capture/display mismatch and any extra jitter, jumps, recovery delay or cost. Bone CV and provider-coordinate agreement do not establish true anatomy or real-device accuracy. Keep generated JSON, baseline sources and scratch outside the working copy in the task folder; commit only maintained code/tests/docs/spec artifacts.

## Risks / Trade-offs

- [Planar synthetic geometry cannot alone prove the direction of curl] -> State that limitation; combine handedness and proper-transform contracts with independently authored anatomical curls on both hands, retaining the right-only recording limitation.
- [Early anatomy evidence may be noisy or biased] -> Require repeated samples, robust per-dimension dispersion gates, plausible bounds, explicit provisional state and a stronger final acceptance; exercise a bad first frame and later consistent evidence.
- [Rejecting anatomy against its wrong initial template can prevent recovery] -> Use raw palm conditioning and plausible broad lengths for learning, while continuing to exclude missing/isolated corrupt evidence.
- [Incremental anatomy updates can introduce jitter or disrupt recovery] -> Keep exact lengths between bounded accepted events, expose transitions, reset affected temporal assumptions, and measure unchanged fault scenarios against both clean runs.
- [Two recordings do not represent all hands/providers] -> Use independent bilateral synthetic tests and retain conservative fallback/unknown-hand behavior; make no live-enable recommendation from these fixtures alone.
- [SDK may remain smoother and cheaper] -> Publish the unfavorable results without adding out-of-scope smoothing or changing SDK defaults.

## Migration Plan

No saved user state, recording or provider schema migration. This pure opt-in library's positive-flexion geometry changes intentionally; document the corrected convention for callers constructing poses. Existing in-memory refiner state should be discarded when changing implementation. Implementation follows the merged recovery work and retains its regressions. Rollback is reverting this isolated change, not editing provider labels or recordings.
