# External-review audit

Read-only audit, 2026-11-30. **Already** means present in inspected source, not newly verified experimentally. **Partly** means some mechanisms exist but not the requested complete guarantee. **Lacks** means absent from the inspected API/control flow. Tests were read for coverage; no implementation behavior or measured improvement is claimed in this planning report.

Unless a row explicitly says `main`, citations refer to **`origin/feature/hand-refiner-core` at `ea4e76ff5e05509f189f252775b4bb04e2ea00ae`**. PR 91 merged during planning; current main and this branch's base are now **`5dade3cecc8a45687a2fe6dd8792e6c7cea4d79a`**. A scoped `git diff` verified the audited source and tests are identical on both revisions, so every refiner citation also applies to current main. Main harness citations were inspected at `3aa524311a91deb56d15af72a4ffd4d7fe155532` and remain unchanged at `5dade3c`. PR 92's separate contract was inspected at `ef602028bd87dd1226f05b21bd80c70a5f20dc34`, still open. Implementation now waits only for plan approval.

## Priority 1: wrong-pose recovery

| Review item | Current state | Source evidence and planned action |
| --- | --- | --- |
| Normal fit starts from previous accepted/predicted pose | Already | `packages/runtime/src/hand-refiner.ts:241-245,334-337,296-312`: parameter prediction becomes the finger start; retain this tracking candidate. |
| Second initialization from current palm/finger geometry | Partly | `packages/runtime/src/hand-refiner.ts:172-181,247-270`: palm fits current anchors and each finger tries a measured-direction seed, but there is no separately fitted recovery hypothesis. Add a recovery candidate. |
| Trigger when reliable current measurements consistently disagree | Lacks | `packages/runtime/src/hand-refiner.ts:183-205,325-366`: no persistent disagreement/recovery state; prediction distance reduces weight. Add bounded time-based disagreement evidence, independent of prediction rejection. |
| Weaker temporal prior for recovery | Lacks | `packages/runtime/src/hand-refiner.ts:267-270,305-312`: measured seed and tracking use the same prior-augmented objective. Fit recovery with weaker priors. |
| Common measurement-based comparison and validity checks | Partly | `packages/runtime/src/hand-refiner.ts:265-270,285-293`: finite cost-reducing candidates exist, but comparison includes prediction and shape penalties with already reduced weights. Add shared measurement-only scoring on the same eligible observations. |
| Prediction rejection must not disqualify recovery | Lacks | `packages/runtime/src/hand-refiner.ts:192-204,299-301`: exclusion and prediction weighting precede all seed fitting; no independent recovery evidence mask. Separate current geometry evidence from tracking trust. |
| Reinitialize only affected fingers where possible | Partly | `packages/runtime/src/hand-refiner.ts:299-312`: independent finger fits/seeds exist; no selective recovery decision or record. Retain hierarchy and recover affected fingers only. |
| Reset stale velocity after recovery | Lacks | `packages/runtime/src/hand-refiner.ts:316-321,363`: velocity derives from pose differences; reset only occurs for cold/unsupported/long-interval cases, not recovery. Reset the recovered degrees of freedom. |
| Coherent whole-hand motion differs from isolated joint jumps | Partly | `packages/runtime/src/hand-refiner.ts:186-200,334-339`: previous raw geometry is palm-aligned and neighbour comparison rejects isolated jumps. No explicit common recovery motion classification exists. Preserve and strengthen coherent rigid-motion handling. |

## Priority 2: unsupported articulation

| Review item | Current state | Source evidence and planned action |
| --- | --- | --- |
| Preserve last supported palm-local joint angles | Partly | `packages/runtime/src/hand-refiner.ts:234-239,296-312`: angles are local, but the fallback is the previous fitted/predicted pose, priors still fit unsupported DOFs, and expiry resets individual parameters to neutral. Explicitly retain supported articulation within each original grace deadline. |
| Move unsupported fingers with the current palm, not frozen world XYZ | Already | `packages/runtime/src/hand-refiner.ts:110-116,339-356`: current palm and local finger FK regenerate joints. Add a direct translating/rotating-palm regression. |
| Decay unsupported angular velocity | Partly | `packages/runtime/src/hand-refiner.ts:238,316-321`: score-zero extrapolation stops and unaccepted velocities become zero immediately; there is no time-based angular decay, and positive-score rejected points can still seed extrapolation. Add explicit bounded time-based decay separate from held angles. |
| Held/predicted label plus observation age | Partly | `packages/runtime/src/hand-refiner.ts:46,60-62,362-366`: held provenance and support timestamps exist, but no directly interpretable per-joint age output. Expose nullable age since accepted support. |
| Unsupported articulation cannot initiate pinch/grab | Lacks; follow-up | `packages/runtime/src/hand-refiner.ts:57-68,325-366`: no gesture output or consumer. Keep support/provenance available; ingress task owns gesture admission and false-event tests. |
| Say unsupported, not occluded, without visibility evidence | Already | `packages/runtime/src/hand-refiner.ts:67,234,343`: source uses unsupported/support terminology; no visibility claim. Preserve terminology. |

## Priority 3: numerical acceptance and outcomes

| Review item | Current state | Source evidence and planned action |
| --- | --- | --- |
| Tentative DLS update, constraint check, finite objective, actual improvement | Already for fingers | `packages/runtime/src/hand-refiner.ts:265,271-293`; `packages/runtime/src/hand-refiner-math.ts:40-52`: clipped angular candidate, finite linear solution and strict objective decrease are already required. Instrument and regression-test rather than rebuild. |
| Roll back rejected iteration and increase damping | Already for fingers | `packages/runtime/src/hand-refiner.ts:285-292`: accepted angles change only on improvement, with three damping retries. Add diagnostic counters and rejection tests. |
| Preserve best accepted pose on iteration/time budget exhaustion | Partly | `packages/runtime/src/hand-refiner.ts:268-294`: six-iteration cap returns monotonic best finger angles; no shared work budget, time budget or termination metadata. Add deterministic bounded-work exhaustion across candidates. |
| Distinguish budget exhausted from converged | Lacks | `packages/runtime/src/hand-refiner.ts:57-68,366`: available result has no solver status. Add explicit budget status and accepted-cost/iteration diagnostics. |
| Insufficient measurements returns labeled held/predicted output | Partly | `packages/runtime/src/hand-refiner.ts:340-348,366`: previous palm can be held until expiry, or cold input is unavailable; no distinct available insufficient-measurement status. Preserve these lifetimes with explicit labels. |
| Plugin/runtime failure uses documented fallback, not raw on routine budget expiry | Outside module; follow-up | `packages/runtime/src/hand-refiner.ts:325-366`: no plugin dispatch/fallback. PR 92 documents later latched raw bypass for runtime failures/overruns; routine solver budget is not that failure. Contract owner must reconcile policy at ingress. |
| Correction disabled restores complete current SDK path | Outside module; follow-up | `packages/runtime/src/hand-refiner.ts:1,325-366`: opt-in mathematics has no on/off ingress. Main `packages/sdk/test/stability.ts:28,40-64` already retains the unmodified SDK baseline; real enable/disable behavior belongs to ingress. |

## Interpretable measurement weighting

| Review item | Current state | Source evidence and planned action |
| --- | --- | --- |
| Provider score separate from fit confidence | Partly | `packages/runtime/src/hand-refiner.ts:20,156-170,183-205,357-366`: input score is untouched, but internally multiplied evidence is not exposed as separate diagnostic components. Expose original score separately. |
| Estimated scalar noise per joint and normalized residual before Huber | Lacks | `packages/runtime/src/hand-refiner.ts:177-179,262,267,277`: fixed metre residual and 8 mm knee; no noise state. Add bounded causal per-joint scalar estimates and dimensionless residuals. |
| Geometric consistency flags separate from robust weight | Lacks | `packages/runtime/src/hand-refiner.ts:156-170,192-204,277,366`: length/jump decisions and Huber weight exist internally but only displacement/provenance are returned. Expose flags and robust influence separately. |
| Time since last accepted support | Partly | `packages/runtime/src/hand-refiner.ts:46,203,362`: absolute accepted-support time exists; expose explicit age and preserve null/unknown. |
| Fixed 8 mm baseline remains benchmarkable | Partly | `packages/runtime/src/hand-refiner.ts:262,277`: baseline exists; main `packages/sdk/test/stability-bench.ts:29-43,134-140` can load extra columns, but no refiner column exists. Add fixed/adaptive variants without changing built-ins. |
| Huber limits influence, not guarantees rejection | Already in mathematics, not diagnostics | `packages/runtime/src/hand-refiner.ts:262,277`: positive tail influence remains. Document this distinction and keep explicit validity/evidence gates. |
| Invalid/missing measurements have no measurement term | Already | `packages/runtime/src/hand-refiner.ts:159-165,299-301`; `packages/runtime/test/hand-refiner.test.ts:76-89`: zero-score/nonfinite points are zero-weighted and local targets sanitized. Retain exact garbage-invariance tests. |

## Mathematical contract

| Review item | Current state | Source evidence and planned action |
| --- | --- | --- |
| Remove redundant dimension penalty, or rename configuration penalty and measure lag | Partly | `packages/runtime/src/hand-refiner.ts:32-33,303-312`: term compares previous local finger FK, not bone-length changes. It is articulation continuity, misnamed shape consistency. Rename with deprecated alias and on/off lag/error ablations; do not claim it fixes dimensions. |
| Relative-rotation prior with scaled translation/angular residuals | Partly; premise corrected | `packages/runtime/src/hand-refiner.ts:241-245,319-320`; `packages/runtime/src/hand-refiner-math.ts:31-38`: quaternion composition and relative angular velocity already exist; there is no Euler/metre subtraction or explicit palm rotation-prior residual. Make the temporal residual contract explicit with normalized translation and shortest relative-rotation error; test sign/wrap behavior. |
| Insufficient / nearly collinear palm correspondences | Partly | `packages/runtime/src/hand-refiner.ts:172-173`; `packages/runtime/src/hand-refiner-math.ts:57-63`: supported-anchor counts and absolute triangle-area test reject degeneracy. Strengthen conditioning with a scale-relative rank-two check and near-collinear tests. |
| Normal planar palm must remain valid | Already | `packages/runtime/src/hand-refiner-math.ts:62-63` checks noncollinearity, not volume; `packages/runtime/test/hand-refiner.test.ts:123-131` fits explicitly planar points. Retain planar positive controls across scales. |
| Keep scale fixed | Already during fitting | `packages/runtime/src/hand-refiner-math.ts:56-87` solves translation/rotation only; `packages/runtime/src/hand-refiner.ts:139-155,207-229` seeds/personalizes anatomy separately. Do not add a fit scale or relearn anatomy during recovery. |
| Hierarchical palm then fingers is an approximation; measure before coupling | Already structure; measurement partial | `packages/runtime/src/hand-refiner.ts:334-355,296-312`; `packages/runtime/test/hand-refiner-bench.ts:40-53`: hierarchical fit and synthetic cost exist. Add recording comparisons first; no coupled optimizer in scope. |

## Capture/display separation and acceptance coverage

| Review item | Current state | Source evidence and planned action |
| --- | --- | --- |
| Separate estimated capture pose and display-predicted pose | Partly; follow-up | `packages/runtime/src/hand-refiner.ts:22,44,53-54,241-245,366`: accepted capture-time state and internal next-capture prediction only; no display API. `hand-refiner-smoothing` owns estimatedPose/displayPose and sample-time behavior. |
| Process each capture once using its timestamp; never feedback display observation | Already in module boundary | `packages/runtime/src/hand-refiner.ts:133-135,325-332`: same-context duplicate/backward captures rejected; no display samples accepted as an API concept. Live source admission remains ingress work. |
| Define gesture pose consumer | Lacks; follow-up | `packages/runtime/src/hand-refiner.ts:57-68`: no gesture API; correction contract owns capture-time gesture consumption and sampling separation. |
| Preserve provenance independently from support | Partly | `packages/runtime/src/hand-refiner.ts:46,60-62,361-366`: internal support and provenance exist, but no rich support/noise result. Complete diagnostics without manufacturing provider confidence. |
| Wrong initial pose then clean measurements: recovery time | Partly tested | `packages/runtime/test/hand-refiner.test.ts:133-153,221-225`: warm/cold exact fits and corrupted velocity test exist, not sustained wrong accepted-pose recovery with timing. Add wrong-palm/wrong-finger histories and clean-return deadlines. |
| Genuine fast whole-hand movement: avoid false rejection | Partly tested | `packages/runtime/test/hand-refiner.test.ts:278-310` covers clean fast motion at 30/60 Hz and lag, not a specific coherent large-step versus isolated-jump pair. Add matched cases. |
| Missing finger while palm translates/rotates: local holding | Partly tested | `packages/runtime/test/hand-refiner.test.ts:155-205,207-215`: separate loss and rigid-motion cases exist, not their direct combination. Add local-angle invariance, moving world joints, decay and age assertions. |
| Nearly collinear support: no flips | Partly tested | `packages/runtime/test/hand-refiner.test.ts:117,123-131`: exactly collinear rejected, planar valid; no near-degenerate perturbation sequence. Add rank-conditioned sequence and grace/expiry assertions. |
| Frame drops and variable intervals: consistent temporal behavior | Partly tested | `packages/runtime/test/hand-refiner.test.ts:91-121,174-205,247-250`: ordering/grace and separate fixed rates exist, not matched elapsed-time irregular cadence. Add variable-dt/drop comparisons. |
| Pinch start/reversal/stop/loss: delay, overshoot, false events | Partly; events deferred | `packages/runtime/test/hand-refiner.test.ts:229-244,278-310`: actual pinch geometry and fast lag tested, not reversal/stop sequence or events. Add capture-geometry lag/overshoot checks only; ingress owns false-gesture events. |
| Budget exhaustion: valid output with explicit status | Lacks test | `packages/runtime/src/hand-refiner.ts:271-294`; `packages/runtime/test/hand-refiner.test.ts:24-310`: bounded loop exists, no forced budget/status regression. Add zero/small-budget tests, best-accepted objective and finite fixed-bone output assertions. |
| Identical recordings and injected faults versus today's SDK | Partly | Main `packages/sdk/test/stability.ts:28-64`; `packages/sdk/test/stability-bench.ts:30-43`; `docs/hand-stability-bench.md:1-135`: complete raw/SDK harness exists; refiner is absent. Reuse identical fixtures, settings and schedules for before/after and fixed/adaptive columns. |
| Report recovery, jitter, lag, bone variation, jumps and runtime | Partly | Main `packages/sdk/test/stability-bench.ts:70-100` reports quality/recovery; upstream `packages/runtime/test/hand-refiner-bench.ts:19-53` reports synthetic runtime. Add comparative recording/fault runtime with per-hand counts and mean/P50/P95/P99. No physical accuracy claim from fixed lengths. |
| False-gesture measurement in completion report | Lacks; follow-up | Main `packages/sdk/test/stability.ts:14-15,54-64` exposes pose/support metrics, not gesture traces. Report explicitly not measured; ingress task must supply event evidence. |
| Optional optimizer example | Not needed | `packages/runtime/src/hand-refiner.ts:263-294` already supplies a small dependency-free solver. No robot objective or optimizer dependency will be imported. |

## Boundaries and reference reading

The accepted pipeline remains immutable raw provider data → provider-independent correction → SDK → mesh. This task changes only standalone capture refinement and offline comparison. It does not activate a plugin or move a mesh fitter into correction.

Reference sections inspected: robust reinitialization and common-data hypothesis scoring; unsupported-local-DOF regularization excluding global motion (Equation 11); trust-region acceptance and damping; scalar residual whitening and robust loss; rigid alignment's rank-two planar case. The outlier-rejection supporting abstract was blocked by site security verification and is not treated as read evidence. No paper's learned reinitializer or robot objective is copied.

Required follow-ups: (1) `hand-refiner-smoothing`: estimated versus display pose, constraint-preserving smoothing/prediction and sampling; (2) ingress: gesture consumer/support admission and false-gesture event measurement; (3) correction-stage contract: runtime-failure fallback, soft callback allowance versus normal solver budget, enable/disable parity, and capture wrist-preservation adapter (the contract preserves the raw wrist whereas the standalone refiner fits a wrist). These are not silently solved by the benchmark adapter.
