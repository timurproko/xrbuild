# Capture refiner convention and anatomy: measured results

The standalone refiner remains **opt-in mathematics, not an activated correction plugin**. Positive flexion now curls palmward on both hands, and anatomy can seed/calibrate partially supported dimensions and recover sustained mis-sizing through guarded updates. These changes do **not** justify replacing today's SDK defaults. The unchanged rig recording regression still fails; that failure is published, not disabled or hidden by looser bounds.

**Distance to provider joints uses the provider as reference, not physical truth.** Today's SDK filters those same provider points, so it is close to this reference by construction. A constrained model can legitimately differ from inconsistent provider geometry; conversely, fixed lengths do not prove physical correctness. Read distance alongside **still jitter, bone-length variation, angle jumps, fault error/recovery and cost**. Both recordings contain right-labelled hands only; independent bilateral provider-convention tests are not measured left-hand accuracy evidence.

## Reproduction and method

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-refiner-variants.ts --json ../refiner-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --json ../refiner-evidence/cost.json
node --test packages/runtime/test/hand-refiner-convention.test.ts packages/runtime/test/hand-refiner-calibration.test.ts packages/runtime/test/hand-refiner-calibration-recovery.test.ts packages/runtime/test/hand-refiner-recordings.test.ts packages/sdk/test/provider-distances.test.ts
```

Create an external evidence folder first. The first two commands produce current configurations plus unchanged built-ins, not historical before columns. For the complete before comparison, extract `packages/runtime/src/hand-refiner.ts` and `hand-refiner-math.ts` from **`7906c7dbc84c51635c7fd879e294abfebd61473e`** into its external `baseline/` directory, preserving relative filenames. Use a trusted local module exporting five `makeRefinerVariant` descriptors with that kernel as the fourth argument, followed by the five current `variants`. Settings are fixed-8-mm, adaptive, adaptive with continuity off, fixed plus SDK, and adaptive plus SDK; all use grace 250 ms, limits and temporal priors on, budget 60. Rename columns uniquely. For historical configuration metadata remove current anatomy fields and record the actual old all-21-score/12-sample/500-ms/1.5%-MAD/frozen calibration policy. Both CLIs accept `--variants PATH`; run them from the checkout root. Historical source and generated JSON stay outside the repository. JSON retains exact schedules, every configuration, fault result, per-track/per-bone value, admission coverage and accepted anatomy event.

Before is merged recovery PR #95 at the revision above. After is kernel **`d85a829d87d71f111015ece88fa09ca443d0d415`**. Machine: Node **24.21.0**, Windows x64, 24 logical CPUs. Seed **12345**, display lead **30 ms**, drops **1/3/10**; every column receives identical independent fault schedules. A full before/after quality run and independently warmed cost matrix can take tens of minutes; wall-clock timeout is not a quality result.

- Rig: **5615 frames**, SHA-256 `15e81689288ba89298778f2a907357b3afd0bcef81d7b1a117bfd6a0710c7cec`.
- Touch: **203 frames**, SHA-256 `22c2975ef3dc99fb39b2132707ba9a850240a509b41b2d9e7a772b3293230243`.
- Capture-reference distances sample every variant at the **same capture time, zero lead**. All/still RMS/P95 use untouched provider support and finite positions, not fitted support. Held/displaced outputs cannot remove themselves from distance scoring. Still uses the existing newest index-tip speed below 0.03 m/s and <=50-ms triple gate within continuous tracks. Display-reference error separately uses 30-ms lead; it is distance, not latency in milliseconds.
- Rig has **3403 input hand-frames**. Seven invalid-score-domain samples are omitted, never clamped; before has three further unavailable outputs, after two. Before returns 3393 hand samples, after 3394, SDK 3403. Capture comparisons: before **71253/71463** joint samples, after **71274/71463**, SDK **71463/71463**. Still capture comparisons: before **21588/21609**, after and SDK **21609/21609**. Existing jitter/display coverage remains separately reported in JSON.
- Touch has 81 hand-frames and no omissions: **1701/1701** all and **399/399** still capture joint samples, 19 jitter triples and 79 display comparisons. Missing output is never substituted with raw/expired poses; empty measured sets stay null.
- Jitter, CV, jump and recovery definitions remain those of [the stability benchmark](hand-stability-bench.md). Whole-track CV includes accepted anatomy transitions. Exact lengths apply to active FK anatomy, not across revisions or later independent SDK XYZ filtering.

## Clean recording quality and elapsed cost

Distances mm; CV percent; cost ms/input-hand/frame. Fixed uses constant 4-mm noise / normalized Huber knee 2; adaptive uses bounded causal 4..12-mm scalar scales. No continuity disables articulation continuity only. All five before and five after configurations were measured separately.

| Recording / variant | Capture all RMS/P95 | Capture still RMS/P95 | Still jitter | Display RMS/P95 | CV median/worst | Jumps/eligible | Cost mean/P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / raw | 0.000/0.000 | 0.000/0.000 | 0.478 | 6.183/14.691 | 7.431/19.763 | 4/50940 | 0.007/0.000 |
| rig / SDK | 2.242/4.242 | 1.006/1.831 | 0.291 | 4.502/8.968 | 7.728/19.677 | 18/50927 | 0.007/0.009 |
| rig / before fixed | 28.063/63.542 | 31.155/70.385 | 1.480 | 22.019/36.848 | 0.000/16.546 | 30/48698 | 0.408/0.932 |
| rig / before adaptive | 28.063/63.542 | 31.155/70.385 | 1.480 | 22.019/36.848 | 0.000/16.546 | 30/48698 | 0.759/1.603 |
| rig / before no continuity | 28.038/63.133 | 31.142/70.369 | 1.555 | 21.936/36.779 | 0.000/16.546 | 20/48702 | 1.071/1.963 |
| rig / before fixed + SDK | 28.097/63.642 | 31.107/70.388 | 1.799 | 21.536/36.264 | 1.241/16.550 | 59/48698 | 0.838/1.670 |
| rig / before adaptive + SDK | 28.097/63.642 | 31.107/70.388 | 1.799 | 21.536/36.264 | 1.241/16.550 | 59/48698 | 0.695/1.600 |
| rig / after fixed | 9.370/20.416 | 10.679/24.151 | 1.096 | 8.574/15.933 | 4.416/18.272 | 48/49420 | 0.943/1.736 |
| rig / after adaptive | 9.370/20.416 | 10.679/24.151 | 1.096 | 8.574/15.933 | 4.416/18.272 | 48/49420 | 0.978/2.022 |
| rig / after no continuity | 9.373/20.422 | 10.678/24.145 | 1.173 | 8.562/15.948 | 4.416/18.272 | 60/49422 | 1.451/2.894 |
| rig / after fixed + SDK | 9.562/20.543 | 10.683/24.023 | 0.930 | 7.464/13.021 | 4.690/18.530 | 100/49420 | 0.942/1.627 |
| rig / after adaptive + SDK | 9.562/20.543 | 10.683/24.023 | 0.930 | 7.464/13.021 | 4.690/18.530 | 100/49420 | 1.051/2.169 |
| touch / raw | 0.000/0.000 | 0.000/0.000 | 1.332 | 1.730/3.362 | 4.396/9.718 | 0/1200 | 0.000/0.000 |
| touch / SDK | 1.683/3.133 | 1.337/2.535 | 0.561 | 2.068/4.158 | 4.079/9.499 | 0/1200 | 0.012/0.013 |
| touch / before fixed | 21.806/41.938 | 22.726/44.712 | 3.057 | 30.587/36.565 | 0.000/0.000 | 0/1200 | 1.528/4.541 |
| touch / before adaptive | 21.806/41.938 | 22.726/44.712 | 3.057 | 30.587/36.565 | 0.000/0.000 | 0/1200 | 1.266/2.162 |
| touch / before no continuity | 21.807/41.939 | 22.732/44.713 | 3.116 | 30.587/36.558 | 0.000/0.000 | 0/1200 | 1.235/1.981 |
| touch / before fixed + SDK | 21.825/42.390 | 22.462/43.973 | 3.516 | 30.742/36.108 | 0.680/1.858 | 0/1200 | 0.860/1.985 |
| touch / before adaptive + SDK | 21.825/42.390 | 22.462/43.973 | 3.516 | 30.742/36.108 | 0.680/1.858 | 0/1200 | 1.277/2.339 |
| touch / after fixed | 5.549/11.862 | 5.627/12.570 | 1.324 | 7.956/11.075 | 2.733/4.959 | 0/1194 | 0.938/2.087 |
| touch / after adaptive | 5.549/11.862 | 5.627/12.570 | 1.324 | 7.956/11.075 | 2.733/4.959 | 0/1194 | 0.868/1.807 |
| touch / after no continuity | 5.550/11.883 | 5.628/12.636 | 1.313 | 7.956/11.038 | 2.733/4.959 | 0/1194 | 0.913/1.873 |
| touch / after fixed + SDK | 5.735/12.127 | 5.650/12.527 | 0.453 | 8.028/11.186 | 2.900/5.196 | 0/1194 | 0.790/1.331 |
| touch / after adaptive + SDK | 5.735/12.127 | 5.650/12.527 | 0.453 | 8.028/11.186 | 2.900/5.196 | 0/1194 | 1.187/2.043 |

Fixed/adaptive quality is identical to displayed precision on these recordings, not evidence that adaptive weighting universally helps. More anatomy updates reduce the exact-zero whole-track CV of the old frozen template, but active lengths still remain exact between revisions.

### Still provider-reference distance by joint group

These include startup and every positive finite provider observation, unlike the regression's post-seed >=0.35-score subset. Finger MCP bases exclude thumb; thumb is joints 1..4; all four non-thumb PIP/DIP/tip groups are shown.

| Recording / variant | Wrist | MCP | Thumb | PIP | DIP | Tips |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 1.103 | 0.845 | 0.988 | 1.023 | 1.061 | 1.073 |
| rig / before adaptive | 34.277 | 6.499 | 18.064 | 17.803 | 35.401 | 53.512 |
| rig / after adaptive | 16.040 | 5.131 | 15.533 | 13.341 | 5.229 | 7.837 |
| rig / after adaptive + SDK | 16.060 | 5.182 | 15.534 | 13.332 | 5.287 | 7.797 |
| touch / SDK | 2.321 | 1.109 | 1.753 | 1.209 | 1.091 | 1.038 |
| touch / before adaptive | 22.118 | 6.328 | 13.625 | 9.988 | 26.530 | 39.497 |
| touch / after adaptive | 6.021 | 2.112 | 10.089 | 5.085 | 1.407 | 4.802 |
| touch / after adaptive + SDK | 6.303 | 2.390 | 10.017 | 5.030 | 1.619 | 4.866 |

**Unchanged recording test:** post-seed clean-still bounds are wrist 10, MCP 8, thumb/PIP/DIP 12, tips 15 mm. Rig measures **16.040 / 5.131 / 15.507 / 13.341 / 5.229 / 7.837** and fails wrist/thumb/PIP. Touch measures **4.653 / 1.576 / 10.025 / 4.912 / 1.290 / 4.765** and passes. The failing rig test remains present and enabled under the maintainer's explicit publish-failures decision. The reviewed multi-step shrink and equal-length palm-direction lockups are separately fixed: permanent reproductions reach 20 mm after two bounded steps and recover the rotated base to floating-point MCP error; these successes do not imply recording accuracy acceptance. No changed bounds, future calibration or error-selected frames manufacture success. Tests report input/omitted/startup/seeded counts; 3362/3403 rig and 78/81 touch hand-frames have a seed.

## Guarded calibration and exact active bones

Initial seed: >=4 consistent admitted samples over 50 ms; final acceptance: >=8 over 150 ms. Storage <=64 samples / 600 ms, one per >=8 ms. Endpoint score >=0.35, absolute garbage bounds 3..400 mm; no anthropometric or template-ratio prior. Raw-to-raw robust rigid palm motion rejects isolated jumps/translated digits independently of the model's possibly wrong length. Provider scores, calibration admission, fitted support and residuals remain distinct.

Re-estimation needs a scalar **median** or sustained palm-base **direction** discrepancy >=max(8%, 2 mm), >=8 consistent inliers over 250 ms, <=150-ms gaps, a fresh inlier within 75 ms and a 1-s per-dimension cooldown. Direction compares vectors at the active radius, independently of length; at least 75% of inliers must project past the threshold toward the median direction, preventing radial upper-tail noise from manufacturing direction evidence. Best endpoint-support band and robust upper length quartile prefer less-foreshortened evidence without using a single maximum. Growth/shrink steps are bounded to 25% of current length/base displacement; provisional refinement permits bounded 50% initial steps and a 100-ms cooldown. Initial shrink authorization additionally needs >=12 inliers / 500 ms, quality >=0.65 and a 0.1 quality gain. Its accepted target and pre-correction quality baseline persist across bounded steps; continuations still need fresh consistent evidence at comparable quality (within 0.05), cooldown and high-water protection, but not a further 0.1 gain at each step. A pending shrink may finish inside the initial discrepancy deadband. It cannot cross the protected longer length from a robust good-support final window. These are conservative proxies, not optical-view truth; confidently biased measurements can still protect a wrong length.

Every event diagnoses revision, capture time, dimension, kind, old/new length/base, accepted target, shrink authorization baseline and inlier count/span/quality. A stage-only acceptance can keep the same revision/value. Active changes refit geometry, omit old-anatomy priors, reset affected velocities and noise innovations, never acquisition support ages. Brief faults and rejected/unsupported coordinates do not enter calibration measurements. The 1-s cooldown rather than 2 s permits bounded multi-step correction during shorter tracks; 250-ms/8-inlier persistence excludes the existing 1–3-frame faults. Noise's upper tail alone cannot trigger growth.

Rig phases: **32 fallback / 382 partial / 2980 fully calibrated** hand-frames, **147 accepted capture events**, containing 200 dimension seeds, 199 final acceptances and 124 re-estimations. Touch: **3 / 6 / 72**, **3 events**, containing 20 seeds, 20 final acceptances and 2 re-estimations. Historical kernel event diagnostics are unavailable, not proof of no calibration. Standalone between-revision worst bone CV rounds to **0.000%** on both recordings; SDK-composed output varies even within a revision (**9.051% rig / 4.867% touch**).

The preceding frozen partial-anatomy snapshot had rig post-seed wrist/thumb/DIP/tip RMS **7.862/12.273/14.225/24.548 mm**. Guarded re-estimation with the lockup fixes improves DIP/tip to **5.229/7.837**, but worsens wrist/thumb to **16.040/15.507** and increases jitter/whole-track variation. Versus the reviewed pre-fix kernel, wrist/thumb improve from **17.015/15.939**, but overall capture RMS slightly worsens (**9.299 to 9.370 mm**), jitter rises (**0.917 to 1.096 mm**) and rig jumps increase (**43 to 48**). Fixing the lockups is not an across-the-board quality improvement. Protected longer dimensions cannot simply follow later shorter provider geometry. This is a real unresolved quality trade-off, not proof either geometry is physically correct.

### Per-bone variation: worst continuous-track CV (%)

Bones use child joint indices 1..20 (thumb four, then index/middle/ring/little four each). Aggregating the worst track per bone is explicit; JSON also retains each separate track. Columns below use adaptive configurations.

| Bone | Rig SDK | Rig before | Rig after | Rig after + SDK | Touch SDK | Touch before | Touch after | Touch after + SDK |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 9.123 | 12.077 | 8.589 | 8.796 | 4.079 | 0.000 | 2.527 | 2.672 |
| 2 | 12.175 | 5.726 | 10.266 | 10.012 | 2.910 | 0.000 | 0.408 | 1.076 |
| 3 | 16.740 | 8.877 | 13.794 | 13.925 | 3.421 | 0.000 | 1.664 | 2.155 |
| 4 | 15.366 | 7.143 | 8.852 | 9.012 | 9.499 | 0.000 | 1.655 | 2.244 |
| 5 | 10.098 | 16.546 | 11.199 | 11.123 | 5.067 | 0.000 | 4.959 | 5.196 |
| 6 | 10.599 | 2.856 | 7.953 | 7.823 | 1.320 | 0.000 | 0.433 | 0.507 |
| 7 | 11.542 | 1.552 | 8.325 | 8.475 | 2.555 | 0.000 | 1.473 | 1.544 |
| 8 | 14.456 | 9.887 | 7.781 | 8.653 | 4.921 | 0.000 | 4.130 | 4.317 |
| 9 | 9.786 | 14.980 | 11.266 | 11.183 | 5.379 | 0.000 | 4.004 | 4.237 |
| 10 | 12.518 | 2.106 | 8.858 | 9.013 | 1.672 | 0.000 | 0.996 | 1.064 |
| 11 | 19.665 | 5.386 | 16.769 | 17.008 | 2.324 | 0.000 | 0.553 | 0.744 |
| 12 | 19.677 | 7.836 | 12.165 | 12.516 | 3.370 | 0.000 | 3.055 | 3.778 |
| 13 | 12.050 | 13.175 | 11.243 | 11.378 | 5.326 | 0.000 | 3.231 | 3.430 |
| 14 | 14.657 | 2.463 | 9.603 | 9.621 | 2.110 | 0.000 | 1.302 | 1.277 |
| 15 | 18.098 | 2.564 | 17.242 | 17.317 | 5.384 | 0.000 | 4.157 | 4.213 |
| 16 | 14.619 | 5.689 | 9.290 | 9.614 | 5.760 | 0.000 | 3.289 | 3.719 |
| 17 | 11.377 | 12.501 | 11.535 | 11.502 | 4.826 | 0.000 | 2.733 | 2.900 |
| 18 | 19.328 | 1.418 | 15.532 | 15.508 | 3.517 | 0.000 | 2.267 | 2.453 |
| 19 | 15.077 | 0.473 | 10.189 | 10.284 | 5.783 | 0.000 | 4.534 | 4.543 |
| 20 | 15.769 | 6.904 | 18.272 | 18.530 | 3.153 | 0.000 | 3.413 | 3.935 |

## Every injected fault: recovery time

All 13 schedules per file are eligible and **all 12 columns recover every scenario**; no skipped/censored/unrecovered result. Recovery is three consecutive affected-joint deviations <=2 mm from that variant's clean output within 500 ms after the first healthy capture. It is not distance to physical truth. Raw recovery is 0 for every schedule because its coordinates immediately return, not because it rejects faults. Fixed/adaptive recovery matches at shown precision; adaptive columns are below.

| Recording / fault | SDK | Before | After | After + SDK |
| --- | ---: | ---: | ---: | ---: |
| rig / fingertip 1f | 66.673 | 0.000 | 0.000 | 0.000 |
| rig / fingertip 2f | 33.246 | 0.000 | 0.000 | 0.000 |
| rig / fingertip 3f | 50.396 | 0.000 | 0.000 | 0.000 |
| rig / joint-drop 1f | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / joint-drop 3f | 0.000 | 49.811 | 0.000 | 0.000 |
| rig / joint-drop 10f | 0.000 | 0.000 | 0.000 | 21.116 |
| rig / zero-score garbage 1f | 45.851 | 0.000 | 0.000 | 0.000 |
| rig / zero-score garbage 3f | 116.684 | 54.301 | 0.000 | 0.000 |
| rig / zero-score garbage 10f | 17.976 | 0.000 | 0.000 | 0.000 |
| rig / whole-finger 1f | 83.511 | 33.308 | 16.754 | 66.698 |
| rig / whole-finger 2f | 66.716 | 66.716 | 16.680 | 66.716 |
| rig / whole-finger 3f | 150.359 | 87.898 | 16.967 | 150.359 |
| rig / whole-hand 1f | 138.042 | 0.000 | 0.000 | 138.042 |
| touch / fingertip 1f | 58.270 | 16.640 | 16.640 | 16.640 |
| touch / fingertip 2f | 49.830 | 0.000 | 0.000 | 0.000 |
| touch / fingertip 3f | 50.164 | 0.000 | 0.000 | 0.000 |
| touch / joint-drop 1f | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / joint-drop 3f | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / joint-drop 10f | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / zero-score garbage 1f | 50.203 | 0.000 | 0.000 | 0.000 |
| touch / zero-score garbage 3f | 142.408 | 0.000 | 0.000 | 0.000 |
| touch / zero-score garbage 10f | 58.119 | 0.000 | 0.000 | 0.000 |
| touch / whole-finger 1f | 108.860 | 33.468 | 16.670 | 108.860 |
| touch / whole-finger 2f | 100.070 | 16.560 | 0.000 | 66.724 |
| touch / whole-finger 3f | 92.226 | 42.359 | 0.000 | 92.226 |
| touch / whole-hand 1f | 125.759 | 0.000 | 0.000 | 125.759 |

No-continuity after recovery differs only for rig whole-finger 2f (0 versus 16.680 ms); other after capture-only times match this table. Historical no-continuity whole-finger recovery differs and remains separately recorded in JSON.

### Fault-stream quality and error

Ranges span 13 complete independent streams, not just the corrupt interval. All per-scenario quality, peak/P95, missing samples and timing remain in JSON.

| Recording / variant | Jitter RMS range mm | Display RMS range mm | CV median range / worst range % | Jump count range | Mean cost range / largest P95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 0.291–0.292 | 4.502–5.401 | 7.728–7.843 / 19.677–243.212 | 18–21 | 0.006–0.009 / 0.018 |
| rig / before | 1.479–1.488 | 22.013–22.168 | 0.000–0.000 / 16.546–16.546 | 30–33 | 0.663–1.021 / 2.021 |
| rig / after | 1.096–1.114 | 8.574–8.757 | 4.416–4.416 / 18.272–18.272 | 47–52 | 1.068–1.626 / 3.717 |
| rig / after + SDK | 0.930–0.966 | 7.463–7.900 | 4.690–4.697 / 18.528–18.552 | 100–105 | 1.143–1.585 / 3.437 |
| touch / SDK | 0.561–2.682 | 2.068–20.080 | 4.048–4.921 / 9.499–374.220 | 0–3 | 0.007–0.022 / 0.027 |
| touch / before | 3.057–4.748 | 30.267–31.225 | 0.000–0.000 / 0.000–0.000 | 0–0 | 0.671–1.021 / 2.030 |
| touch / after | 1.318–1.712 | 7.947–11.879 | 2.733–2.733 / 4.959–4.959 | 0–5 | 0.762–1.405 / 2.543 |
| touch / after + SDK | 0.452–1.370 | 8.027–16.658 | 2.897–3.431 / 5.191–6.594 | 0–6 | 0.804–1.258 / 2.412 |

Coherent whole-hand displacement is deliberately followed, not automatically classified as corruption: after capture-only peak fault-induced displacement is **80 mm** on both recordings. Across all faults, maximum affected-joint provider-reference error is **94.414/84.640 mm rig/touch** after, **142.121/133.892 mm** after + SDK, versus **3621.902/3618.056 mm** SDK (zero-score garbage). Capture-only maximum post-fault excess falls to **6.854/5.219 mm**; composed **25.303/22.980 mm**, SDK **1620.799/1601.977 mm**. These maxima do not mean every fault metric improves: low baseline provider-reference error lets SDK outperform the constrained model in many clean/post-fault windows. The raw reference is not independent camera truth.

## Runtime cost and remaining SDK-relative regressions

Independent full-stream warm-up precedes each timed configuration/scenario. Timed work is correction/output assembly plus optional SDK push/sample; input generation/cloning, parsing, fault injection and metrics are excluded. CPU includes loop/GC/runtime overhead. Source-window startup/early/steady cost in JSON is capture age, not proof of accepted calibration. Raw is a no-op, not acquisition cost; zeroes are rounding/resolution. Scheduling variation can make composed runs faster than standalone. No hard real-time claim.

| Recording / variant | Mean | P50 | P95 | P99 | CPU mean ms/hand/frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 0.007 | 0.007 | 0.009 | 0.012 | 0.005 |
| rig / before adaptive | 0.759 | 0.615 | 1.603 | 1.951 | 0.763 |
| rig / after adaptive | 0.978 | 0.855 | 2.022 | 2.996 | 0.964 |
| rig / after adaptive + SDK | 1.051 | 0.905 | 2.169 | 2.899 | 1.024 |
| touch / SDK | 0.012 | 0.012 | 0.013 | 0.024 | 0.000 |
| touch / before adaptive | 1.266 | 0.886 | 2.162 | 2.937 | 1.346 |
| touch / after adaptive | 0.868 | 0.703 | 1.807 | 2.282 | 0.765 |
| touch / after adaptive + SDK | 1.187 | 1.085 | 2.043 | 2.234 | 1.160 |

**Still worse than SDK:**

- All/still capture RMS/P95, all six still joint-group RMS values and display RMS/P95 remain worse on both recordings in every after configuration. The construction bias of the provider reference does not excuse the failing rig regression or establish physical correctness of the constrained model.
- Capture-only jitter remains worse on both recordings; composed jitter remains worse on rig (0.930 versus 0.291 mm), though touch composition improves it (0.453 versus 0.561 mm). Many fault-stream jitter/display and during/after all/affected reference-error or excess metrics also remain worse; complete per-scenario values are retained rather than replaced by the favorable maximum-garbage comparison.
- Rig angle-jump count increases versus SDK in every clean/independent fault stream; clean adaptive 48 versus 18, composed 100. Adaptive clean maximum is **107.349 versus 59.661 degrees**; its P95 also regresses (**62.634 versus 59.661**). No-continuity clean maximum is still worse at **62.681**, with 60 jumps; its P95 improves to **52.602**. Composed P95 improves to **59.370**, but maximum **106.563** remains worse. Injected scenarios retain additional magnitude regressions. Touch has no clean jumps, but whole-finger faults 1f/2f introduce count regressions, and composed 3f also regresses; composed 1f jump magnitudes regress where SDK has comparable non-null values.
- Median/worst clean CV improve overall versus SDK, but per-bone worst-track CV does not always improve: rig bones **5, 9, 17, 20**, touch **20**, plus composed touch **5 and 12**, are worse in the adaptive table. Whole-track variation also increases versus the old frozen refiner; exact between-update bones are not a free improvement in tracking.
- Capture-only recovery is not slower than SDK in these schedules. SDK-composed rig **10-frame clean-coordinate joint drop** is slower (**21.116 versus 0 ms**). All other after recoveries are no slower, not necessarily lower-error.
- Mean/P50/P95/P99 elapsed and measured CPU costs are substantially higher across configurations/scenarios. Several after P95 values exceed the correction contract's 2-ms soft allowance; this standalone entry is not certified as a complete correction plugin.
- Refiner output coverage remains lower on rig, with differing eligible angle transitions. Neither fewer samples nor a null metric is an improvement.

Final focused validation: **47/48 runtime tests pass**, with only the unchanged rig recording regression failing; **26/26 offline benchmark/metric tests pass**, strict production type-check and OpenSpec validation pass. This is a published known quality gap, not green acceptance. No display smoothing/prediction, production ingress, gestures, provider labels/ABI or SDK defaults changed. Small solver-status/recovery-threshold/re-anchor review follow-ups remain separate.
