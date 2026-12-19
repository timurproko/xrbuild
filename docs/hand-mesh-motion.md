# Compensated hand mesh motion

## Current tracked-hand lifetime

A validated mesh now stays rendered for as long as its sampled SDK skeleton is shown. Missing, late, empty or rejected inference results do not remove it. Capture omissions and coasting are not loss until the existing skeleton path removes/resets that hand. Genuine sampled loss, identity/side replacement, explicit session/layer/configuration retirement and disposal still fence geometry and late replies.

Every render places the original validated surface at the current wrist with current stable palm orientation. If support/orientation is temporarily unusable, its last valid rotation follows current finite wrist translation; source vertices are never cumulatively deformed. While that orientation is current (not while the palm anchor is held, when the fit is drawn rigidly), each finger and thumb bone follows its own motion from the skeleton the fit was made from to the current one ([per-bone re-anchoring](#per-bone-re-anchoring)), so finger bend no longer trails the skeleton by the fit's age. A fit stall still shows old articulation where the skeleton gives no bone motion to follow: continuity is not fresh anatomical accuracy.

The 500-ms limit still bounds acceptance of newly arriving results and fresh drawing-generation evidence. The 20-mm residual remains a diagnostic held-fit threshold, not a deletion gate. Original source age and support are never refreshed by receipt or rendering. `Running (held fit)`, per-surface `fitHeld`/`anchorHeld` and opt-in [visibility diagnostics](hand-mesh-visibility.md) distinguish retained drawing from fresh fitting. Recovery/grace constants remain exported for compatibility and historical comparisons but no longer expire standard drawing. Legacy `setDrawLimits` configures fit admission/diagnostics; `carryMs` no longer limits visual lifetime.

Real recorded tracking through two installed production processors reproduced hard-residual and recovery/grace dropouts in both Hands and native desktop apps, plus capture-omission dropout in apps. The same replay after the source correction is reported in the linked change's acceptance record. No live-camera or current-articulation accuracy claim follows from replayed continuity.

Focused regression command:

```sh
node --test packages/sdk/test/hand-mesh-continuity.test.ts packages/sdk/test/hand-mesh-retention.test.ts packages/sdk/test/hand-mesh-isolation.test.ts packages/sdk/test/hand-mesh-drawing-state.test.ts packages/control-panel/test/hand-mesh-policy.test.ts
```

## Per-bone re-anchoring

A fit takes about 20 ms and one fit runs at a time, so a drawn frame shows a fit made from a skeleton two or three frames (33-50 ms) old. Moving that fit as one rigid piece with the palm leaves the fingers as bent as they were, which looks like jelly on a fast move. `packages/runtime/src/hand-mesh-skin.ts` fixes this inside the core, from the final skeleton and the mesh vertices only (no plugin skin weights and no tie to a hands layer):

- Once per fit, each vertex gets weights on the 16 segments of the skeleton the fit was made from: the palm (wrist, finger bases and every palm bone) and three bones for each finger and the thumb. It keeps the nearest three segments with weight `exp(-(d - dmin) / 4 mm)`, normalised.
- Each frame, the palm moves as before. Each finger bone rotates by the shortest swing from its palm-rotated source direction to its current direction and hangs from its parent bone's moved joint.
- Vertices are blended by linear skinning on the CPU (about 2,900 vertices) and the visual recomputes normals. The result is expressed in the palm frame, so the mesh matrix stays the palm transform and the residual gate, retention and held-fit flags are unchanged. When every bone moved exactly with the palm (a repeated sample), the fit's own vertices and normals are returned; live tracking noise on a still hand normally exceeds that, so a still hand is re-posed too.

Measured on `packages/sdk/test/data/rig-2026-10-08.hands` (79 s, 3,403 samples) through the app's hand code and the production SOMA fitter (timing: tracker 30 ms, 60 Hz, sample time = frame + 8 ms, 20 ms fit, one fit in flight). Largest vertex gap between the drawn mesh and a SOMA fit of the shown frame, 95th percentile, wrist speed above 0.4 m/s:

| Hands layer | Rigid palm only (before) | Per-bone (after) |
| --- | ---: | ---: |
| None (default rigid-frame filter and prediction) | 30.5 mm | 16.5 mm |
| Smoothing | 27.0 mm | 7.8 mm |

Same replay, median of the largest gap at rest (wrist speed under 0.03 m/s): 1.6 → 1.2 mm with no layer and 1.9 → 1.0 mm with Smoothing. The median frame-to-frame shape change above 0.4 m/s rises slightly (no layer 1.4 → 2.2 mm, against 1.6 mm for a fresh fit of every frame; Smoothing 0.9 → 1.0 mm) because the mesh now follows the skeleton's own finger motion. The no-layer rows use the default filter, which keeps the skeleton's shape (`rigid: true`); with the previous per-coordinate filter (`rigid: false`) the same replay gave 40.0 → 22.9 mm.

This is an offline replay with modelled timing, not a headset capture.

## Recovery without losing retained drawing

A transport/parse/topology failure, HTTP 204 or local late-result discard can lose the processor's only full index buffer. The client therefore advances its wire resynchronization marker and sends already-pending work with the new revision, without refreshing its original sample time or retiring validated surfaces, topology caches or hand-lifetime tokens. Conforming processors resend full indices for that revision; holding an old visual must not strand first-use or replacement topology forever.

When a newer fit arrives while current palm support is weak, its geometry has a different source frame. The runtime rebases the last rendered current orientation from the old source frame to the new one. Merely copying the old relative matrix, or dropping it and falling back to identity, would snap the skin. Current wrist translation still updates normally, and observations remain unchanged.

Focused recovery/arrival-order checks cover both negotiated client versions, loss before first topology and during replacement, queued-frame resynchronization, and old/new source orientations:

```sh
node --test packages/sdk/test/hand-mesh-recovery.test.ts
```

The recovery follow-up adds 20 regression cases that failed before the correction and pass afterward; the combined focused mesh/consumer checks total 95 passing tests. Four repeated 25-second real-processor CPU replays retain zero missing post-first-fit draws: Hands A 0/688, Hands B 0/690, native app A 0/1443 and native app B 0/1437. These 4,258 hand-renders use the same recorded rig segment and actual draw callbacks as the earlier evidence, not live capture. They prove render continuity in those runs, not fresh articulation or anatomical quality.

## Historical retention drift: paired baseline measurement

The remaining measurements describe PR #99 and older policies, **not the current tracked-hand visual lifetime**. They are retained to explain why unifying thresholds and bridging omissions did not resolve all real-processor flicker.

Before this change the app path used 100 ms / 10 mm / zero carry; Hands overrode to 500 ms / 20 mm / 250 ms carry.
The following baseline isolates both actual client policies before unifying them. The updated explicit benches
record per-hand render rows and independently record processor omissions. Age-only, residual-only and both are
mutually exclusive client-loss categories; omission supply is a separate axis, not another additive loss category.
A worker omission may be bridged safely by a previously supplied surface, or leave that surface to expire.

Corrected contained Windows browser run: 1.5 s warmup, 5 s measured per phase, about 60 Hz (600–604 hand-render
rows), three paired consumers, two authored 2,720-vertex skins, real private pipes/HTTP/body decoding/WebGL,
no provider/model/device. The heavy fixture was calibrated to worker round-trip scale: app-side observed
P50 13.77–16.15 ms and P95 23.98–26.76 ms; fast HTTP headers/body and scheduling remain additional costs.
Fast complete HTTP-body P50/P95/P99 was 32.3/49.3/60.7 ms. The 1-ms light profile denotes injected solver cost,
not a claim that the full worker round trip or source-to-render age is 1 ms. Initial probes with 8–18 ms injected
on top of geometry generation were slower than the target worker round trip and are not the corrected results.

| Profile / motion | App unavailable | Age only | Residual only | Both | Hands unavailable | Worker omitted hands, app / Hands |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Heavy / still | 1.33% | 1.33% | 0% | 0% | 0% | 0 / 0% |
| Heavy / normal | 3.31% | 3.31% | 0% | 0% | 0% | 0 / 0% |
| Heavy / fast | 11.83% | 0.67% | 10.50% | 0.67% | 0% | 0 / 0% |
| Heavy / severe articulation | 89.53% | 0.33% | 86.21% | 2.99% | 2.66% | 0 / 0% |
| Heavy + omissions / still | 9.97% | 9.97% | 0% | 0% | 0% | 20.83 / 20.22% |
| Heavy + omissions / normal | 9.17% | 5.50% | 0% | 3.67% | 0% | 21.55 / 21.98% |
| Heavy + omissions / fast | 14.00% | 2.00% | 6.83% | 5.17% | 0% | 19.80 / 20.88% |
| Light / fast | 6.83% | 0% | 6.83% | 0% | 0% | 0 / 0% |

Mixed omissions are deterministic independent single skips and bursts, not a measured real processor's omission
rate. In the mixed fast run, 8.33% of all app hand-renders were unavailable while the latest worker reply omitted
the hand; those renders overlap the loss columns. Independent one-in-flight schedules produce slightly different
supply rates for each consumer. This does not quantify the separate real processor's fit rejection problem.

The initial heavier fast run's app visible residual P50/P95/P99/max was 4.95/8.94/9.72/9.98 mm versus Hands
5.49/12.97/16.29/17.47 mm. In severe articulation, old Hands frozen carry reached 117.40 mm current residual and
65.75 mm wrist detachment despite reporting near-total availability. These are recomputed against the current
skeleton, not the carried surface's stale metadata: copying the old carry is unsafe. Virtual unfiltered rigid-motion
runs have lower residual than the actual filtered viewport; they do not replace the real-transport comparison.

Bench outputs retain raw hand-render rows, omission supply counters, visible age/residual P50/P95/P99/max,
current wrist error, transitions, dropout duration and actual transport distributions. Response-clone decoding
instrumentation and shared workstation contention are included. Neither fixture measures anatomical fit or scanout.

The SDK keeps the processor's immutable final-pose snapshot and its local creation time. In the rigid-only drawing this section
describes, every render re-anchored the skin from that snapshot's wrist/palm frame to the **current sampled** wrist/palm frame, rotated
normals through the object matrix, and uploaded original geometry only on a new result. Finger vertices are now also re-posed per bone
(see Per-bone re-anchoring): when a finger moved relative to the palm, the re-posed vertices are uploaded and their normals recomputed on
each frame they change, still from the immutable source without cumulative deformation or a second global size/offset. With a held
palm anchor the fit is drawn rigidly as before. Interaction still uses only skeleton joints.

## Historical runtime retention policy (PR #99)

`MESH_RETENTION_POLICY` in `packages/runtime/src/hand-mesh-retention.ts` is the single source of standard app
and Hands limits. SDK modules reexport runtime; the app constructor and Hands use the same client defaults,
without a viewport override. Protocol/service age and the exported motion residual ceiling derive from that policy.

- Hard source-age ceiling: **500 ms**; recovery/soft age: **400 ms**.
- Hard post-rigid joint residual: **20 mm**; recovery/soft residual: **15 mm**.
- Bounded grace for a visible hand outside the soft limits: **75 ms**, not frozen 250-ms carry.

The client measures age from original local snapshot creation, not refreshed dispatch time, future predicted
sample time, last render or response receipt. It sends its hard age allowance explicitly so an older service's
100-ms default cannot silently defeat the shared policy. The packaged native gateway also honors the client's
validated allowance for waiting, result acceptance and source-aged drawing evidence; it snapshots the executing
request's bound so later requests cannot relax an old fit. Its field-absent 100-ms default is only legacy compatibility,
not another standard-consumer policy. A focused native regression delivers a 150-ms fit with a 500-ms allowance,
checks drawing evidence past 100 ms and its later expiry, and still rejects that fit with an explicit 100-ms limit.
The existing protocol still accepts explicit legacy
100-ms limits; protocol upper bounds and the two-second stuck-work watchdog are not drawing defaults.

Under this historical policy, every retained render rechecked the current skeleton and recomputed rigid placement. A single slightly-over-soft
frame starts elapsed-time grace; recovery clears it, repeated bad frames do not restart it, and persistent
excursions drop at 75 ms. Hidden skin reappears only inside recovery limits. Hard age/residual limits always win,
and drawing-generation evidence expires on the local clock even if rendering pauses. Valid replies omitting a
hand preserve its source but renew neither age nor grace. No second global size/offset or finger warping is added.

Degenerate/nonfinite palm frames, changed identity/handedness, explicitly unsupported anchor joints,
coasting/lost input clear that hand's retained geometry, topology, hysteresis and local in-flight association
immediately, without resetting a healthy companion's visibility or grace. Whole-session epoch/revision/pose/settings
generation changes still retire all affected hands. A restored hand needs a new, nonretired fit; old replies cannot
revive it or fail a healthy companion's topology reuse merely because the retired hand's cache was cleared. Malformed/failed exchanges and disposal also
clear retention, topology and drawing evidence. Unknown observations remain unknown. Residual measures skeleton
pose change, not anatomical fit/confidence. Large articulation correctly remains unavailable rather than showing
a detached surface. Explicit nonstandard `setDrawLimits` callers remain supported, but its legacy `carryMs`
parameter now means pose-checked bounded grace; it can never retain a frozen transform or bypass safety.

## Historical paired results and selected bounds

The final contained real-transport run retained the same baseline client snapshot (100 ms / 10 mm / zero carry
for apps, 500 ms / 20 mm / frozen 250-ms carry for Hands) and exercised the actual new Hands construction.
The production-construction regression separately drives the app and Hands construction blocks with identical
clock/transport/poses and asserts identical surfaces, limits, grace transitions and safety fallback. Thus the new
Hands column also describes the app's shared client policy, not a second preview-only tuning.

| Motion / profile | App before unavailable | Age only | Residual only | Both | Hands before | Shared after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Still / heavy | 2.99% | 2.99% | 0% | 0% | 0% | 0% |
| Normal / heavy | 0% | 0% | 0% | 0% | 0% | 0% |
| Fast / heavy | 7.67% | 0.33% | 7.33% | 0% | 0% | 0% |
| Severe articulation / heavy | 87.33% | 0% | 87.00% | 0.33% | 0% | 75.00% |
| Still / heavy + omissions | 11.33% | 11.33% | 0% | 0% | 0% | 0% |
| Normal / heavy + omissions | 10.33% | 6.50% | 0% | 3.67% | 0% | 0% |
| Fast / heavy + omissions | 13.46% | 3.49% | 6.31% | 3.65% | 0% | 0% |
| Severe articulation / heavy + omissions | 87.87% | 0.17% | 75.75% | 11.96% | 1.83% | 80.90% |
| Fast / light solver | 8.47% | 0.66% | 7.81% | 0% | 0% | 0% |
| Fast / assumed slower stress | 74.17% | 38.67% | 4.67% | 30.67% | 0% | 0.50% |

Rounding can prevent columns adding exactly. The mixed normal baseline also has 0.17% other/transport loss;
the slower stress has 0.17%. The shared slower fast loss is 0.17% hard residual and 0.33% recovery/grace loss.
The heavy severe shared loss splits into 71.67% hard residual and 3.33% recovery/grace; mixed severe is
78.90% residual and 1.99% recovery/grace. No unsafe frozen carry is used to suppress those losses.

Final fast omission supply rates were app-before **17.46%**, Hands-before **19.74%**, shared **19.85%** of
requested hands. App-before unavailable renders with latest-reply omission were **8.80% of all hand-renders**;
shared was zero. Omission supply and render loss have different denominators, overlap, and must not be added.
The plain/light/slower runs supplied all requested hands. Separate all-omitted fixtures yield 100% unavailable;
seeded-then-omitted regression surfaces still expire, so this does not repair a processor that stops fitting.

| Visible shared geometry | Residual P50 / P95 / P99 / max (mm) | Source age P50 / P95 / P99 / max (ms) |
| --- | ---: | ---: |
| Normal / heavy | 2.39 / 4.55 / 4.95 / 5.44 | 51.8 / 70.0 / 86.3 / 87.8 |
| Fast / heavy | 4.14 / 11.06 / 15.11 / 17.59 | 51.4 / 69.4 / 85.1 / 88.8 |
| Normal / heavy + omissions | 2.59 / 7.35 / 15.30 / 18.02 | 53.0 / 167.4 / 251.5 / 267.6 |
| Fast / heavy + omissions | 4.55 / 12.22 / 14.67 / 16.86 | 51.6 / 168.2 / 251.6 / 287.6 |
| Severe articulation / heavy | 8.15 / 18.20 / 19.59 / 19.67 | 39.2 / 67.3 / 70.6 / 70.6 |
| Fast / light solver | 4.56 / 12.03 / 14.89 / 17.62 | 53.6 / 85.5 / 90.4 / 104.5 |
| Fast / assumed slower stress | 8.68 / 15.63 / 17.22 / 18.03 | 118.2 / 184.5 / 219.5 / 251.2 |

Current rigid wrist error was below 1e-9 mm throughout the shared synthetic runs; this is mathematical anchoring,
not anatomical fit. In the paired final severe-heavy baseline, old Hands reached 117.39 mm residual and 60.08 mm
wrist detachment; shared max residual was 19.67 mm with no detached frozen surface. Final heavy app fast
worker round trip P50/P95/P99 was 16.29/22.20/26.25 ms, complete HTTP body 28.2/34.5/40.6 ms. These vary
between runs: the earlier calibrated baseline above is retained rather than silently replaced. Slower stress
injects 30–70 ms work with 140-ms tails; its approximately 52–62 ms median worker round trip is an explicit
assumption, **not measured accelerator performance**.

### Why these values

Replay of the measured heavy HTTP-body distribution uses the actual client/codec/visual at 60/30 Hz with two
seconds warmup and twenty measured seconds per phase. It does not double-add transport latency. With mixed
omissions, fast unavailable fractions for hard age caps 150 / 250 / 350 / 500 ms were **6.54 / 1.58 / 0.04 /
0.04% at 60 Hz**, but **8.25 / 5.75 / 3.58 / 1.83% at 30 Hz**. Still at 30 Hz was **7.92 / 5.33 / 2.83 /
0%**. The 500-ms candidate is the least permissive tested age ceiling that removes still dropout and keeps
ordinary moving dropout below two percent at both cadences. Its 30-Hz fast visible residual P50/P95/P99/max was
2.83/8.16/15.70/19.99 mm, age 66.67/200/400/466.67 ms; residual safety, not age, explains its remaining 1.83%.

The 20-mm hard residual matches the person's accepted preview reference; 15 mm is the stricter recovery limit,
not permission to show 20-plus-mm geometry for grace. The 75-ms grace covers ordinary short excursions without
the old 250-ms frozen-pose linger. Hard age and residual always clip grace. The zero-flicker preview stress
baseline is not an acceptance target when it only stays visible by drawing detached surfaces.

Virtual replay has no independent-joint filtering; fast rigid motion is therefore easier than the actual filtered
viewport. Lightweight and slower-stress measured distributions were also replayed at 30/60 Hz with omissions;
all raw rows and summaries remain with the task handoff. No real capture, private model or real-plugin geometry
was measured here. Ordinary-motion evidence improves substantially, but longer real worker omission bursts,
unsupported joints or excessive articulation must still fall back. Physical rig confirmation remains necessary.

### Reproduce focused checks

Use an explicit owned proof folder, disposable browser and a locally built contained supervisor. Set
`XRB_TEST_ROOT` to that proof folder so the tests create no checkout scratch. For legacy comparisons,
`BASELINE_CLIENT` must be a pre-change client snapshot with its original 100-ms/10-mm defaults frozen and its
imports resolved to the current compatible codec/motion helper; the wall bench serves that snapshot itself.
Without `--baseline-client`, the virtual bench reports only the shared policy, never a mislabeled legacy run.

```bash
node --test packages/sdk/test/hand-mesh-retention.test.ts packages/sdk/test/mesh-motion-metrics.test.ts packages/control-panel/test/hand-mesh-policy.test.ts packages/control-panel/test/hands-sdk.test.ts
XRB_PROOF_DIR="$PROOF_DIR/wall" XRB_BENCH_BASELINE="$BASELINE_CLIENT" XRB_BENCH_PROFILE=heavy XRB_BENCH_OMISSIONS=mixed node packages/control-panel/test/fixtures/mesh-motion-wall-bench.ts
node packages/sdk/test/mesh-motion-bench.ts --baseline-client="$BASELINE_CLIENT" --transport="$PROOF_DIR/wall/wall-motion-results.json" --omissions=mixed --out="$PROOF_DIR/replay.json"
```

The wall bench additionally requires `XRB_TEST_BROWSER` and `XRB_TEST_MESH_SUPERVISOR`; it stops workers,
its server and the browser on completion/failure. PNGs are synthetic viewport proof only, not a rig recording.

## Historical 100-ms comparison (not the current policy)

The following measurements predate shared retention. Their old client/scheduler and benchmark revision must be
used to reproduce them; the current explicit benches instead compare app-before, Hands-before and shared policy.

The explicit benchmark `packages/sdk/test/mesh-motion-bench.ts` exercises the actual SDK client, codec and mesh
visual with a virtual-clock fake processor: two authored 2,720-vertex tube skins, 18/20/23/26/29/33/22-ms latency
and one 80-ms tail per 100 requests, default one-in-flight/latest-pending scheduling. There are two seconds of
warmup and twenty measured seconds per motion/cadence. Still, normal and fast use the same latency schedule;
fast adds up to .84 m/s wrist translation and 4.9 rad/s rotation with modest simultaneous finger articulation.
A separate severe articulation stress is deliberately outside rigid compensation's useful range.

Candidate age-cap fractions below apply 33/66/100-ms source-age gates to the **same accepted result schedule**,
not independent throughput runs. This isolates visible reuse policy; a different request/transport scheduler
could change the numbers. Baseline uses the original client and its original 33-ms dispatch/raw-displacement
policy; it can draw geometry whose original source age is greater than 33 ms because pending dispatch refreshes
its clock. Do not confuse that bug with compensated source-age measurements.

| Render cadence / motion | Baseline unavailable | Compensated at 33 / 66 / 100 ms | Visible source age at 100 ms P50/P95/P99 |
| --- | ---: | ---: | ---: |
| 60 Hz, still | 59.17% | 100 / 8.33 / 0.17% | 50 / 66.67 / 100 ms |
| 60 Hz, normal | 59.17% | 100 / 8.33 / 0.17% | 50 / 66.67 / 100 ms |
| 60 Hz, fast | 95.96% | 100 / 8.33 / 0.17% | 50 / 66.67 / 100 ms |
| 30 Hz, still | 99.00% | 100 / 3.33 / 0% | 33.33 / 33.33 / 100 ms |
| 30 Hz, normal | 99.00% | 100 / 3.33 / 0% | 33.33 / 33.33 / 100 ms |
| 30 Hz, fast | 100% | 100 / 3.33 / 0% | 33.33 / 33.33 / 100 ms |

The 100-ms allowance removes otherwise avoidable cadence/tail dropout; a 66-ms source cap still drops 8.33%
of fast renders at 60 Hz in this schedule. Wrist attachment error after compensation is below 1e-12 m in these
synthetic rigid tests. Modest-articulation visible residual P99 is about 4.6 mm. Severe-articulation unavailability
remains **85.58% at 60 Hz / 82.17% at 30 Hz**; rigid anchoring is not finger retargeting.

## Historical transport and rendering limits

`packages/control-panel/test/fixtures/mesh-motion-wall-bench.ts` adds a separately contained fake processor,
private binary pipes, authenticated loopback HTTP, both real SDK clients, source filtering and the Hands WebGL
viewport. It runs only when explicitly supplied disposable browser/supervisor/proof paths. It never starts a
provider, camera or person's panel. Before/after service/client versions can be compared from task-owned source
copies; private plugins/assets are unnecessary. It records every hand-render and captures actual viewport PNGs.

The final local Windows headless/software-rendered paired run produced 300 renders per five-second phase
following 1.2 seconds of warmup. Its fake worker injects 3-10 ms compute-scale delay (plus a 1% 45-ms tail),
**not another 18-33 ms end-to-end delay on top of real IPC**. Actual HTTP-to-headers P50/P95/P99 in the fast
phase was 26.5/33.3/44.5 ms; body decoding and rendering are additional. Baseline and compensated processors
ran together for paired input, so this is conservative shared-browser/workstation evidence, not isolated model
throughput. Source filtering is the actual default SDK filtering.

| Motion | Baseline unavailable | Compensated at 33 / 66 / 100 ms | Visible source age at 100 ms P50/P95/P99 |
| --- | ---: | ---: | ---: |
| Still | 70.67% | 89 / 16.67 / 1% | 49.6 / 67.3 / 83.5 ms |
| Normal | 61.67% | 85 / 12 / 0% | 49.3 / 67.2 / 68.7 ms |
| Fast | 95.33% | 90.67 / 22.33 / 7% | 49.6 / 67.4 / 87.4 ms |
| Severe articulation stress | 98% | 99.33 / 88.67 / 87.5% | 49.8 / 67 / 70.8 ms |

Fast visible residual P50/P95/P99 was 3.99/8.07/9.32 mm. **The 7% real-transport fast fraction still misses
the well-under-5% target** despite passing the controlled-clock fixture. Pipe/browser scheduling tails and
nonrigid deformation of independently filtered rotating joints remain limitations. No unvalidated finger
warping or larger residual/age limit is used to hide that miss. Earlier over-delayed transport probes (18-33 ms
injected in the worker *plus* real transport) yielded 20-34% fast unavailability and are retained in task
artifacts; they are not the corrected compute-scale measurement or a reason to advertise a latency guarantee.

The task handoff retains raw rows, exact revisions, current final-tree transport measurements and captures.
CPU timings from the virtual benchmark include client dispatch, allocations, geometry uploads and normal
computation, not isolated GPU work. Neither benchmark measures physical scanout, optical capture latency,
real fitting quality, device runtime contention or anatomical attachment. Re-anchoring improves current rigid
placement; it **does not make old solved articulation zero milliseconds old**.
