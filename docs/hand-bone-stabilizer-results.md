# Capture bone stabilizer: measured results

**This experiment does not meet its quality or cost acceptance targets and must not replace SDK defaults.** It contains unsupported garbage and fixes active finger segment lengths, but the rig's provider-reference bias, still jitter and pinch error remain too large. There is no live integration or complete correction plugin.

## Reproduction and method

Numerical implementation/adapters: `5c4be97789b01b9e418bf761d9673721995173d1`, based on merged PR 96 (`29e3c2fd09cde52c70c989bbfeeaff288dc4d212`). The shared scalar extraction preserves the refiner's original policy; exact before/after result **and state** comparison across both recordings passed for all **3477** refiner-domain hand-frames (seven historical out-of-domain scores excluded identically). Stabilizer preserves those positive historical scores and excludes none of the clean hand-frames.

Create an external output folder first:

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-bone-stabilizer-variants.ts --json ../stabilizer-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --variants packages/sdk/test/hand-bone-stabilizer-variants.ts --json ../stabilizer-evidence/cost.json
node --test packages/runtime/test/hand-calibration.test.ts packages/runtime/test/hand-bone-stabilizer.test.ts packages/runtime/test/hand-bone-gating.test.ts packages/runtime/test/hand-correction-contract.test.ts packages/sdk/test/hand-bone-stabilizer-variants.test.ts packages/sdk/test/provider-distances.test.ts packages/sdk/test/stability.test.ts packages/sdk/test/stability-faults.test.ts packages/sdk/test/stability-bench.test.ts
```

Measured on Node **24.21.0**, Windows x64, 24 logical CPUs. Seed **12345**, display lead **30 ms**, drops **1/3/10**; the four columns receive identical untouched input and the same thirteen independent injected schedules, with fresh state each run. Input files remain unchanged:

- Rig: **5615 frames**, SHA-256 `15e81689288ba89298778f2a907357b3afd0bcef81d7b1a117bfd6a0710c7cec`.
- Touch: **203 frames**, SHA-256 `22c2975ef3dc99fb39b2132707ba9a850240a509b41b2d9e7a772b3293230243`.

Capture distances compare all variants at the **same capture time, zero lead**, using original supported finite provider joints irrespective of corrected support. Display distances separately use the existing 30-ms-lead reference. Neither is physical truth or a latency measurement in milliseconds. Still jitter, twenty-edge CV, angle heuristic, fault peaks and three-consecutive-sample recovery retain [the existing benchmark definitions](hand-stability-bench.md). Missing output never counts as zero error.

Clean coverage is identical in every column: rig **3403 hand-frames**, **71463/71463** all and **21609/21609** still joint comparisons, **1029** jitter triples and **3389** display comparisons; touch **81**, **1701/1701**, **399/399**, **19** and **79**, respectively. Every clean stabilizer joint was admitted; no rejected/held clean sample or missing frame improves these results. Both recordings are right-labelled; bilateral synthetic tests are not measured left-device accuracy.

## Algorithm and actual boundaries

The opt-in pure kernel preserves the wrist and healthy roots exactly, gates raw evidence before learning, then reconstructs three segments per finger using gated measured directions and fixed active lengths. It neither fits a compact hand nor limits articulation. **Only fifteen segments are fixed**; the five wrist spokes, including the articulated thumb root, remain provider geometry to avoid palm distortion.

Raw-to-raw robust palm transport, neighbour isolation and bounded palm-local holds are independent of active lengths. A zero/nonfinite score or coordinate cannot enter learning or refresh support. A plausible persistent positive-score candidate can release a wrong hold after three observations spanning 30 ms; this also allows some three-frame injections through. Each joint retains its own original grace deadline. The capture wrist cannot be held: missing/rejected wrists and expired required history yield explicit unavailability.

Scalar windows, robust inliers, bounded length steps and shrink authorization are shared with the refiner, not copied. The stabilizer uses central median targets, provisional 2-mm/10% steps, mature 1-mm/5% steps, cooldowns and protected shrink. Every accepted event and refused update reason is in JSON. Provisional authorized targets retain their permission through maturity; they cannot restart the seed window forever or invent another score improvement for each continuation. No corrected length is calibration evidence.

Fixed roots, fixed replacement lengths and preserved measured directions **cannot also preserve fingertips**. The exact tip displacement is the sum of directed length changes, bounded by the sum of their magnitudes. Per-event additional tip change is at most 6 mm provisional / 3 mm mature; total displacement is not capped to those values. Under operational bounds, an entirely supported chain has a conservative 351-mm worst bound and output remains within 540 mm of wrist. For arbitrary unsupported raw garbage there is no finite displacement-to-raw bound. Actual clean maximum joint displacement is **42.203 mm rig / 9.809 mm touch** capture-only, which is already unacceptable for this experiment's pinch targets.

## Clean recording quality

Distances mm; CV percent; elapsed cost ms/input-hand/frame. The raw timing is a no-op, not acquisition cost.

| Recording / variant | Capture all RMS/P95 | Capture still RMS/P95 | Still jitter | Display RMS/P95 | 20-bone CV median/worst | Jumps/eligible | Cost mean/P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / raw | 0.000/0.000 | 0.000/0.000 | 0.478 | 6.183/14.691 | 7.431/19.763 | 4/50940 | 0.000/0.000 |
| rig / SDK | 2.242/4.242 | 1.006/1.831 | 0.291 | 4.502/8.968 | 7.728/19.677 | 18/50927 | 0.009/0.012 |
| rig / stabilizer | 6.455/15.858 | 7.650/18.615 | 0.584 | 7.723/15.173 | 2.946/15.406 | 3/50940 | 0.452/1.085 |
| rig / stabilizer + SDK | 6.770/16.054 | 7.709/18.648 | 0.314 | 6.559/11.882 | 3.642/15.629 | 21/50927 | 0.534/1.426 |
| touch / raw | 0.000/0.000 | 0.000/0.000 | 1.332 | 1.730/3.362 | 4.396/9.718 | 0/1200 | 0.000/0.000 |
| touch / SDK | 1.683/3.133 | 1.337/2.535 | 0.561 | 2.068/4.158 | 4.079/9.499 | 0/1200 | 0.022/0.064 |
| touch / stabilizer | 1.597/2.813 | 1.714/3.010 | 1.449 | 2.312/4.402 | 0.989/5.634 | 0/1200 | 0.351/0.685 |
| touch / stabilizer + SDK | 2.223/4.043 | 2.064/3.583 | 0.537 | 2.367/4.092 | 1.157/5.379 | 0/1200 | 0.426/0.587 |

### Joint-group capture error

All/still RMS, mm; full RMS/P95 per group remains in JSON. MCP excludes thumb; thumb includes joints 1..4. Exact roots eliminate the refiner's root bias, not the segment-length mismatch transferred to distal joints.

| Recording / group | SDK all/still | Stabilizer all/still | Composed all/still |
| --- | ---: | ---: | ---: |
| rig / wrist | 2.185/1.103 | 0.000/0.000 | 2.185/1.103 |
| rig / MCP | 2.032/0.845 | 0.000/0.000 | 2.032/0.845 |
| rig / thumb | 2.252/0.988 | 8.854/10.208 | 9.065/10.248 |
| rig / PIP | 2.138/1.023 | 6.065/7.480 | 6.369/7.555 |
| rig / DIP | 2.261/1.061 | 6.743/8.176 | 7.041/8.235 |
| rig / tips | 2.515/1.073 | 7.623/8.960 | 7.935/9.006 |
| touch / wrist | 2.660/2.321 | 0.000/0.000 | 2.660/2.321 |
| touch / MCP | 1.364/1.109 | 0.000/0.000 | 1.364/1.109 |
| touch / thumb | 2.332/1.753 | 2.830/3.147 | 3.503/3.462 |
| touch / PIP | 1.503/1.209 | 1.002/1.100 | 1.776/1.519 |
| touch / DIP | 1.315/1.091 | 1.489/1.557 | 1.872/1.749 |
| touch / tips | 1.351/1.038 | 1.473/1.376 | 1.838/1.562 |

### Exact segments, update events and angle coverage

Capture-only unchanged-per-bone-revision segment CV median/worst rounds to **0.000/0.000%** on both recordings; worst is below **2e-12%**, with maximum length residual **3.47e-17 m rig / 3.13e-17 m touch**. This includes available finite held geometry, not an assertion of fresh observation. Separate continuous tracks and each bone's own revision prevent another bone's update from hiding variation.

- Rig: **184** provisional hand-frames (including seven cold starts), **3219** fully mature; **499** per-bone events. Ordinary update-spanning fifteen-segment CV median/worst is **2.032/15.406%**. Uncorrected five-spoke CV is **6.588/12.080%**, exactly raw.
- Touch: **16** provisional (including one cold start), **65** mature; **47** per-bone events. Segment CV is **0.764/2.114%**; uncorrected spokes **5.234/5.634%**, exactly raw.
- Composed unchanged-revision segment CV is **0.626/5.376% rig**, **0.244/1.538% touch**; SDK XYZ filtering undoes exact lengths. Its ordinary per-track/per-segment CV is nevertheless no worse than the corresponding SDK bone on either recording.
- Matched angle eligibility intersects SDK and variant support. Rig capture-only has **3/50927** versus SDK **18/50927**; composed **21/50927**, a failure. Touch stays **0/1200**. Full original denominators remain in the main table. Rig jump max/excess is **48.266/24.997 degrees** standalone, **56.226/30.690** composed, versus SDK **59.661/25.393**: fewer jumps does not imply a better worst excess.

### Pinch geometry

Every original-supported finite thumb/index pair is scored, not frames selected by a corrected gesture flag: **3403 rig / 81 touch**. Distances mm. Aperture is absolute distance error, not gesture-event success.

| Recording / variant | Thumb RMS/P95 | Index RMS/P95 | Midpoint RMS/P95 | Aperture P95/max |
| --- | ---: | ---: | ---: | ---: |
| rig / SDK | 2.488/4.703 | 2.523/4.729 | 2.052/4.124 | 4.643/14.723 |
| rig / stabilizer | 12.550/22.201 | 5.132/9.050 | 7.947/13.722 | 12.480/29.870 |
| rig / composed | 12.689/22.186 | 5.548/9.457 | 8.101/13.792 | 12.789/32.492 |
| touch / SDK | 3.072/5.527 | 1.397/2.437 | 1.661/2.962 | 2.373/3.490 |
| touch / stabilizer | 5.159/8.916 | 1.596/2.748 | 2.823/4.731 | 5.479/6.386 |
| touch / composed | 5.756/8.815 | 1.916/3.148 | 3.201/4.979 | 5.173/5.558 |

All new columns fail the declared aperture P95 <=2 mm / max <=5 mm target; SDK itself does not satisfy every aperture limit either. Thumb/index/midpoint SDK-relative margins also fail (touch standalone index alone passes). Independent exact-length approach/reversal/stop traces at 30/60 Hz and irregular cadence have capture error below 1e-9 m, so introduce no synthetic capture lag, but do not excuse the recording failures or establish false-gesture rates.

## Every injected fault

Cells are **during-fault affected-joint clean-reference peak mm / recovery ms**. Recovery means three successive samples within 2 mm of that column's own clean output, measured from first healthy capture. Every column recovers all thirteen schedules per recording within 500 ms; none skipped, censored or unrecovered. JSON additionally retains all-joint and affected RMS/peaks, variant-relative excess during/after faults and whole fault-stream quality metrics. Scores/unsupported output cannot mask corrupt coordinates.

| Rig fault | SDK | Stabilizer | Composed |
| --- | ---: | ---: | ---: |
| fingertip 1f | 127.102/66.673 | 4.487/0.000 | 5.228/0.000 |
| fingertip 2f | 126.930/33.246 | 17.806/0.000 | 15.441/0.000 |
| fingertip 3f | 130.441/50.396 | 42.904/33.258 | 61.515/83.556 |
| joint-drop 1f | 3.469/0.000 | 1.747/0.000 | 2.329/0.000 |
| joint-drop 3f | 1.249/0.000 | 8.858/0.000 | 7.639/0.000 |
| joint-drop 10f | 4.766/0.000 | 9.988/0.000 | 8.714/0.000 |
| zero-score garbage 1f | 3620.530/45.851 | 1.601/0.000 | 2.179/0.000 |
| zero-score garbage 3f | 3621.902/116.684 | 1.232/0.000 | 2.696/0.000 |
| zero-score garbage 10f | 3605.573/17.976 | 7.308/0.000 | 8.586/0.000 |
| whole-finger 1f | 127.244/83.511 | 2.926/0.000 | 2.908/0.000 |
| whole-finger 2f | 131.734/66.716 | 3.893/0.000 | 4.342/0.000 |
| whole-finger 3f | 132.037/150.359 | 75.559/33.324 | 132.507/183.754 |
| whole-hand 1f | 130.315/138.042 | 93.024/0.000 | 139.162/138.042 |

| Touch fault | SDK | Stabilizer | Composed |
| --- | ---: | ---: | ---: |
| fingertip 1f | 119.960/58.270 | 9.868/0.000 | 8.182/0.000 |
| fingertip 2f | 129.374/49.830 | 5.830/0.000 | 5.781/0.000 |
| fingertip 3f | 129.585/50.164 | 22.633/33.307 | 32.826/100.089 |
| joint-drop 1f | 4.668/0.000 | 5.254/0.000 | 5.067/0.000 |
| joint-drop 3f | 1.333/0.000 | 3.140/0.000 | 2.313/0.000 |
| joint-drop 10f | 3.835/0.000 | 10.036/0.000 | 11.191/16.945 |
| zero-score garbage 1f | 3618.056/50.203 | 2.984/0.000 | 4.312/0.000 |
| zero-score garbage 3f | 3321.392/142.408 | 2.354/0.000 | 1.783/0.000 |
| zero-score garbage 10f | 3610.101/58.119 | 9.482/0.000 | 10.512/0.000 |
| whole-finger 1f | 128.387/108.860 | 3.924/0.000 | 4.164/0.000 |
| whole-finger 2f | 131.975/100.070 | 10.629/0.000 | 10.290/0.000 |
| whole-finger 3f | 133.236/92.226 | 80.990/42.359 | 131.589/92.226 |
| whole-hand 1f | 131.012/125.759 | 81.926/0.000 | 131.033/125.759 |

**Met:** every isolated-tip and garbage peak is below SDK; each family's maximum falls by at least 50%; garbage maximum is **7.308/9.482 mm** standalone and **8.586/10.512 mm** composed (rig/touch), versus SDK **3621.902/3618.056 mm**. Garbage recovery is zero in both new columns on both recordings. These bounds do not assert physical tracking accuracy.

**Not universally met:** three-frame plausible positive-score faults can satisfy persistent-candidate release. Standalone fingertip recovery **33.258 ms** meets rig's half-SDK limit **33.336 ms**, but touch **33.307 ms** misses its **29.135 ms** limit. Composed three-frame tip recovery **83.556/100.089 ms** fails both half-SDK/50-ms limits and exceeds SDK by more than one capture interval. Rig composed whole-finger 3f recovery **183.754 ms** similarly exceeds SDK **150.359 ms** plus one interval. Clean-coordinate drops exceed SDK +5 mm for rig standalone 3f/10f, rig composed 3f, and touch both columns 10f. All standalone whole-finger peak/recovery targets pass; touch composed whole-finger targets pass.

Whole-hand motion is intentionally followed, not rejected. Subtracting the exact injected 80-mm vector from capture-only output's deviation from its own clean output leaves at most **6.1e-17 m**, with no missing joint or isolated rejection. The larger clean-reference peaks above include the reference/display difference and ordinary calibration bias. SDK composition intentionally introduces its usual filtering response and is not required to pass that capture-only equivariance limit.

## Cost and limitations

Independent full-stream warm-up precedes every measured configuration/scenario. Timing includes callback, next-state/evidence/output assembly and optional SDK push/sample; excludes parsing, pregeneration, input cloning, fault injection, metric collection and capture-contract validation. CPU includes loop/GC/runtime effects; this is neither a hard real-time guarantee nor plugin-budget validation. No server, app, device or model starts. Timing variability and allocations matter, especially on the small touch fixture.

| Recording / variant | Mean | P50 | P95 | P99 | Process CPU mean |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 0.009 | 0.008 | 0.012 | 0.020 | 0.014 |
| rig / stabilizer | 0.452 | 0.313 | 1.085 | 1.497 | 0.482 |
| rig / composed | 0.534 | 0.349 | 1.426 | 1.969 | 0.523 |
| touch / SDK | 0.022 | 0.017 | 0.064 | 0.095 | 0.000 |
| touch / stabilizer | 0.351 | 0.300 | 0.685 | 1.987 | 0.395 |
| touch / composed | 0.426 | 0.480 | 0.587 | 0.957 | 0.580 |

Actual hand-state phase mean/P95, ms; phase counts distinguish cold from provisional and every-bone mature, rather than calling a >500-ms source window calibrated:

| Recording / variant | Cold calls; mean/P95 | Provisional calls; mean/P95 | Mature calls; mean/P95 |
| --- | ---: | ---: | ---: |
| rig / stabilizer | 7; 0.161/0.497 | 177; 0.232/0.479 | 3219; 0.465/1.096 |
| rig / composed | 7; 0.116/0.164 | 177; 0.283/0.733 | 3219; 0.548/1.440 |
| touch / stabilizer | 1; 0.067/0.067 | 15; 0.121/0.169 | 65; 0.408/0.756 |
| touch / composed | 1; 0.276/0.276 | 15; 0.511/0.727 | 65; 0.409/0.585 |

Every clean/injected scenario misses the standalone mean <=0.03 ms / P95 <0.1 ms target or the composed SDK +0.03/+0.1-ms allowances: **14/14 failures per new column per recording**. Across those streams, largest mean/P95 is **0.569/1.374 ms rig**, **0.509/0.920 ms touch** standalone, and **0.618/1.460**, **0.587/0.944** composed. Bounded math is not evidence that immutable scalar-window and robust-transport processing is cheap enough. No performance threshold was relaxed.

## Predeclared targets: explicit verdict

Targets are those in the approved design, not retroactively chosen from results. Distance means RMS <=SDK+0.5 mm and P95 <=SDK+1 mm on all/still data **and every joint group**; jitter allows only 0.01-mm numerical tolerance. The original twenty-bone report remains intact.

| Target | Rig standalone | Rig composed | Touch standalone | Touch composed |
| --- | --- | --- | --- | --- |
| Capture distance, including every group | FAIL | FAIL | FAIL (thumb) | FAIL |
| Still jitter no worse than SDK | FAIL | FAIL | FAIL | PASS |
| Composed display RMS/P95 margins | not applicable | FAIL | not applicable | PASS |
| Unchanged-revision exact fifteen segments | PASS | capture-stage only | PASS | capture-stage only |
| Composed per-bone CV no worse than SDK | not applicable | PASS | not applicable | PASS |
| Matched angle jump count/rate no higher | PASS | FAIL | PASS | PASS |
| Isolated-tip/garbage peaks and >=50% maximum reduction | PASS | PASS | PASS | PASS |
| Garbage recovery <=50 ms and half SDK maximum | PASS | PASS | PASS | PASS |
| Tip recovery <=50 ms and half SDK maximum | PASS | FAIL | FAIL | FAIL |
| Every fault recovered within 500 ms | PASS | PASS | PASS | PASS |
| No individual recovery >SDK+one interval | PASS | FAIL | PASS | FAIL |
| Clean-coordinate drop peak/recovery margins | FAIL | FAIL | FAIL | FAIL |
| Whole-finger peak/recovery margins | PASS | FAIL | PASS | PASS |
| Capture-only coherent-motion equivariance | PASS | not applicable | PASS | not applicable |
| Full clean coverage, no substituted output | PASS | PASS | PASS | PASS |
| Aperture and thumb/index/midpoint margins | FAIL | FAIL | FAIL | FAIL |
| Known-geometry synthetic capture lag bound | PASS | not a kernel test | PASS | not a kernel test |
| Mean/P95 cost allowances | FAIL | FAIL | FAIL | FAIL |

Rig distance failures affect overall, thumb, PIP, DIP and tips in both all/still sets for both new columns; wrist/MCP pass. Touch standalone overall and other group margins pass, but thumb has a failing bound. Touch composed fails all/overall, all/thumb, all/DIP and still/overall, still/thumb, still/DIP, still/tips. Both new columns preserve input and have exact standalone active segments, but neither achieves the complete experiment acceptance.

## Validation and disposition

- Final focused kernel/contract/shared-scalar/adapter/stability set: **50/50 pass**.
- Shared extraction's focused refiner calibration/recovery/palm regressions: **52/52 pass**, including shared helper tests; exact dual-recording parity additionally covers 3477 hand-frames.
- Production strict `pnpm check:types`: passes after frozen, hook-disabled dependency repair; focused strict runtime/benchmark source check also passes.
- OpenSpec strict validation passes. No full local test suite was run.

Remaining gaps are **experimental quality and cost failures**, not missing live switches to turn on. Foreshortening protection can retain a wrong length; central fixed lengths still disagree with moving provider geometry; direction-preserving correction transfers that disagreement to fingertips. Raw scores are not view-angle truth. False-gesture rates, live failure fallback, temporal ownership, display prediction and real-device/mesh-fit quality remain unmeasured follow-up work. Any new algorithm, smoothing or promotion requires a new reviewed decision rather than relaxing these bounds. SDK defaults and live input remain unchanged.
