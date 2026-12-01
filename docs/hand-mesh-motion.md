# Compensated hand mesh motion

## Retention drift: paired baseline measurement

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

The SDK keeps the processor's immutable final-pose snapshot and its local creation time. Every render, skin is
rigidly re-anchored from that snapshot's wrist/palm frame to the **current sampled** wrist/palm frame. Rotation
also transforms normals. Original geometry is uploaded only on a new result; the per-hand object matrix changes
between results, without cumulative vertex deformation or a second global size/offset. Interaction still uses
only skeleton joints.

## One runtime retention policy

`MESH_RETENTION_POLICY` in `packages/runtime/src/hand-mesh-retention.ts` is the single source of standard app
and Hands limits. SDK modules reexport runtime; the app constructor and Hands use the same client defaults,
without a viewport override. Protocol/service age and the exported motion residual ceiling derive from that policy.

- Hard source-age ceiling: **500 ms**; recovery/soft age: **400 ms**.
- Hard post-rigid joint residual: **20 mm**; recovery/soft residual: **15 mm**.
- Bounded grace for a visible hand outside the soft limits: **75 ms**, not frozen 250-ms carry.

The client measures age from original local snapshot creation, not refreshed dispatch time, future predicted
sample time, last render or response receipt. It sends its hard age allowance explicitly so an older service's
100-ms default cannot silently defeat the shared policy. The existing protocol still accepts explicit legacy
100-ms limits; protocol upper bounds and the two-second stuck-work watchdog are not drawing defaults.

Every retained render rechecks the current skeleton and recomputes rigid placement. A single slightly-over-soft
frame starts elapsed-time grace; recovery clears it, repeated bad frames do not restart it, and persistent
excursions drop at 75 ms. Hidden skin reappears only inside recovery limits. Hard age/residual limits always win,
and drawing-generation evidence expires on the local clock even if rendering pauses. Valid replies omitting a
hand preserve its source but renew neither age nor grace. No second global size/offset or finger warping is added.

Degenerate/nonfinite palm frames, changed identity/handedness, explicitly unsupported anchor joints,
coasting/lost input and retired epoch/revision/pose/settings generations clear retained geometry and hysteresis
immediately; in-flight pre-invalidation replies cannot revive them. Malformed/failed exchanges and disposal also
clear retention, topology and drawing evidence. Unknown observations remain unknown. Residual measures skeleton
pose change, not anatomical fit/confidence. Large articulation correctly remains unavailable rather than showing
a detached surface. Explicit nonstandard `setDrawLimits` callers remain supported, but its legacy `carryMs`
parameter now means pose-checked bounded grace; it can never retain a frozen transform or bypass safety.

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
