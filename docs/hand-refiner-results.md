# Capture refiner hardening: measured results

The standalone refiner is still opt-in mathematics, **not an activated correction plugin**. These results do not justify replacing today's SDK defaults: recovery and rig stillness improve relative to the original refiner, but provider-reference error and still jitter remain substantially worse than SDK. Fixed lengths are not independent tracking-accuracy evidence.

## Reproduction and method

```sh
node packages/sdk/test/stability-bench.ts --variants packages/sdk/test/hand-refiner-variants.ts --json ../refiner-evidence/quality.json
node packages/sdk/test/hand-refiner-cost.ts --json ../refiner-evidence/cost.json
node packages/runtime/test/hand-refiner-bench.ts --frames=600
node --test packages/runtime/test/hand-refiner-hardening.test.ts packages/sdk/test/hand-refiner-variants.test.ts
```

Create the external output folder first. The first two commands use only the hardened columns plus unchanged built-ins. For a before comparison, extract `packages/runtime/src/hand-refiner.ts` and `hand-refiner-math.ts` from revision `5dade3cecc8a45687a2fe6dd8792e6c7cea4d79a` into an external folder, preserving their relative filenames. In a trusted local variant module import that kernel and this change's `makeRefinerVariant`, pass the original kernel as its fourth argument and use `{graceMs:250}`; export original capture-only and SDK-composed descriptors followed by the hardened `variants`. Set the original descriptor's configuration to its actual defaults (limits/shapeConsistency/temporalPrior true, 8 mm Huber, six iterations per finger), not hardened noise/budget metadata. Both CLIs accept `--variants PATH`. No historical implementation is vendored into the project.

Measured before is the exact merged PR 91 revision above. After is hardening commit `1929a4b` with the test adapters in this change. Machine: Node **24.21.0**, Windows x64 development machine, 24 logical CPUs. Seed **12345**, lead **30 ms**, drop lengths **1/3/10**; every column receives the same untouched fixture and exact independent injected schedule.

- Rig: **5615 frames**, SHA-256 `15e81689288ba89298778f2a907357b3afd0bcef81d7b1a117bfd6a0710c7cec`.
- Touch: **203 frames**, SHA-256 `22c2975ef3dc99fb39b2132707ba9a850240a509b41b2d9e7a772b3293230243`.
- Rig has **3403 input hand-frames**. Seven have scores outside the refiner's strict 0..1 domain; three more have no usable refiner output. Both before/after omit those ten, never clamp scores or substitute raw/expired poses. Raw/SDK retain their original admission rules. Refiner has 1026 still triples and 3379 display comparisons versus SDK's 1029/3389. Touch has 81 hand-frames, no refiner omissions, 19 still triples and 79 display comparisons for every column.
- Joint support masks stay separate from original provider scores. Corrected or held coordinates are not automatically called observed. Missing output breaks recovery streaks and is not scored as a successful zero error.
- Definitions remain those of [the stability benchmark](hand-stability-bench.md): display-reference lag is **distance error, not latency in milliseconds**, and reference is provider output, not physical ground truth. Bone CV uses separate continuous tracks; a one-time accepted anatomy calibration may change active lengths within a track. Exact bones apply per active anatomy, not across calibration or later independent SDK XYZ filtering.

## Clean recording quality and elapsed cost

Distances: mm. Bone CV: percent. Cost: ms per input hand/frame. Fixed = normalized Huber with constant 4 mm noise / knee 2 (original 8 mm knee); adaptive = bounded causal per-joint scale 4..12 mm. No continuity = adaptive with articulation continuity disabled. All other options are defaults, including grace 250 ms and hard limits on.

| Recording / variant | Still RMS | Display RMS / P95 | Bone CV median / worst | Jumps / eligible | Cost mean / P95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / raw | 0.478 | 6.183 / 14.691 | 7.431 / 19.763 | 4 / 50940 | 0.000 / 0.000 |
| rig / SDK | 0.291 | 4.502 / 8.968 | 7.728 / 19.677 | 18 / 50927 | 0.007 / 0.008 |
| rig / before | 2.941 | 22.135 / 36.958 | 0.000 / 16.546 | 30 / 48620 | 0.246 / 0.433 |
| rig / before + SDK | 3.550 | 21.667 / 36.343 | 1.223 / 16.550 | 59 / 48620 | 0.472 / 0.878 |
| rig / after fixed | 1.480 | 22.019 / 36.848 | 0.000 / 16.546 | 30 / 48698 | 0.688 / 1.330 |
| rig / after adaptive | 1.480 | 22.019 / 36.848 | 0.000 / 16.546 | 30 / 48698 | 0.667 / 1.275 |
| rig / no continuity | 1.555 | 21.936 / 36.779 | 0.000 / 16.546 | 20 / 48702 | 0.744 / 1.537 |
| rig / after fixed + SDK | 1.799 | 21.536 / 36.264 | 1.241 / 16.550 | 59 / 48698 | 0.662 / 1.194 |
| rig / after adaptive + SDK | 1.799 | 21.536 / 36.264 | 1.241 / 16.550 | 59 / 48698 | 0.685 / 1.354 |
| touch / raw | 1.332 | 1.730 / 3.362 | 4.396 / 9.718 | 0 / 1200 | 0.000 / 0.000 |
| touch / SDK | 0.561 | 2.068 / 4.158 | 4.079 / 9.499 | 0 / 1200 | 0.009 / 0.011 |
| touch / before | 3.057 | 30.587 / 36.565 | 0.000 / 0.000 | 0 / 1200 | 0.470 / 0.793 |
| touch / before + SDK | 3.516 | 30.742 / 36.108 | 0.680 / 1.858 | 0 / 1200 | 0.450 / 0.818 |
| touch / after fixed | 3.057 | 30.587 / 36.565 | 0.000 / 0.000 | 0 / 1200 | 0.588 / 0.856 |
| touch / after adaptive | 3.057 | 30.587 / 36.565 | 0.000 / 0.000 | 0 / 1200 | 0.659 / 0.721 |
| touch / no continuity | 3.116 | 30.587 / 36.558 | 0.000 / 0.000 | 0 / 1200 | 0.789 / 1.427 |
| touch / after fixed + SDK | 3.516 | 30.742 / 36.108 | 0.680 / 1.858 | 0 / 1200 | 0.602 / 0.653 |
| touch / after adaptive + SDK | 3.516 | 30.742 / 36.108 | 0.680 / 1.858 | 0 / 1200 | 0.706 / 0.775 |

Adaptive versus fixed has **no meaningful measured quality difference** on these fixtures; the unequal-noise module test, not these recordings, demonstrates differentiated scale estimates. Removing continuity slightly improves rig display error/jump count but worsens stillness. No typical-pose penalty or tighter angle limits were added to manufacture fixed bones.

## Every injected fault: recovery time

Recovery ms uses three successive affected-joint deviations <=2 mm from that variant's clean output within 500 ms after the first healthy capture. Every one of the 13 schedules per file was eligible; **all nine columns recovered all 13**. No skipped, censored or unrecovered result. Raw recovery is 0 for every schedule and is omitted from the table; it still displays the corrupt coordinates during injection.

| Recording / fault | SDK | Before | After fixed | After adaptive | After adaptive + SDK |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / fingertip 1f | 66.673 | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / fingertip 2f | 33.246 | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / fingertip 3f | 50.396 | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / joint-drop 1f | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / joint-drop 3f | 0.000 | 0.000 | 49.811 | 49.811 | 0.000 |
| rig / joint-drop 10f | 0.000 | 21.116 | 0.000 | 0.000 | 0.000 |
| rig / zero-score garbage 1f | 45.851 | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / zero-score garbage 3f | 116.684 | 300.580 | 54.301 | 54.301 | 66.800 |
| rig / zero-score garbage 10f | 17.976 | 0.000 | 0.000 | 0.000 | 0.000 |
| rig / whole-finger 1f | 83.511 | 33.308 | 33.308 | 33.308 | 100.268 |
| rig / whole-finger 2f | 66.716 | 66.716 | 66.716 | 66.716 | 83.741 |
| rig / whole-finger 3f | 150.359 | 87.898 | 87.898 | 87.898 | 200.516 |
| rig / whole-hand 1f | 138.042 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / fingertip 1f | 58.270 | 16.640 | 16.640 | 16.640 | 16.640 |
| touch / fingertip 2f | 49.830 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / fingertip 3f | 50.164 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / joint-drop 1f | 0.000 | 0.000 | 0.000 | 0.000 | 42.019 |
| touch / joint-drop 3f | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / joint-drop 10f | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / zero-score garbage 1f | 50.203 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / zero-score garbage 3f | 142.408 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / zero-score garbage 10f | 58.119 | 0.000 | 0.000 | 0.000 | 0.000 |
| touch / whole-finger 1f | 108.860 | 33.468 | 33.468 | 33.468 | 92.299 |
| touch / whole-finger 2f | 100.070 | 16.560 | 16.560 | 16.560 | 66.724 |
| touch / whole-finger 3f | 92.226 | 42.359 | 42.359 | 42.359 | 92.226 |
| touch / whole-hand 1f | 125.759 | 0.000 | 0.000 | 0.000 | 125.759 |

Worst capture-only recovery improves **300.580 → 87.898 ms** in rig; touch stays **42.359 ms** (SDK worsts 150.359/142.408 ms). This is not a universal win: rig clean-coordinate 3-frame loss changes **0 → 49.811 ms**, and adding today's SDK can extend after-refiner recovery to 200.516 ms. Coherent whole-hand injected motion is followed, not magically rejected; after-refiner during-fault peak excess reaches 74.981 mm rig / 80.000 mm touch. Largest affected-joint clean-reference error across faults is 97.979/89.191 mm after, versus SDK 3621.902/3618.056 mm; model mismatch remains in the refiner values.

## Quality and runtime across injected streams

Ranges below span 13 independent whole-stream replays, each with one injected interval. They are not isolated corrupt-interval jitter metrics. JSON additionally retains every per-scenario metric, eligible/support counts, jump P95/max, per-bone values and during/after affected/all-joint errors. Fixed and adaptive match at shown precision on both files.

| Recording / variant | Jitter RMS range mm | Display RMS range mm | Median / worst bone CV range % | Jump count range | Mean cost range / largest P95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 0.291–0.292 | 4.502–5.401 | 7.728–7.843 / 19.677–243.212 | 18–21 | 0.006–0.010 / 0.014 |
| rig / before | 2.940–2.946 | 22.121–22.288 | 0.000–0.000 / 16.546–16.546 | 25–30 | 0.408–0.529 / 1.060 |
| rig / after fixed | 1.479–1.488 | 22.013–22.168 | 0.000–0.000 / 16.546–16.546 | 30–33 | 0.583–0.701 / 1.489 |
| rig / after adaptive | 1.479–1.488 | 22.013–22.168 | 0.000–0.000 / 16.546–16.546 | 30–33 | 0.627–0.793 / 1.596 |
| rig / no continuity | 1.552–1.563 | 21.930–22.082 | 0.000–0.000 / 16.546–16.546 | 20–21 | 0.621–0.742 / 1.504 |
| rig / after adaptive + SDK | 1.799–1.813 | 21.531–21.751 | 1.241–1.241 / 16.550–16.554 | 57–73 | 0.616–0.757 / 1.535 |
| touch / SDK | 0.561–2.682 | 2.068–20.080 | 4.048–4.921 / 9.499–374.220 | 0–3 | 0.007–0.018 / 0.023 |
| touch / before | 3.057–4.614 | 29.939–31.225 | 0.000–0.000 / 0.000–0.000 | 0–0 | 0.426–0.600 / 1.196 |
| touch / after fixed | 3.057–4.748 | 30.267–31.225 | 0.000–0.000 / 0.000–0.000 | 0–0 | 0.495–0.867 / 1.473 |
| touch / after adaptive | 3.057–4.748 | 30.267–31.225 | 0.000–0.000 / 0.000–0.000 | 0–0 | 0.611–1.167 / 1.604 |
| touch / no continuity | 3.116–4.787 | 30.267–31.225 | 0.000–0.000 / 0.000–0.000 | 0–0 | 0.599–1.107 / 1.554 |
| touch / after adaptive + SDK | 3.490–5.647 | 30.434–32.890 | 0.677–0.797 / 1.616–2.061 | 0–0 | 0.603–0.954 / 1.610 |

## Cost detail and limitations

The companion runner warms a separate full stream for every configuration/scenario before measuring. Elapsed timing covers correction callback/output assembly plus optional SDK push/sample; parsing, pregeneration, input cloning, fault injection and metrics are outside timing. Per-call elapsed values are divided by hands in that input capture; aggregate means/CPU divide by total input hand-frames, including explicitly unavailable attempts. CPU includes loop/GC/runtime overhead and timer resolution can yield zero in very short runs; raw is a no-op, not camera acquisition cost. Run order and scheduling mean composed timing can be lower than standalone timing. These measurements are not a hard real-time guarantee.

| Recording / variant | Hand-frames | Mean | P50 | P95 | P99 | Process CPU mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| rig / SDK | 3403 | 0.007 | 0.007 | 0.008 | 0.011 | 0.014 |
| rig / before | 3403 | 0.246 | 0.235 | 0.433 | 0.554 | 0.284 |
| rig / after fixed | 3403 | 0.688 | 0.588 | 1.330 | 1.640 | 0.739 |
| rig / after adaptive | 3403 | 0.667 | 0.568 | 1.275 | 1.546 | 0.670 |
| rig / after adaptive + SDK | 3403 | 0.685 | 0.564 | 1.354 | 1.636 | 0.684 |
| touch / SDK | 81 | 0.009 | 0.009 | 0.011 | 0.018 | 0.000 |
| touch / before | 81 | 0.470 | 0.388 | 0.793 | 1.040 | 0.568 |
| touch / after fixed | 81 | 0.588 | 0.520 | 0.856 | 1.297 | 0.580 |
| touch / after adaptive | 81 | 0.659 | 0.677 | 0.721 | 1.077 | 0.580 |
| touch / after adaptive + SDK | 81 | 0.706 | 0.703 | 0.775 | 1.910 | 0.580 |

Recording timing JSON includes source-window startup (0..50 ms), early (50..500 ms) and steady (>500 ms) coverage, not an assertion that anatomy calibrated. The existing synthetic cost runner separately exercises actual cold, calibration and calibrated steady states: hardened default means/P95 are **0.190/0.384**, **0.228/0.375**, **0.367/0.521 ms** for 501/360/600 calls, respectively. All four hard-limit/continuity configurations were measured; startup means process-warm/cold hand state, not process launch.

## Acceptance coverage and follow-ups

Module regressions cover incorrect accepted finger/palm recovery within 2 mm / 100 ms, selective velocity reset and common measured scores, coherent versus isolated motion, moving-palm local holding, rejected positive-score support, elapsed-time decay/irregular cadence, staggered expiry, zero/nonfinite garbage independence, zero/small solver budgets, monotonic accepted cost and damping rollback, unequal noise scales, legacy alias precedence, relative quaternion wrap/sign and planar-versus-near-collinear support. A capture-geometry pinch start/reversal/stop/loss sequence measures best lag **0/0 ms**, continuity off/on, at 1.25 ms search resolution; capture RMS **0.0188/0.0360 mm**, post-stop overshoot **0.1118/0.1086 mm**. These are model truth checks, not camera accuracy or gesture-event results.

Required follow-ups remain separate: **hand-refiner-smoothing** owns estimatedPose/displayPose, constraint-preserving smoothing and display prediction; the **ingress slice** owns gesture-consuming pose, support admission and false-gesture measurement; the **correction-stage contract** owns runtime failure fallback, callback allowance versus routine solver exhaustion, disabled-path parity and the raw-wrist-preserving adapter. False-gesture rates are **not measured** here. Recording model mismatch/calibration adequacy needs investigation before activating this algorithm. No provider, device, model, app, server or plugin is started by these offline tools.
