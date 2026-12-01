# Capture refiner convention and anatomy: measured results

The standalone refiner remains **opt-in mathematics, not an activated correction plugin**. Positive flexion curls palmward on both hands. Anatomy learns partially supported dimensions and can recover through guarded updates. The reviewed multi-step shrink and protected-radius/direction lockups are fixed, but **the unchanged rig recording regression still fails**. These measurements do not justify replacing SDK defaults or enabling live correction.

**Distance to provider joints uses the provider as reference, not physical truth.** SDK filters those same points and is close to this reference by construction. A constrained model can legitimately differ from inconsistent provider geometry; fixed lengths also do not prove physical correctness. Read distance beside **still jitter, bone variation, angle jumps, fault error/recovery and cost**. Both recordings are right-labelled only; bilateral provider-convention tests are not measured left-hand accuracy evidence.

## Reproduction and method

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-refiner-variants.ts --json ../refiner-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --json ../refiner-evidence/cost.json
node --test packages/runtime/test/hand-refiner-convention.test.ts packages/runtime/test/hand-refiner-calibration.test.ts packages/runtime/test/hand-refiner-calibration-recovery.test.ts packages/runtime/test/hand-refiner-palm-recovery.test.ts packages/runtime/test/hand-refiner-recordings.test.ts packages/sdk/test/provider-distances.test.ts
```

Create an external evidence folder first. The first two commands produce current configurations and built-ins, not historical before columns. For the complete comparison, extract `packages/runtime/src/hand-refiner.ts` and `hand-refiner-math.ts` from **`7906c7dbc84c51635c7fd879e294abfebd61473e`** into its external `baseline/`, preserving relative filenames. Use a trusted local module exporting five uniquely named `makeRefinerVariant` descriptors with that kernel as the fourth argument, followed by the five current `variants`. Settings: fixed-8-mm, adaptive, adaptive with continuity off, fixed plus SDK, adaptive plus SDK; grace 250 ms, limits/temporal priors on, budget 60. Historical metadata must remove current anatomy fields and record the actual all-21-score/12-sample/500-ms/1.5%-MAD/frozen calibration policy. Both CLIs accept `--variants PATH`; run from the checkout root. Historical source and generated JSON stay outside the repository. JSON retains every configuration, schedule, per-track/per-bone value, fault result, coverage and anatomy event.

Before is merged recovery PR #95 at the revision above. After is kernel **`04fdeadf735546bf16bdd131b6c572f6d9734714`**. Node **24.21.0**, Windows x64, 24 logical CPUs. Seed **12345**, display lead **30 ms**, drops **1/3/10**; all twelve columns receive identical independent schedules. Full before/after quality and independently warmed cost matrices can take tens of minutes; wall-clock timeout is not a quality result.

- Rig: **5615 frames**, SHA-256 `15e81689288ba89298778f2a907357b3afd0bcef81d7b1a117bfd6a0710c7cec`.
- Touch: **203 frames**, SHA-256 `22c2975ef3dc99fb39b2132707ba9a850240a509b41b2d9e7a772b3293230243`.
- Capture distances sample every variant at the **same capture time, zero lead**. All/still RMS/P95 use original positive provider support and finite positions, not fitted support. Held/displaced outputs cannot remove themselves from distance scoring. Still uses newest index-tip speed below 0.03 m/s and <=50-ms triples within continuous tracks. Display-reference error separately uses 30-ms lead; it is distance, not latency in milliseconds.
- Rig has **3403 input hand-frames**. Seven invalid-score-domain samples are omitted without clamping; before has three further unavailable outputs, after two. Before returns 3393, after 3394, SDK 3403 hand samples. Capture comparisons: before **71253/71463**, after **71274/71463**, SDK **71463/71463** joint samples. Still capture comparisons: before **21588/21609**, after and SDK **21609/21609**. Existing jitter/display coverage remains separately reported in JSON.
- Touch has 81 hand-frames, no omissions: **1701/1701** all and **399/399** still capture joint samples, 19 jitter triples and 79 display comparisons. Missing output is never raw/expired substitution; empty measured sets stay null.
- Jitter, CV, jump and recovery definitions remain those of [the stability benchmark](hand-stability-bench.md). Whole-track CV includes accepted anatomy transitions. Exact lengths apply to active FK anatomy, not across revisions or later independent SDK XYZ filtering.

## Clean recording quality and elapsed cost

Distances mm; CV percent; cost ms/input-hand/frame. Fixed uses constant 4-mm noise / normalized Huber knee 2; adaptive uses bounded causal 4..12-mm scalar scales. No continuity disables articulation continuity only. All five before and five after configurations were measured separately.

| Recording / variant | Capture all RMS/P95 | Capture still RMS/P95 | Still jitter | Display RMS/P95 | CV median/worst | Jumps/eligible | Cost mean/P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / raw | 0.000/0.000 | 0.000/0.000 | 0.478 | 6.183/14.691 | 7.431/19.763 | 4/50940 | 0.000/0.000 |
| rig / SDK | 2.242/4.242 | 1.006/1.831 | 0.291 | 4.502/8.968 | 7.728/19.677 | 18/50927 | 0.009/0.015 |
| rig / before fixed | 28.063/63.542 | 31.155/70.385 | 1.480 | 22.019/36.848 | 0.000/16.546 | 30/48698 | 0.388/0.850 |
| rig / before adaptive | 28.063/63.542 | 31.155/70.385 | 1.480 | 22.019/36.848 | 0.000/16.546 | 30/48698 | 0.642/1.126 |
| rig / before no continuity | 28.038/63.133 | 31.142/70.369 | 1.555 | 21.936/36.779 | 0.000/16.546 | 20/48702 | 0.735/1.739 |
| rig / before fixed + SDK | 28.097/63.642 | 31.107/70.388 | 1.799 | 21.536/36.264 | 1.241/16.550 | 59/48698 | 0.656/1.477 |
| rig / before adaptive + SDK | 28.097/63.642 | 31.107/70.388 | 1.799 | 21.536/36.264 | 1.241/16.550 | 59/48698 | 0.705/1.508 |
| rig / after fixed | 9.871/21.360 | 11.604/25.235 | 1.678 | 8.445/15.825 | 4.368/18.279 | 47/49397 | 0.932/1.703 |
| rig / after adaptive | 9.871/21.360 | 11.604/25.235 | 1.678 | 8.445/15.825 | 4.368/18.279 | 47/49397 | 0.962/1.807 |
| rig / after no continuity | 9.882/21.426 | 11.621/25.453 | 1.615 | 8.420/15.814 | 4.368/18.279 | 53/49387 | 1.006/2.285 |
| rig / after fixed + SDK | 10.043/21.489 | 11.583/25.174 | 1.761 | 7.280/12.367 | 4.692/18.505 | 104/49397 | 0.958/1.837 |
| rig / after adaptive + SDK | 10.043/21.489 | 11.583/25.174 | 1.761 | 7.280/12.367 | 4.692/18.505 | 104/49397 | 0.955/1.801 |
| touch / raw | 0.000/0.000 | 0.000/0.000 | 1.332 | 1.730/3.362 | 4.396/9.718 | 0/1200 | 0.000/0.000 |
| touch / SDK | 1.683/3.133 | 1.337/2.535 | 0.561 | 2.068/4.158 | 4.079/9.499 | 0/1200 | 0.011/0.013 |
| touch / before fixed | 21.806/41.938 | 22.726/44.712 | 3.057 | 30.587/36.565 | 0.000/0.000 | 0/1200 | 0.703/1.101 |
| touch / before adaptive | 21.806/41.938 | 22.726/44.712 | 3.057 | 30.587/36.565 | 0.000/0.000 | 0/1200 | 0.741/1.251 |
| touch / before no continuity | 21.807/41.939 | 22.732/44.713 | 3.116 | 30.587/36.558 | 0.000/0.000 | 0/1200 | 0.687/0.854 |
| touch / before fixed + SDK | 21.825/42.390 | 22.462/43.973 | 3.516 | 30.742/36.108 | 0.680/1.858 | 0/1200 | 0.654/0.807 |
| touch / before adaptive + SDK | 21.825/42.390 | 22.462/43.973 | 3.516 | 30.742/36.108 | 0.680/1.858 | 0/1200 | 0.808/1.555 |
| touch / after fixed | 5.549/11.862 | 5.627/12.570 | 1.324 | 7.956/11.075 | 2.733/4.959 | 0/1194 | 0.837/1.654 |
| touch / after adaptive | 5.549/11.862 | 5.627/12.570 | 1.324 | 7.956/11.075 | 2.733/4.959 | 0/1194 | 0.794/1.700 |
| touch / after no continuity | 5.550/11.883 | 5.628/12.636 | 1.313 | 7.956/11.038 | 2.733/4.959 | 0/1194 | 0.892/1.732 |
| touch / after fixed + SDK | 5.735/12.127 | 5.650/12.527 | 0.453 | 8.028/11.186 | 2.900/5.196 | 0/1194 | 0.764/1.057 |
| touch / after adaptive + SDK | 5.735/12.127 | 5.650/12.527 | 0.453 | 8.028/11.186 | 2.900/5.196 | 0/1194 | 0.731/0.917 |

Fixed/adaptive quality matches to displayed precision, not evidence that adaptive weighting universally helps. More anatomy updates reduce the exact-zero whole-track CV of the old frozen template, but active lengths still remain exact between revisions. Rig capture jitter is now worse even than the original before refiner (1.678 versus 1.480 mm).

### Still provider-reference distance by joint group

These include startup and every positive finite provider observation, unlike the regression's post-seed >=0.35-score subset. MCP excludes thumb; thumb is joints 1..4; all four non-thumb PIP/DIP/tip groups are shown.

| Recording / variant | Wrist | MCP | Thumb | PIP | DIP | Tips |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 1.103 | 0.845 | 0.988 | 1.023 | 1.061 | 1.073 |
| rig / before adaptive | 34.277 | 6.499 | 18.064 | 17.803 | 35.401 | 53.512 |
| rig / after adaptive | 12.078 | 8.862 | 15.127 | 15.521 | 5.834 | 9.390 |
| rig / after adaptive + SDK | 12.130 | 8.879 | 15.109 | 15.477 | 5.857 | 9.308 |
| touch / SDK | 2.321 | 1.109 | 1.753 | 1.209 | 1.091 | 1.038 |
| touch / before adaptive | 22.118 | 6.328 | 13.625 | 9.988 | 26.530 | 39.497 |
| touch / after adaptive | 6.021 | 2.112 | 10.089 | 5.085 | 1.407 | 4.802 |
| touch / after adaptive + SDK | 6.303 | 2.390 | 10.017 | 5.030 | 1.619 | 4.866 |

**Unchanged recording test:** post-seed bounds are wrist 10, MCP 8, thumb/PIP/DIP 12, tips 15 mm. Rig measures **12.078 / 8.862 / 15.107 / 15.521 / 5.834 / 9.390**, failing wrist/MCP/thumb/PIP. Touch measures **4.653 / 1.576 / 10.025 / 4.912 / 1.290 / 4.765** and passes. The failing test remains enabled under the maintainer's publish-failures decision. No changed bounds, future calibration or error-selected frames manufacture success. Seed coverage: 3362/3403 rig, 78/81 touch hand-frames.

## Guarded calibration and independent direction recovery

Seed: >=4 consistent admitted samples over 50 ms; final acceptance: >=8 over 150 ms. Storage <=64 samples / 600 ms, one per >=8 ms. Endpoint score >=0.35, absolute garbage bounds 3..400 mm; no anthropometric or template-ratio prior. Raw-to-raw robust rigid palm motion rejects isolated jumps/translated digits independently of possibly wrong model lengths. Scores, calibration admission, fitted support and residuals remain distinct.

Re-estimation requires a scalar median or sustained palm direction discrepancy >=max(8%, 2 mm), >=8 consistent inliers over 250 ms, <=150-ms gaps, a fresh inlier within 75 ms and a 1-s per-dimension cooldown. Direction compares vectors at the active radius; >=75% of inliers must project past the threshold toward the median direction. Best endpoint-support band and robust upper length quartile prefer less-foreshortened evidence without using a single maximum. Re-estimation steps are bounded to 25% of current length/base displacement; provisional refinement permits bounded 50% initial steps with a 100-ms cooldown.

Initial shrink authorization additionally needs >=12 inliers / 500 ms, quality >=0.65 and a 0.1 quality gain. Its accepted target and pre-correction baseline persist across bounded steps; continuation requires fresh target-consistent evidence at comparable quality (within 0.05), cooldown and high-water protection, not another 0.1 gain at each step. A pending shrink may finish inside the initial discrepancy deadband. It cannot cross the protected longer length from a robust good-support final window. These are conservative proxies, not optical-view truth; confidently biased measurements can protect a wrong length.

**A radial veto cannot veto direction.** When high-water or shrink-quality/evidence gates forbid reducing a palm radius, a separately qualified direction can still update at its unchanged active radius. Radial quality, protected length and pending shrink authorization are retained; directional confidence cannot steal the baseline needed for later legitimate radial correction. This common path covers all five bases, including thumb. Diagnostics distinguish measured radial target, accepted target and `directionOnly`, alongside revision/time, old/new length/base, inlier count/span/quality and shrink authorization baseline. Lengths stay fixed between explicit changes. Updates omit old-anatomy priors, reset affected velocities/noise innovations, never acquisition support ages.

Permanent coverage includes **40 paired/quality-gated cases** across both hands and all five bases. The review's 0.1-mm-shorter index radius now preserves **51.478151 mm** while direction recovers to **0.076968 mm** MCP error (equal-radius control reaches floating-point zero). The 0.001-mm case reaches **0.000770 mm**; thumb 0.1-mm case **0.070914 mm**. Middle defines the canonical forward gauge, so its input perturbation is corrected through the other palm vectors; tests check the whole pose against a correct-start control. Additional 0.6→0.65→0.9-score cases prove direction cannot promote radial quality after a veto or block later authorized shrink. The earlier 35→20-mm multi-step reproduction still completes with its original baseline.

Rig phases: **32 fallback / 382 partial / 2980 calibrated** hand-frames, **159 capture events** (200 dimension seeds, 199 final acceptances, 139 re-estimations, including 19 direction-only dimension updates). Touch: **3 / 6 / 72**, **3 events** (20/20/2, none direction-only). Historical event diagnostics are unavailable, not proof no calibration occurred. Standalone between-revision worst CV rounds to **0.000%**; SDK-composed output varies within a revision (**9.051% rig / 4.867% touch**).

The preceding reviewed kernel had rig post-seed wrist/MCP/thumb/PIP **16.040/5.131/15.507/13.341 mm**. Direction-only recovery improves wrist/thumb to **12.078/15.107**, but worsens MCP/PIP to **8.862/15.521**. Aggregate capture RMS worsens **9.370→9.871 mm**, jitter **1.096→1.678**, while capture jump count falls **48→47** and composed count rises **100→104**. Fixing a lockup is not an across-the-board quality improvement; protected radii still cannot simply follow later shorter provider geometry.

### Per-bone variation: worst continuous-track CV (%)

Bones use child indices 1..20 (thumb four, then index/middle/ring/little four each). Worst-track aggregation per bone is explicit; JSON retains separate tracks. Adaptive configurations below.

| Bone | Rig SDK | Rig before | Rig after | Rig after + SDK | Touch SDK | Touch before | Touch after | Touch after + SDK |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 9.123 | 12.077 | 8.589 | 8.796 | 4.079 | 0.000 | 2.527 | 2.672 |
| 2 | 12.175 | 5.726 | 10.266 | 10.019 | 2.910 | 0.000 | 0.408 | 1.076 |
| 3 | 16.740 | 8.877 | 13.794 | 14.017 | 3.421 | 0.000 | 1.664 | 2.155 |
| 4 | 15.366 | 7.143 | 8.852 | 9.031 | 9.499 | 0.000 | 1.655 | 2.244 |
| 5 | 10.098 | 16.546 | 11.199 | 11.123 | 5.067 | 0.000 | 4.959 | 5.196 |
| 6 | 10.599 | 2.856 | 7.953 | 7.823 | 1.320 | 0.000 | 0.433 | 0.507 |
| 7 | 11.542 | 1.552 | 8.325 | 8.519 | 2.555 | 0.000 | 1.473 | 1.544 |
| 8 | 14.456 | 9.887 | 7.781 | 8.653 | 4.921 | 0.000 | 4.130 | 4.317 |
| 9 | 9.786 | 14.980 | 11.266 | 11.168 | 5.379 | 0.000 | 4.004 | 4.237 |
| 10 | 12.518 | 2.106 | 8.858 | 9.021 | 1.672 | 0.000 | 0.996 | 1.064 |
| 11 | 19.665 | 5.386 | 16.803 | 17.096 | 2.324 | 0.000 | 0.553 | 0.744 |
| 12 | 19.677 | 7.836 | 12.168 | 12.626 | 3.370 | 0.000 | 3.055 | 3.778 |
| 13 | 12.050 | 13.175 | 11.243 | 11.378 | 5.326 | 0.000 | 3.231 | 3.430 |
| 14 | 14.657 | 2.463 | 9.603 | 9.620 | 2.110 | 0.000 | 1.302 | 1.277 |
| 15 | 18.098 | 2.564 | 17.242 | 17.242 | 5.384 | 0.000 | 4.157 | 4.213 |
| 16 | 14.619 | 5.689 | 9.290 | 9.437 | 5.760 | 0.000 | 3.289 | 3.719 |
| 17 | 11.377 | 12.501 | 11.535 | 11.497 | 4.826 | 0.000 | 2.733 | 2.900 |
| 18 | 19.328 | 1.418 | 15.532 | 15.523 | 3.517 | 0.000 | 2.267 | 2.453 |
| 19 | 15.077 | 0.473 | 10.189 | 10.493 | 5.783 | 0.000 | 4.534 | 4.543 |
| 20 | 15.769 | 6.904 | 18.279 | 18.505 | 3.153 | 0.000 | 3.413 | 3.935 |

## Every injected fault: recovery time

All 13 schedules per file are eligible; **all 12 columns recover every scenario**, with no skipped/censored/unrecovered result. Recovery means three consecutive affected-joint deviations <=2 mm from that variant's clean output within 500 ms after the first healthy capture. It is not physical-truth error. Raw recovers at 0 because coordinates immediately return, not because it rejects faults. Fixed/adaptive times match at shown precision; adaptive columns follow.

| Recording / fault | SDK | Before | After | After + SDK |
| --- | ---: | ---: | ---: | ---: |
| rig / fingertip 1f | 66.673 | 0.000 | 0.000 | 0.000 |
| rig / fingertip 2f | 33.246 | 0.000 | 0.000 | 0.000 |
| rig / fingertip 3f | 50.396 | 0.000 | 0.000 | 0.000 |
| rig / joint-drop 1f | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / joint-drop 3f | 0.000 | 49.811 | 0.000 | 0.000 |
| rig / joint-drop 10f | 0.000 | 0.000 | 0.000 | 21.116 |
| rig / zero-score garbage 1f | 45.851 | 0.000 | 0.000 | 29.328 |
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

No-continuity after recovery times match fixed/adaptive capture-only times on both files. Historical no-continuity whole-finger times differ and remain separately recorded in JSON. Versus the preceding reviewed snapshot, composed rig zero-score garbage 1f regresses from 0 to 29.328 ms, though still faster than SDK's 45.851 ms.

### Fault-stream quality and error

Ranges span 13 complete independent streams, not just corrupt intervals. JSON retains all per-scenario quality, peak/P95, missing samples and timing.

| Recording / variant | Jitter RMS range mm | Display RMS range mm | CV median range / worst range % | Jump count range | Mean cost range / largest P95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 0.291–0.292 | 4.502–5.401 | 7.728–7.843 / 19.677–243.212 | 18–21 | 0.008–0.009 / 0.019 |
| rig / before | 1.479–1.488 | 22.013–22.168 | 0.000–0.000 / 16.546–16.546 | 30–33 | 0.603–0.900 / 2.129 |
| rig / after | 1.594–1.681 | 8.445–8.631 | 4.368–4.368 / 18.279–18.279 | 46–51 | 0.927–1.586 / 3.554 |
| rig / after + SDK | 1.611–1.761 | 7.279–7.726 | 4.692–4.697 / 18.504–18.542 | 104–110 | 0.910–1.105 / 2.537 |
| touch / SDK | 0.561–2.682 | 2.068–20.080 | 4.048–4.921 / 9.499–374.220 | 0–3 | 0.009–0.044 / 0.019 |
| touch / before | 3.057–4.748 | 30.267–31.225 | 0.000–0.000 / 0.000–0.000 | 0–0 | 0.642–0.844 / 1.891 |
| touch / after | 1.318–1.712 | 7.947–11.879 | 2.733–2.733 / 4.959–4.959 | 0–5 | 0.674–1.244 / 2.210 |
| touch / after + SDK | 0.452–1.370 | 8.027–16.658 | 2.897–3.431 / 5.191–6.594 | 0–6 | 0.725–0.945 / 2.043 |

Coherent whole-hand offsets are deliberately followed: after capture-only peak fault-induced displacement is **80 mm** on both recordings. Across all faults, maximum affected-joint provider-reference error is **94.414/84.640 mm rig/touch** after, **142.121/133.892 mm** after + SDK, versus **3621.902/3618.056 mm** SDK (zero-score garbage). Capture-only maximum post-fault excess is **6.854/5.219 mm**; composed **25.303/22.980**, SDK **1620.799/1601.977**. These favorable extremes do not make every fault metric better: SDK wins many ordinary clean/post-fault reference or excess-error windows, which remain individually visible in JSON.

## Runtime cost and remaining SDK-relative regressions

Independent full-stream warm-up precedes each timed configuration/scenario. Timed work is correction/output assembly plus optional SDK push/sample; input generation/cloning, parsing, fault injection and metrics are excluded. CPU includes loop/GC/runtime effects. Source-window startup/early/steady cost in JSON is capture age, not proof of calibration. Raw is a no-op, not acquisition cost; zeroes are rounding/resolution. Scheduling can make composed runs faster than standalone. No hard real-time claim.

| Recording / variant | Mean | P50 | P95 | P99 | CPU mean ms/hand/frame |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 0.009 | 0.008 | 0.015 | 0.018 | 0.019 |
| rig / before adaptive | 0.642 | 0.591 | 1.126 | 1.724 | 0.629 |
| rig / after adaptive | 0.962 | 0.856 | 1.807 | 2.804 | 0.964 |
| rig / after adaptive + SDK | 0.955 | 0.854 | 1.801 | 2.753 | 0.946 |
| touch / SDK | 0.011 | 0.011 | 0.013 | 0.024 | 0.000 |
| touch / before adaptive | 0.741 | 0.684 | 1.251 | 1.464 | 0.778 |
| touch / after adaptive | 0.794 | 0.668 | 1.700 | 2.188 | 0.778 |
| touch / after adaptive + SDK | 0.731 | 0.686 | 0.917 | 1.549 | 0.765 |

**Still worse than SDK:**

- All/still capture RMS/P95, all six still joint-group RMS values and display RMS/P95 remain worse on both recordings in every after configuration. Provider-reference construction bias does not excuse the failing rig regression or prove the constrained model correct.
- Capture-only jitter remains worse on both recordings; composed jitter remains worse on rig (1.761 versus 0.291 mm), though touch composition improves it (0.453 versus 0.561). Rig capture-only jitter also regresses versus the original before refiner. Many fault-stream jitter/display and during/after all/affected reference-error or excess metrics remain worse; favorable maximum-garbage results are not a substitute for them.
- Rig jump counts are worse in every clean/independent fault stream: clean adaptive 47 versus 18, composed 104. Adaptive clean maximum is **108.517 versus 59.661 degrees**; its P95 improves to **50.186**. No-continuity has 53 jumps despite improved P95/max **50.260/56.602**; composed P95 **59.621** improves slightly, maximum **108.809** remains worse. Injected scenarios retain additional magnitude regressions. Touch has no clean jumps, but whole-finger faults 1f/2f introduce count regressions, with composed 3f also regressing and composed 1f magnitudes worse where SDK has comparable non-null values.
- Overall median/worst clean CV improve versus SDK, but per-bone worst-track CV regresses for rig **5, 9, 17, 20**, touch **20**, plus composed touch **5 and 12**, in the adaptive table. Whole-track variation also rises versus the old frozen refiner; exact between-update bones are not tracking accuracy.
- Capture-only recovery is not slower than SDK in these schedules. SDK-composed rig **10-frame clean-coordinate joint drop** is slower (**21.116 versus 0 ms**); other after recoveries are no slower, not necessarily lower-error.
- Mean/P50/P95/P99 elapsed and measured CPU costs remain much higher across configurations/scenarios. Some after P95 values exceed the 2-ms soft correction allowance, despite default clean P95 below it in this run. This standalone entry is not certified as a complete correction plugin.
- Refiner output coverage remains lower on rig, with differing eligible angle transitions. Neither fewer samples nor a null metric is an improvement.

The rig-only distance bounds run without skipping as a node:test TODO for **KNOWN GAP `hand-refiner-quality-gap`**, while replay, finite metrics and coverage remain hard assertions and touch remains a normal test; **40/40 new all-palm coupling cases** and the prior multi-step shrink regressions pass. **26/26 offline benchmark/metric tests**, strict production type-check and name checks pass. This remains a published quality gap, not green accuracy acceptance. No display smoothing/prediction, production ingress, gestures, provider labels/ABI or SDK defaults changed; separately queued solver-status/recovery-threshold/re-anchor follow-ups remain separate.
