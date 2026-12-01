# Gate-only correction: measured results

**Clean provider geometry is preserved exactly, and plain gate + SDK reproduces today's SDK exactly. The complete fault and cost targets do not pass.** Three-frame positive-score faults can satisfy the inherited persistent-release rule; retaining their raw coordinates then produces larger errors than the length-replacing stabilizer. This is an opt-in experiment, not a replacement for defaults.

## Method and reproduction

Numerical kernel/adapters: `a926306` on the approved gate-only branch, based on the merged bone-stabilizer experiment. Source-topology precomputation preserves the complete six-column quality JSON exactly against the preceding implementation. Fixture files are unchanged:

- Rig: 5615 frames, SHA-256 `15e81689288ba89298778f2a907357b3afd0bcef81d7b1a117bfd6a0710c7cec`.
- Touch: 203 frames, SHA-256 `22c2975ef3dc99fb39b2132707ba9a850240a509b41b2d9e7a772b3293230243`.

Node 24.21.0, Windows x64, 24 logical CPUs; seed 12345, display lead 30 ms, existing thirteen independent fault schedules. Every column receives identical untouched input and independent state. Capture distances sample at zero lead; display distances use 30-ms-lead provider interpolation. These are provider-reference distances, not physical accuracy or time latency. Recovery requires three consecutive samples within 2 mm of the same column's clean output. For the one-interval comparison, use the actual first post-clear capture interval, not a nominal 60-Hz interval. Missing output is never zero error. See [metric definitions](hand-stability-bench.md) and [kernel/detection semantics](hand-joint-gate.md).

Create an external evidence folder and run:

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-joint-gate-variants.ts --json ../gate-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --variants packages/sdk/test/hand-joint-gate-variants.ts --json ../gate-evidence/cost.json
```

For the same-run six-column comparator used below, create a trusted external `comparison.mjs` with this content, then pass its path to both commands' `--variants` option:

```js
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const load = (name) => import(pathToFileURL(resolve(`packages/sdk/test/${name}.ts`)).href);
const gate = await load('hand-joint-gate-variants');
const bone = await load('hand-bone-stabilizer-variants');
export const variants = [...gate.variants, ...bone.variants];
```

This explicit local benchmark module is not plugin activation. Run from the checkout root; no host, server, device, model or private repository is used.

## Clean audit and sequence 4802

| Recording | Available/input hand-frames | Exact observed/input joint-frames | Gated eligible joint-frames | Unavailable/unclassified |
| --- | ---: | ---: | ---: | ---: |
| Rig | 3403/3403 | 71463/71463 | 0/71463 (0%) | 0/0 |
| Touch | 81/81 | 1701/1701 | 0/1701 (0%) | 0/0 |

**Every gated event on the clean rig recording: none.** Its complete per-joint event list is empty, with no excluded positive-score frames or hidden missing output. Both new columns report this same capture-stage audit. Source sequence **4802** is recording frame index **2704**, capture **13433172.1127 ms**, hand 0; it is not replay invocation 4802. Ring joints 13/14/15/16 are all admitted with reason `observed` and bit-identical coordinates at sequences 4800, 4802 and 4804. At 4802 their raw frame-to-frame displacements are **8.992/9.908/14.484/28.358 mm**. The previously noted real ring motion is **not damped by this gate**. This checks the public rig fixture, not a private replay implementation.

No learned reference is needed for detection: the existing shared gate compares raw points with palm-transported prior raw points and chain-neighbour motion. The gate-only policy omits anatomical-range admission and reconstruction-direction dependencies. Supported descendants beside held ancestors remain exact provider points. Kernel tests include signed zero, arbitrary unsupported/nonfinite coordinates, persistent recovery, palm-local transport, independent expiry, stale captures and identity/generation resets.

## Clean quality

Distances and jitter mm; cost ms/input-hand/frame. Raw cost is a no-op, not acquisition cost.

| Recording / variant | Capture all RMS/P95 | Capture still RMS/P95 | Jitter | Display RMS/P95 | Jumps/eligible | Aperture P95/max | Cost mean/P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / raw | 0.000/0.000 | 0.000/0.000 | 0.478 | 6.183/14.691 | 4/50940 | 0.000/0.000 | 0.000/0.000 |
| rig / SDK | 2.242/4.242 | 1.006/1.831 | 0.291 | 4.502/8.968 | 18/50927 | 4.643/14.723 | 0.010/0.013 |
| rig / gate | 0.000/0.000 | 0.000/0.000 | 0.478 | 6.183/14.691 | 4/50940 | 0.000/0.000 | 0.031/0.041 |
| rig / gate + SDK | 2.242/4.242 | 1.006/1.831 | 0.291 | 4.502/8.968 | 18/50927 | 4.643/14.723 | 0.099/0.151 |
| rig / stabilizer | 6.455/15.858 | 7.650/18.615 | 0.584 | 7.723/15.173 | 3/50940 | 12.480/29.870 | 0.389/0.911 |
| rig / stabilizer + SDK | 6.770/16.054 | 7.709/18.648 | 0.314 | 6.559/11.882 | 21/50927 | 12.789/32.492 | 0.411/1.141 |
| touch / raw | 0.000/0.000 | 0.000/0.000 | 1.332 | 1.730/3.362 | 0/1200 | 0.000/0.000 | 0.000/0.000 |
| touch / SDK | 1.683/3.133 | 1.337/2.535 | 0.561 | 2.068/4.158 | 0/1200 | 2.373/3.490 | 0.010/0.011 |
| touch / gate | 0.000/0.000 | 0.000/0.000 | 1.332 | 1.730/3.362 | 0/1200 | 0.000/0.000 | 0.048/0.052 |
| touch / gate + SDK | 1.683/3.133 | 1.337/2.535 | 0.561 | 2.068/4.158 | 0/1200 | 2.373/3.490 | 0.056/0.057 |
| touch / stabilizer | 1.597/2.813 | 1.714/3.010 | 1.449 | 2.312/4.402 | 0/1200 | 5.479/6.386 | 0.165/0.247 |
| touch / stabilizer + SDK | 2.223/4.043 | 2.064/3.583 | 0.537 | 2.367/4.092 | 0/1200 | 5.173/5.558 | 0.199/0.378 |

The complete clean SDK-composed output arrays equal SDK arrays, not merely rounded aggregates. Therefore every capture joint group's all/still RMS/P95, display error, jitter, thumb/index/midpoint errors, angle magnitudes/excess and ordinary per-bone CV are identical to SDK. Standalone equals raw, including naturally varying bone lengths. No exact-length claim is made. Matched-angle denominators are 50927 rig / 1200 touch; rig standalone has 4 matched jumps versus SDK's 18, composed exactly 18. Full original denominators remain above.

All/still capture comparisons are **71463/21609 rig** and **1701/399 touch**, with no missing comparisons; still jitter has **1029/19** eligible triples, display has **3389/79** comparisons, and pinch has **3403/81** original-supported pairs. Standalone aperture error is exactly zero; composed aperture P95 differs from SDK by exactly zero, meeting the +0.5-mm target without fixing finger lengths.

## Every injected fault

Cells: affected-joint clean-reference peak **mm / recovery ms**. All thirteen schedules per recording are eligible and recovered within 500 ms in every column; none skipped, censored or unrecovered. Recovery is same-column fault excess, not physical tracking recovery.

| Rig fault | SDK | Gate | Gate + SDK | Stabilizer | Stabilizer + SDK |
| --- | ---: | ---: | ---: | ---: | ---: |
| fingertip 1f | 127.102/66.673 | 2.709/0.000 | 3.763/0.000 | 4.487/0.000 | 5.228/0.000 |
| fingertip 2f | 126.930/33.246 | 12.840/0.000 | 10.303/0.000 | 17.806/0.000 | 15.441/0.000 |
| fingertip 3f | 130.441/50.396 | 80.223/33.258 | 130.197/83.556 | 42.904/33.258 | 61.515/83.556 |
| joint-drop 1f | 3.469/0.000 | 1.747/0.000 | 2.329/0.000 | 1.747/0.000 | 2.329/0.000 |
| joint-drop 3f | 1.249/0.000 | 4.102/0.000 | 2.340/0.000 | 8.858/0.000 | 7.639/0.000 |
| joint-drop 10f | 4.766/0.000 | 11.358/0.000 | 12.074/0.000 | 9.988/0.000 | 8.714/0.000 |
| zero-score garbage 1f | 3620.530/45.851 | 1.601/0.000 | 2.179/0.000 | 1.601/0.000 | 2.179/0.000 |
| zero-score garbage 3f | 3621.902/116.684 | 3.483/0.000 | 4.081/0.000 | 1.232/0.000 | 2.696/0.000 |
| zero-score garbage 10f | 3605.573/17.976 | 3.074/0.000 | 2.938/0.000 | 7.308/0.000 | 8.586/0.000 |
| whole-finger 1f | 127.244/83.511 | 1.216/0.000 | 1.926/0.000 | 2.926/0.000 | 2.908/0.000 |
| whole-finger 2f | 131.734/66.716 | 2.215/0.000 | 2.970/0.000 | 3.893/0.000 | 4.342/0.000 |
| whole-finger 3f | 132.037/150.359 | 75.499/33.324 | 132.307/183.754 | 75.559/33.324 | 132.507/183.754 |
| whole-hand 1f | 130.315/138.042 | 82.324/0.000 | 130.315/138.042 | 93.024/0.000 | 139.162/138.042 |

| Touch fault | SDK | Gate | Gate + SDK | Stabilizer | Stabilizer + SDK |
| --- | ---: | ---: | ---: | ---: | ---: |
| fingertip 1f | 119.960/58.270 | 10.963/0.000 | 8.927/0.000 | 9.868/0.000 | 8.182/0.000 |
| fingertip 2f | 129.374/49.830 | 5.715/0.000 | 5.180/0.000 | 5.830/0.000 | 5.781/0.000 |
| fingertip 3f | 129.585/50.164 | 79.165/33.307 | 129.794/83.510 | 22.633/33.307 | 32.826/100.089 |
| joint-drop 1f | 4.668/0.000 | 5.254/0.000 | 5.067/0.000 | 5.254/0.000 | 5.067/0.000 |
| joint-drop 3f | 1.333/0.000 | 2.701/0.000 | 1.596/0.000 | 3.140/0.000 | 2.313/0.000 |
| joint-drop 10f | 3.835/0.000 | 13.194/0.000 | 14.848/33.514 | 10.036/0.000 | 11.191/16.945 |
| zero-score garbage 1f | 3618.056/50.203 | 2.984/0.000 | 4.312/0.000 | 2.984/0.000 | 4.312/0.000 |
| zero-score garbage 3f | 3321.392/142.408 | 1.942/0.000 | 1.111/0.000 | 2.354/0.000 | 1.783/0.000 |
| zero-score garbage 10f | 3610.101/58.119 | 11.800/0.000 | 13.389/33.165 | 9.482/0.000 | 10.512/0.000 |
| whole-finger 1f | 128.387/108.860 | 2.941/0.000 | 3.614/0.000 | 3.924/0.000 | 4.164/0.000 |
| whole-finger 2f | 131.975/100.070 | 10.216/0.000 | 10.105/0.000 | 10.629/0.000 | 10.290/0.000 |
| whole-finger 3f | 133.236/92.226 | 79.589/42.359 | 131.077/109.083 | 80.990/42.359 | 131.589/92.226 |
| whole-hand 1f | 131.012/125.759 | 81.900/0.000 | 131.012/125.759 | 81.926/0.000 | 131.033/125.759 |

### Fault verdict details

- One/two-frame fingertip faults are dramatically below SDK and within stabilizer +2 mm. Three-frame candidates can pass the inherited three-observation/30-ms persistent-recovery rule. All columns then follow the candidate; fixed-length reconstruction happened to reduce its displacement in the old stabilizer. This gate intentionally does not do that reconstruction.
- Consequently **tip peak targets fail** on both recordings and both new columns: neither halves the family's maximum SDK peak or stays within stabilizer +2 mm. Touch composed 3f is slightly worse than SDK (129.794 versus 129.585 mm).
- Garbage family maximum is **3.483/11.800 mm** standalone and **4.081/13.389 mm** composed (rig/touch), versus SDK **3621.902/3618.056 mm**. Every garbage peak beats SDK and each family maximum falls by over 99%. The strict per-schedule stabilizer +2-mm margin nevertheless fails rig standalone 3f (3.483 versus 1.232), touch standalone 10f (11.800 versus 9.482) and touch composed 10f (13.389 versus 10.512).
- Tip maximum recovery is **33.258/33.307 ms** standalone and **83.556/83.510 ms** composed. Only rig standalone meets both 50 ms and half the SDK family maximum. Garbage family recovery is **0/0 ms** standalone, **0/33.165 ms** composed; all meet the family 50-ms/half-SDK target, but touch composed 10f exceeds stabilizer recovery +one capture interval.
- Every 10f clean-coordinate drop misses peak SDK +5 mm in both new columns on both recordings; composed also exceeds stabilizer +2 mm on rig, and both new columns do so on touch. Touch composed 10f drop recovers in 33.514 ms versus SDK 0 ms, exceeding one capture interval.
- Whole-finger peaks are within the declared SDK +5-mm and stabilizer +2-mm margins. Composed rig 3f recovery 183.754 ms exceeds SDK 150.359 ms +one interval. Touch composed 3f adds 16.857 ms to SDK/stabilizer 92.226 ms, within that schedule's actual 25.547-ms first post-clear interval. Composed 3f tip recovery exceeds SDK +one interval on both recordings.
- Coherent whole-hand translation is deliberately **not gated**. Standalone has zero new rejections and the exact injected vector follows the raw coordinates; subtraction residual is numerical precision only. Composed fault response equals SDK on the identical shifted input. The large clean-reference peak here is expected motion, not proof of isolated-gating failure.

## Runtime cost

Independent full-stream warm-up precedes every configuration/scenario. Timing includes correction, next-state/provenance/evidence/output assembly and optional SDK push/sample. It excludes parsing, input cloning, fault injection, metric collection and checked-contract validation. It includes runtime allocation/GC and scheduling effects; not a hard real-time guarantee or live-plugin budget measurement. Source topology is precomputed once rather than rebuilding 21 adjacency lists every frame; the full quality report remains byte-equivalent after JSON serialization.

P95 milliseconds/input-hand/frame; **every cell at or above 0.100 fails**, including whole-stream rather than only injected-interval timing:

| Stream | Rig gate | Rig gate + SDK | Touch gate | Touch gate + SDK |
| --- | ---: | ---: | ---: | ---: |
| clean | 0.041 | 0.151 | 0.052 | 0.057 |
| fingertip 1f | 0.073 | 0.152 | 0.054 | 0.062 |
| fingertip 2f | 0.131 | 0.151 | 0.060 | 0.066 |
| fingertip 3f | 0.130 | 0.206 | 0.052 | 0.062 |
| joint-drop 1f | 0.130 | 0.152 | 0.052 | 0.063 |
| joint-drop 3f | 0.166 | 0.180 | 0.051 | 0.081 |
| joint-drop 10f | 0.292 | 0.220 | 0.047 | 0.119 |
| garbage 1f | 0.200 | 0.191 | 0.051 | 0.147 |
| garbage 3f | 0.195 | 0.156 | 0.053 | 0.096 |
| garbage 10f | 0.125 | 0.166 | 0.050 | 0.131 |
| whole-finger 1f | 0.118 | 0.151 | 0.102 | 0.075 |
| whole-finger 2f | 0.128 | 0.160 | 0.126 | 0.063 |
| whole-finger 3f | 0.131 | 0.246 | 0.104 | 0.147 |
| whole-hand 1f | 0.131 | 0.233 | 0.048 | 0.066 |

Cost therefore fails **12/14 rig gate, 14/14 rig composed, 3/14 touch gate, 4/14 touch composed** streams in this run. An earlier unoptimized run also failed the complete target; passing a few clean P95 cells is not complete cost acceptance. Timing variability is substantial, and lower cost than the old stabilizer does not establish a sub-0.1-ms guarantee.

## Predeclared target summary

Targets are the approved design's, not relaxed from measured output. Quality margins are composed RMS +0.1 mm, P95 +0.25 mm, jitter +0.01 mm, matched angle count/rate no higher; aperture P95 +0.5 mm. All original denominators remain visible.

| Target | Rig gate | Rig gate + SDK | Touch gate | Touch gate + SDK |
| --- | --- | --- | --- | --- |
| 1: Exact admitted points, scores and small clean gate fraction | PASS | PASS at capture stage | PASS | PASS at capture stage |
| 2: Composed capture/still/display distance, jitter and angle jumps | not a standalone target | PASS, identical SDK output | not a standalone target | PASS, identical SDK output |
| 3: Aperture P95 within SDK +0.5 mm | PASS | PASS | PASS | PASS |
| 4: Complete fault peak/recovery target | FAIL | FAIL | FAIL | FAIL |
| 5: P95 below 0.1 ms on every stream | FAIL | FAIL | FAIL | FAIL |
| Each tip peak better than SDK | PASS | PASS | PASS | FAIL, 3f |
| Tip family peak at most half SDK and stabilizer +2 mm | FAIL | FAIL | FAIL | FAIL |
| Garbage peaks better than SDK and family maximum halved | PASS | PASS | PASS | PASS |
| Every garbage peak within stabilizer +2 mm | FAIL, 3f | PASS | FAIL, 10f | FAIL, 10f |
| Tip family recovery at most 50 ms and half SDK | PASS | FAIL | FAIL | FAIL |
| Garbage family recovery at most 50 ms and half SDK | PASS | PASS | PASS | PASS |
| Every recovery within SDK and stabilizer +one interval | PASS | FAIL | PASS | FAIL |
| Every schedule recovered within 500 ms | PASS | PASS | PASS | PASS |
| Clean-coordinate drop peak margins | FAIL, 10f | FAIL, 10f | FAIL, 10f | FAIL, 10f |
| Whole-finger peak/recovery margins | PASS | FAIL, recovery | PASS | PASS |
| Coherent whole-hand motion followed without local rejection | PASS | PASS, same SDK response | PASS | PASS, same SDK response |

## Execution boundary and remaining gaps

The module declares **pre-filter** ownership: it supplies capture-only gating; SDK One Euro and prediction remain after it. Plain offline composition above does not include ingress-specific sample-time capture-length restoration. That operation belongs to the reviewed ingress hook, not this gate, and must not be presented as bit-identical SDK processing. At the delivery check the ingress PR 98 was still open and unmerged, so this change remains **self-contained and benchmark-only**. The checked capture adapters are supplied and tested, but lazy shared-hook registration, its module process/reset/dispose lifecycle mapping and live preset availability remain deferred until that hook reaches the default branch. The unmerged hook was neither copied nor recreated.

Remaining quality/cost failures are explicit experimental limitations, not missing switches to enable. Short robust holds cannot perfectly distinguish prolonged corruption from genuine persistent articulation. No learned lengths are applied to output to disguise those failures. Real-device accuracy, false-gesture rates, live callback budget distribution and private-replay behavior remain unmeasured; no defaults or fixture schedules were changed to pass the experiment.
