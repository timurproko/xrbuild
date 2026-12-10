# Design

## Context

See `proposal.md` for motivation. This is piece 4 of the five-piece recorder delivery, not implementation authorization. The approved UX/eleven decisions were read from PR 177's `feature/ux-stream`, under `openspec/changes/hand-recorder-capture-library/reference/` and its design/specs. That branch is an input, not an edit target. Its historical three-PR grouping is superseded by the five-piece task split, not by different UX.

Verified on this task's default-branch base:

- `packages/plugin-api/package.json` exposes only the Node-root and testing entries, package 1.0.0, `PLUGIN_API_VERSION = 1`. There is no recorded-input capability or generic browser extension host yet. PR 175's API exists; PR 177's proposed capability names are not delivered contracts.
- `packages/runtime/src/index.ts` constructs a private `HandFrameIngress`; `channel.onHands` calls `push` directly. Profile delivery ACK is separate and proves no recorded-source adoption.
- `ui/hands-session.js` owns the authenticated provider worker connection. Its paused branch consumes/ACKs pending packets without raw listeners or ingress. Normal raw listeners run after clock admission and latest-wins transport, not at native publication.
- `ui/hands-view.js` and `hands-stream.js` own the view's ingress, profile boundary, interaction, mesh and 250-ms freshness. Retained `mode: replay` forbids simultaneous live, applies another profile, disables correction/test interaction and refuses mesh. Reusing it violates the settled current-target behavior.
- `HandFrameIngress.reset` clears correction and SDK input and invokes a downstream reset callback. Some reset/default sampling paths use `performance.now()`. `HandMeshClient` separates pose generations but currently uses wall time for source age as well as transport. Clock injection and source ownership are new work, not a call to existing Pause.
- `packages/runtime/src/interaction/core/interactor.ts:556–583` arms poke, including the modal-behind path; its volume branch at `596–607` engages from overlapping-point count without a pinch/grab edge. Clearing old holds alone therefore cannot prevent contact activation at a discontinuity; C7 adds the shared re-arm barrier.
- Named presets remain locked for managed runs. This plan neither unlocks them nor changes the selected acquisition provider or its settings.

## Goals / Non-Goals

**Goals:** one reusable contract; first truthful Hands adapter; deterministic fixture acceptance without a tracker; retained acquisition ownership; existing processing and viewport with raw input substituted exactly once; clear admission versus consumption versus drawing evidence.

**Non-Goals:** managed host/app adapter, standalone/offline/unmanaged playback, recorded profiles, legacy migration, camera/media/inference replay, new layers/player/viewport, A/B, speed controls or automatic looping. No real device/model is installed or started for tests or discovery.

## Decisions

## SHARED CONTRACT — recordedHandInputV1 / revision 2

**Stable integration section.** This entire marked section is the single target-neutral definition owned by this change. The managed-app plan must reference it, not copy or amend it. Revision 2 is proposed, not implemented; capability version remains 1. This coordinated revision adds the shared contact re-arm rule in C7 (R1) and the reusable conformance handoff in C9 (R2); C1–C5 and C8 are unchanged. Further material changes require an explicit coordinated contract revision; adapter-specific routes/codecs do not redefine it. `END SHARED CONTRACT` ends its scope.

### C1. Publication and authority

Publish capability version 1 and its types/validators through `@xr-build/plugin-api` (additive package minor, update the surface inventory; no removal/version-constant bump). Publish a browser-safe type/context surface through the extension host supplied by piece 1; never import the Node root in the browser. Neutral runtime helpers used by core adapters have a reviewed published runtime entry. The embedded plugin may not import a core file, discover private ingress or mutate core DOM.

Core owns discovery, exclusive gate/lease, consumer identity, acknowledgements, virtual input clock, validation, resets and safe fallback. The plugin owns JSON validation/iteration, library ID/revision pinning, selected range/position, bounded read-ahead and pacing. Core knows portable raw frames, not file paths, JSON sidecars or recorder names. No provider ABI or native HANDS wire change is required by this contract.

### C2. Surface and identity

The service capability has these logical operations; transport encodings are adapter details, but these names, fields and meanings form the public interface:

| Operation | Request / result |
| --- | --- |
| `targets()` / `subscribe(listener)` | Snapshot plus monotonic state revisions. Descriptors contain `version:1`, opaque `targetId`, `targetEpoch`, `consumerEpoch`, display label, `kind` (informational, not plugin dispatch), `handInput:true`, availability/reason and limits. Subscription immediately sends current state. |
| `adopt(request)` | `{requestId,targetId,targetEpoch,consumerEpoch,source,durationMs,inMs,outMs,positionMs}` → matching `adopted` or refused result. Source is owner-qualified recorded provenance plus raw format/space/axes/clock declarations, never credentials/profile/path. Core creates opaque `leaseId`, `timelineEpoch`, initial state and credit only after actual consumer ACK. |
| `send(frame)` | `{leaseId,consumerEpoch,timelineEpoch,deliverySequence,sampleSequence,captureOffsetMs,nextCaptureOffsetMs,originalCaptureMs,originalPublishMs,frame,phase}` → consumption result and returned credit; `phase` is `warmup` or `play`. `frame` is an owned validated complete raw hand observation. |
| `control(request)` | `{leaseId,consumerEpoch,timelineEpoch,commandId,action,...}`; actions `pause`, `resume`, `seek`, `range`, `warmupComplete`, `end`, `release`. Seek carries position, range carries In/Out and position. Only `pause` carries a paused flag implicitly by its action. Return an applied state ACK, not HTTP/write success. |
| `state(leaseId)` | Current revision, target/consumer/timeline identity, phase, paused flag, position/range, consumed sequence, remaining credit and classified reason. Used to reconcile a lost command result, not recreate a lease. |

All durations/positions are finite milliseconds, `0 <= inMs < outMs <= durationMs`, `inMs <= positionMs <= outMs`. Range playback is capture positions `[In,Out)`; Out itself is an end marker. A range must contain a valid observation, including a real empty observation. Equal capture times are legal in publication order. Sample/publication sequence is strictly increasing but gaps are retained; delivery sequence starts at 1 per timeline and is contiguous. Native `frame.seq` remains separate.

The full checked frame retains up to 255 hands, 21 joints/scores, native optional flags/positions/palm/capabilities and original clocks at round-trip precision. No current-preset/profile payload is accepted. Version-2 `xrbuild-hand-session` is the first plugin reader; legacy files are not admitted by relabelling them. `source` schema/clock declarations and portable frame validators are published once with this capability, not independently by adapters.

`targetEpoch` binds the actual running acquisition/target instance; `consumerEpoch` is a new opaque document/consumer incarnation even on reconnect. A lease belongs to the selected enabled plugin extension and resolved integration home. There is one capture-or-playback activity lease per home and one source owner per target; simultaneous clients receive conflict, never takeover. Descriptors are not bearer authorization. All commands use the extension host's scoped authenticated channel; ownership proof never goes in URLs, files or routine logs.

### C3. Admission is not adoption

State machine: `realtime → adopting → warming → playing/paused/buffering → releasing → awaiting-realtime → realtime`; terminal target/extension loss retires the lease. Preparation/refusal before gate mutation leaves realtime untouched.

Before `adopt`, the plugin validates and pins the immutable v2 file and metadata revision, range/index and a bounded first read. Core rechecks a running Hand-enabled, current, compatible consumer and exclusive activity ownership. Being on Hands, selecting a project, a native channel URL, profile ACK or a cached capability is insufficient. Fresh live hands are not a Play prerequisite: a running compatible target with fresh empty or temporarily stalled live input can accept replay. Record eligibility is separately fresh-realtime-only.

At the consumer's serialized input boundary, gate live delivery, fence/drain earlier input work, allocate a new input epoch, perform C7 reset, install the replay clock, and ACK the exact request/target/consumer/lease/timeline. Only then return `adopted`; expose Warming until warm-up completes, and Playing only after warm-up-complete ACK (or Paused if the target was already paused). A timeout/refusal/malformed or late ACK cannot grant credit or claim Playing. A partial admission must execute the same reset/fresh-return path as release; if the consumer is unreachable, remain failed/awaiting consumer cleanup rather than claiming realtime is restored.

Adoption, seek/reset and release ACK deadlines are 5 seconds of control-plane monotonic wall time; missing ACK fails visibly and revokes source delivery. A consumer must service cancellation/controls even if rendering is paused; renderer-frame scheduling alone is insufficient. Future managed adapters must bind their additional run/document/child trust fences to these same identities and retire, never automatically transfer, the lease on any identity change.

### C4. Ordered bounded delivery and backpressure

Initial limit: one unconsumed frame per lease, maximum 2 MiB encoded frame, at most 255 hands. Plugin keeps at most two decoded frames plus a bounded streaming parser/index, never the whole take. Adapter queues cannot coalesce recorded data or reuse the live latest-wins queue. Controls/retirement bypass the pose slot. Count/byte limits are advertised, validated before copying and may be negotiated downward only if a clip remains representable; otherwise refuse with an explicit size/capability reason.

Credit is consumed only by accepted send and returned only after that exact frame is applied once to shared ingress in sequence. Receipt, socket ACK, disk read, render or mesh result is not consumption. A correction's normal documented fallback remains a consumed input; an ingress validation/identity failure is not. Consume ACK echoes every identity and sequence. A duplicate send with identical payload returns the cached receipt without reprocessing; same sequence/different payload, gap or out-of-order frame fails the lease. The preceding receipt cache is bounded to the last consumed frame; older retries are rejected without effects. A send without credit is refused, never queued unboundedly. No automatic blind resend after uncertain failure: read state or retire.

`nextCaptureOffsetMs` is the next in-range capture offset (equal permitted), or null for the final observation; core checks it against the following frame. It lets time advance across real gaps without inventing frames. The consumer stages the one frame until due, applies it, then returns credit so the plugin can send its successor. At the next due offset, a missing successor clamps input time and reports Buffering; no skipping or catch-up burst. Slow delivery stretches wall duration, not capture intervals. Once the next observation is ready, resume from that frozen position. Consumption failure or lack of progress for 5 wall seconds while work is expected retires playback. Intentional Pause, genuine timestamp gaps and acknowledged warm-up work are not missing progress; lifecycle heartbeats still run. Warm-up/reset remains separately bounded by C3.

Optional mesh remains newest-pending and may omit fits; this is not permission to drop raw input. The ordered guarantee ends at input consumption, not GPU drawing or optional model completion.

### C5. Replay clock and Pause

Core owns an input-clock object shared by the adapter, ingress, correction, SDK sampling/support ages, gestures, freshness, interaction sampling and mesh pose-age association. It is not the renderer clock. Let `c0` be the original first capture, `d_i = capture_i - c0`, and choose a fresh consumer-local base `B` at each timeline reset. Mapped capture is `B + (d_i - positionAtReset)`, input sample time is `B + (position - positionAtReset)`. Warm-up captures can map before B. Original capture/publication clocks stay unchanged in the raw payload/provenance; mapped publication is mapped capture plus original publish-minus-capture latency, diagnostic only. Replay pacing uses capture deltas, not file-read or original delivery latency. A recording never re-enters the live QPC freshness mapper.

At speed 1, position advances with monotonic wall deltas only while Playing and no due input is missing, never beyond the next unconsumed due sample or Out. Missing data clamps it as in C4. The plugin paces against acknowledged position/credit; it cannot set consumer time or advance position by claiming to have sent a packet. Empty frames and genuine capture gaps use the ordinary input loss rules on this clock. Backwards/nonfinite original capture, inconsistent offsets, negative original publication latency or mixed original clock epochs refuse the file; equal captures preserve sequence without inventing debounce time.

Pause is the target's existing Pause control, routed to the recorded-source coordinator. It serializes with consumption, freezes position/input time at the acknowledged boundary and keeps the current drawn pose, mesh and hold without new interaction events, capture debounce or prediction/support-age advance. A staged future frame stays staged; ACK/credit cannot pretend it was consumed. Resume rebases only the wall anchor, not capture history, so a minute paused skips no clip time. Seek remains usable while paused and renders the new preview after ACK, without unpausing. If Play begins in a paused target, it stays paused. Release/end preserves the target's Pause flag but clears the recorded pose; while still paused it does not draw fresh live input until Resume.

Use a separate wall clock for command/heartbeat/transport watchdogs, correction CPU allowance and optional processor timeouts. Mesh source/support age uses the replay input clock, but HTTP/worker deadlines and original dispatch-age safety still use wall time; a response late by that wall allowance cannot become fresh because input time froze. No repeated inference is required solely because Pause redraws the same pose.

### C6. Seek, range, warm-up and end

Seek/range changes are serialized control transactions: revoke old credit, retire outstanding frames/results, increment timeline/input generation, C7-reset, choose B at requested position, then ACK Warming with fresh credit. Rapid UI drags coalesce only unsent seek controls; a committed older command/late ACK cannot overwrite the newest requested state. Do not mix samples from two timeline epochs.

Causal warm-up reads only available samples in `[max(0,position-1000ms),position)`, in original order. It may read before In to initialize current filters/correction; nothing before In is shown or allowed to interact. Bound to 2,000 observations and 5 wall seconds; a denser prefix or timeout refuses the operation visibly, rather than silently truncating history. This is an explicitly bounded cold-start approximation, not bit-identical state to replaying the entire prefix. There is no future-frame fitting. Warm-up updates processing history with outward gesture/interaction/pointer events, visuals and mesh dispatch suppressed. `warmupComplete` ACK switches to play/paused and enables display at the requested position, using the last causal pose if still within normal grace; no pose is invented before the first capture. Activation re-arming follows the single shared rule in C7 for pinch/grab and contact-driven poke/volume alike; warm-up cannot arm any of them.

A range commit persists through the plugin's revision-safe metadata operation, then changes the active timeline atomically; clamp position into the new range. If it is Out, finish via end. Stale metadata/control conflicts are reported, not silently rebased onto a different selection. Selection change first releases the old source and waits for reset ACK, then selects the new item; it does not auto-Play. Repeated Play at Out starts at In. Explicit transport Stop retains position for later Play; normal end shows Out.

Core stops at Out even if the plugin dies before sending `end`; the final null successor permits time to advance to Out, not hold forever or loop. Drain already due consumed input, then C7 release; Stop and cancellation instead discard staged input immediately. No frames with capture offset at/after Out enter play. An interval ending inside a capture gap still ends exactly at Out. Looping is **not advertised in v1**; doing another reset/re-admission implicitly is not trivially safe for gestures or mesh.

### C7. Source reset, live mute and safe return

On live→recorded, seek/range discontinuity and recorded→live: revoke old input generation first; cancel held SDK gestures, interaction drag and pointer press without generating click/activation; clear filters, prediction, per-hand identity/support/anatomy, correction temporal state, comparison pairs, skeleton/mesh geometry, held mesh fits/topology and pending mesh association. Reset preserves current profile, selected correction/module settings (including failure/bypass policy), mesh choice/settings, drawing options and scene/camera. Clear old numeric IDs before they can be reused. A geometry edit during playback follows the existing safe reset under the same lease/clock; appearance-only edits do not reset. No captured preset is loaded.

**Shared activation re-arm rule (both adapters).** Every such discontinuity initializes a per-hand/per-target activation barrier before the first visible pose, including adoption, seek/range reset and return to realtime. A pose already engaging a target cannot emit a start, press, click or activation merely because it became visible. Pinch/grab need visible neutral evidence before a later eligible closing edge. A volume already overlapped by enough points stays disarmed until an admitted visible observation shows a full exit (zero points within its normal release/hysteresis envelope), followed by an eligible later re-entry reaching the normal engagement threshold. Poke already touching, penetrating or behind a modal sheet stays disarmed until visible front-side retraction to the unshifted physical surface's normal release/arming zone, followed by a later eligible approach/press; lateral escape or a modal synthetic/shifted surface alone cannot arm it. Evaluate targets using their actual scene mapping and current geometry, not raw panel-space guesses. Warm-up, reset-cleared/missing/stale hands, repeated samples of the same capture and elapsed wall time supply no neutral/exit/retraction evidence; an initially contacting hand requires a later valid visible observation to clear its barrier. A new/reused identity cannot inherit another identity's armed state. Non-activating hover/drawing may continue; normal thresholds, hysteresis, modal behavior and later ordinary interactions resume after re-arming, with no global contact disable or provider/pose mutation. The shared `contact-rearm-after-discontinuity` fixture in C9 is the oracle; adapters may not replace this rule with pinch/grab-only or private contact logic.

Live acquisition continues under the existing owner/lease with normal authenticated heartbeats, validation/clock synchronization and bounded draining/ACK, but cannot call shared hand ingress, interaction or mesh observation while recorded owns the gate. Capture and playback cannot overlap. Do not start/stop/reconfigure the provider, release its OS lease or treat replay frames as native publication freshness. Live-device errors remain diagnosed; target/session retirement still retires replay. Live delivery liveness and replay delivery liveness are separate: lack of live viewport admissions during a healthy replay is not a ten-second target timeout.

Release is idempotent and available during Pause, warm-up, buffering or failed send. Revoke recorded credit/epoch, clear as above at the consumer, restore the live clock with a new input epoch and ACK `awaiting-realtime`. Discard every live pending packet and record the latest observed source sequence plus a consumer/producer mapped release time watermark. Resume only from a new live publication beyond that sequence with capture at/after the release watermark and passing the existing 250-ms age/uncertainty/future checks. Do not reuse the last muted pose even if recently received. If Pause persists, drain muted live as usual until Resume, then require a fresh post-Resume capture too.

No new publication means empty view and Waiting/Stalled, not successful live detection, automatic device Start or old held pose. Hardware/session loss cannot be repaired by Play. Explicit target Stop retains its existing teardown behavior and revokes playback; transport Stop only changes input. Target/page/consumer replacement, extension disable, owner loss, shutdown or control failure retires the lease without auto-Play/reconnect/adoption. State is terminal for the old identities; delayed frames/ACKs/mesh results are harmless. Safety cleanup does not wait for a drawer/tab to be open.

### C8. Truthful availability and failure

Unavailable is a stable code plus bounded user guidance, not an invented running target. Define codes for: `no-selection`, `invalid-recording`, `unsupported-format`, `invalid-range`, `no-running-target`, `hand-input-off`, `target-unsupported`, `consumer-unavailable`, `target-retired`, `activity-busy`, `source-busy`, `adoption-timeout`, `reset-timeout`, `delivery-timeout`, `frame-too-large`, `clock-invalid` and `owner-retired`. Keep these separate from live publication freshness and optional mesh failure. Snapshot order for UI guidance is selection/format/range → activity conflict → running target/Hand/capability → admission/runtime failure.

No target: “Start Hands or an app with Hand input.” In this slice a running managed app: “Playback is not available for this target yet”; only the later adapter may advertise support. A future old app consumer: “Rebuild and relaunch the app to use recorded hand input.” Pending adoption shows Preparing/Warming, never Playing. Optional mesh not ready keeps skeleton playback available with its existing layer status; no real mesh claim follows input ACK. Stop reports fresh-input waiting honestly. No permanent Disabled without a reason, no separate viewport, no layer chooser, and no automatic source fallback.

### C9. Reusable test-only conformance handoff

Piece 4 owns one deterministic fixture bundle, `recordedHandInputConformanceV1`, and driver harness, `createRecordedHandInputConformanceHarness`, in `packages/runtime/test/recorded-hand-input-conformance.ts`. Publish them through `@app/runtime/testing` and re-export through `@xr-build/plugin-api/testing`, pinning the latter's test-only surface. This is the named trace/oracle fixture package for both adapters, not two per-adapter collections. No helper is exported from production entries, enabled by a production URL/debug command or packaged as a live capability; browser tests use the ordinary isolated fixture runner, not the Node-only plugin API root in a page.

The immutable bundle has a version, stable case IDs, synthetic raw observations, target geometry/mapping and ordered command/clock/consumer-step traces with explicit expected adoption/consumption/retirement states and gesture, contact, pointer and mesh events. The harness provides independent injectable monotonic wall/input-clock observation and explicit consumer driving. Its operations advance wall time, dispatch the recorded commands/frames through an adapter driver, drive the actual serialized consumer work and collect ACK/state/event snapshots. Advancing wall time may advance replay position only as C5 allows; it cannot itself sample/process input, consume frames, invent ACKs or activate contacts. Each adapter supplies only its transport/consumer-driving binding to this seam; neither may patch global clocks, bypass the actual input gate or substitute a private oracle. Shared cases cover C1–C8; adapter-specific trust/navigation tests remain additional coverage, not a replacement. Piece 5 consumes the exact exported fixture version and expected traces landed by piece 4.

The single shared `contact-rearm-after-discontinuity` case is parameterized by adoption, seek, range reset and recorded-to-live return, with separate target subtraces to avoid candidate-priority ambiguity:

| Trace step | Shared oracle |
| --- | --- |
| First visible volume pose has at least the normal engage-count overlapping points, pinch/grab both false; poke subtraces begin touching/penetrating and behind a modal sheet | Zero new start/press/click/activation for either contact modality; no inherited capture; prior holds may emit only their expected cancellation |
| Warm-up had neutral/outside poses; render/repeat the first capture, hold inside, move deeper, briefly lose tracking or move laterally behind the modal sheet | No barrier clears and no activation; hidden history, fake emptiness and modal-behind arming cannot substitute for visible exit/retraction |
| Later valid visible captures show volume fully outside the release envelope and poke front-side retracted against its unshifted surface; pinch/grab are neutral | These observations arm only their corresponding hand/target; there is still no activation from re-arming alone |
| A distinct later eligible capture re-enters volume to its normal engage count or approaches/presses poke through its normal threshold; pinch/grab subtrace later closes | Exactly the expected ordinary start/press and eventual release/click trace, using normal rules; penetrating/modal-poke variants and later normal interactions are not permanently disabled |

Use the same bundle/harness in the shared runtime fixture test and the Hands adapter/browser fixtures; the managed adapter must run the same case through its actual consumer seam. The package and seam are planned deliverables, not existing helpers or passing conformance evidence.

**END SHARED CONTRACT**

### Hands adapter implementation map

1. Add the neutral source gate/clock next to shared runtime ingress, using published entries for panel imports. Existing realtime default clock/behavior must remain unchanged when no recorded lease exists. Pass clock/context explicitly through reset/sample/freshness/correction; do not globally replace `performance.now`.
2. Add a Hands-owned capability adapter to the service that already owns acquisition. Register an eligible descriptor only after the current authenticated page/SDK acknowledges the new control protocol; owning-page session/consumer proof is required. Add bounded owner-scoped control and ordered-frame plumbing through the extension service, not a recorder-specific Hands endpoint. The backend arbitrates home activity and ACK deadlines independently of browser UI.
3. Refactor `hands-session.js` to keep its live socket, pings/heartbeat and ACK draining during replay, with source-health diagnostics independent of viewport consumption. Insert the source gate before `hands-stream`/ingress; add a separate input control pump that works during Pause. Never stop/restart the worker for transport Stop.
4. Extend `hands-view.js` to operate this admitted input inside its current active session, rather than setting `recordedSession`/legacy replay mode. Preserve correction loader/current profile, normal interaction object, orbit/grid/object and existing mesh descriptor. Route all input-time consumers through the shared clock, use the common no-click reset and make mesh source-epoch/reset/dual-clock behavior explicit. SDK event suppression during warm-up is new and must include public gesture listeners, not only hiding the object.
5. Plugin reader validates the full file in a bounded streaming pass, pins content identity, builds a bounded sparse index, then iterates/read-ahead and submits under credits. Partial, malformed, missing or concurrently changed data fails before adoption or retires safely if detected later. It receives capabilities only through the published API/context, never `handsPage.view.pushFrame` or a native provider impersonation. The single drawer transport reports acknowledged target state; it owns no new viewport.

Alternatives rejected: retained frozen-profile replay changes processing and requires stopping live; frame injection from the drawer bypasses authenticated ownership; renderer timestamps/pausing alone age or skip data; latest-wins delivery loses gestures; closing hardware on Play risks reacquisition failure; full-clip warm-up has unbounded interactive latency. The bounded causal warm-up deliberately trades exact prehistory for bounded safe seek and reports failure instead of truncating.

### Dependencies and merge order

| Piece | Contract consumed / responsibility | Order |
| --- | --- | --- |
| 1 — PR 177 hosting + recorder library/drawer | Selected extension lifecycle, scoped Node/browser capabilities, shared controls, library v2/metadata, run/Pause status | After merged 175; precedes this implementation |
| 2 — native raw publication tap | Before-drop original samples/clocks, source identity and fresh realtime lifecycle; no playback API definition | May land parallel with 1; before capture wiring |
| 3 — capture wiring | Actual v2 fixtures/files and home-scoped capture/playback exclusion | After 1 + 2; before product acceptance/merge of 4 |
| 4 — this change | Defines/publishes C1–C9 once; neutral source gate/clock, shared conformance bundle/seam, Hands adapter and plugin scheduler | After 3; no managed-target advertisement |
| 5 — managed-app adapter | Adds host/runtime transport, exact run/document/child admission and consumer ACK using C1–C9 unchanged | Plan in parallel against revision 2; implement/merge after 4 |

The standalone fixture tests for 4 need no native tap, capture writer or physical device. Implementation must consume the actually merged capability/home activity types from 1–3 rather than copy prototypes from their task branches. Reconcile only real overlaps in the same concern; do not pull in piece 5. If pieces 1–3 rename hosting interfaces, adapt the registration binding, not this source contract's meaning.

## Targeted acceptance plan (not executed functionality)

| Check | Deterministic oracle / fixture | Proposed focused execution |
| --- | --- | --- |
| API boundary | Capability data copies/freeze, browser has no Node dependencies, pinned additive exports, disabled plugin passive; missing capability cannot reach private ingress | `node --test packages/plugin-api/test/recorded-hand-input.test.ts packages/plugin-api/test/surface.test.ts` (new first file) |
| Source protocol | Fake target with delayed/false/wrong-epoch adoption; credit zero until reset ACK; duplicate exact frame once, gap/different duplicate rejected, controls bypass credit, stale replies fenced, no blind reconnect | `node --test packages/control-panel/test/recorded-hand-input.test.ts` (new) |
| Clock and order | Synthetic clip with equal captures, empty frames, >250-ms gap, native gestures and nonidentity geometry; fake wall clock jumps/pauses 60 s; slow consumer consumes every publication once in order and stretches duration; Out inside gap | `pnpm exec tsx --test packages/runtime/test/recorded-hand-source.test.ts` (new) |
| Current processing | Compare live fixture and recorded fixture with identical relative time/current profile under Off, test pre-filter and owns-smoothing modules; coordinates/flags/scores/gesture trace match within arithmetic tolerance, transform once, no recorded settings used | Same new runtime test plus existing `hand-correction-ingress.test.ts` |
| Discontinuities | Hold pinch/drag across adopt, pause/seek/range/Stop/Out and reused hand ID; cancellation count expected, zero clicks, no historical gesture callbacks during warm-up, neutral barrier before new start; future samples never read for fitting | Same runtime file plus new Hands browser test |
| Shared contact conformance | C9's one `contact-rearm-after-discontinuity` trace/oracle: volume overlap with pinch/grab false and touching/penetrating/modal poke at first visible pose cannot activate; warm-up/repeated/missing poses cannot arm; visible exit/retraction then eligible later re-entry permits normal interactions | The same exported bundle and test-only clock/consumer harness in `recorded-hand-source.test.ts`, `hands-recorded-input.test.ts` and `hands-recorded-input-browser.test.ts`; piece 5 runs the identical case through its adapter |
| Live mute/return | Explicit inert live publisher keeps same lease/process and emits frames during replay; all ACKed/drained, none enter input or mesh; post-release pre-watermark packets refused; first fresh post-watermark publication resumes, stale/missing produces Waiting | `node --test packages/control-panel/test/hands-recorded-input.test.ts` (new) |
| Mesh safety | Fake mesh processor delayed response across source/seek/geometry settings changes; old output never draws, current processed pose is dispatched once, pause input ages freeze but late wall-deadline reply refused; optional failure never blocks skeleton | New runtime source test and existing `packages/runtime/test/hand-mesh-page.test.ts` |
| Real drawer integration | Existing page + embedded plugin in isolated home, prerecorded synthetic v2 file, inert explicit session; Playing only after ACK; Pause/seek/range/Stop/end, singular selection, pending/admission failure, light/dark/narrow, no new viewport/camera movement | `node --test packages/control-panel/test/hands-recorded-input-browser.test.ts` and plugin's focused playback test (new) |
| Reader bounds/privacy | Max-size 255-hand observation, bounded chunk parser/read-ahead, malformed tail before adoption, invalid clocks/range, partial/read failure, revision/content conflict, no user poses in logs or package snapshots | `node --test embedded/plugins/hand-recorder/test/playback.test.mjs` in its prepared explicit embedded test workspace (new) |

During implementation add these exact new focused tests or update the plan before changing their scope; the commands are prospective, not existing passing checks. Root `pnpm test` and full native suites are not local acceptance commands. Existing targeted tests will be selected by actual changed seams. This plan-only delivery runs strict OpenSpec/body validation and whitespace/name checks only.

### Physical-device acceptance still required

With an explicitly started real tracker and installed optional correction/mesh, play a fixture in the same running Hands session. Confirm camera/process ownership remains uninterrupted through Play/Pause/seek/Stop/end; a competing native session remains Busy. Confirm unchanged preset/correction/mesh configuration, expected transformed motion, safe pinch/drag cancellation and actual mesh association. Stop replay with the real hand absent, then enter view: no cached hand appears before new capture. Finally stop the Hands target and verify actual driver release/reacquisition separately. Device publication clock distributions, driver stability while muted, processor performance, physical pose accuracy and gesture feel cannot be certified by fixtures. No private recording or device runtime is needed or published by this plan.

## Risks / Trade-offs

- [Clock call sites missed] → fake-clock tests cover sample/reset/loss/support/mesh age; all control/transport deadlines stay on wall time. No global clock monkey patch.
- [One-frame credit can slow high-rate input] → lossless ordered ingress takes priority; Buffering exposes stretched duration. Higher bounded credit is a later additive optimization, not silent dropping.
- [Seek state differs from full prefix] → explicit one-second causal warm-up, no fabricated support, neutral gesture barrier; no exact-history claim.
- [Consumer disappears during partial adoption] → revoke delivery, fail closed, force existing consumer/session retirement if reachable; never report restored live without ACK/fresh frame.
- [Optional mesh requires dual clocks] → preserve wall dispatch-age watchdog and input-age semantics separately, test both; input ACK is not mesh drawing evidence.
- [Prerequisites still moving] → first adopt their merged published host/format/activity contracts, keep C1–C9 stable, do not implement parallel pieces here.

## Migration Plan

No file or preset migration. New capability is additive and absent for unsupported consumers; retained replay keeps its historical profile/correction semantics. Update `docs/hands.md`, `docs/hand-provider-sessions.md`, correction and mesh clock docs to distinguish admitted v2 input from legacy playback; generated specs follow only this linked change. Disabling/rolling back the plugin releases source ownership through C7 and retains recordings unchanged. Old core/SDK continues to show unavailable rather than a partial replay. No app build or package gains this capability merely by copying a file.

## Open Questions for the person (non-blocking)

- Which real provider and optional processor should be used for the physical-device acceptance, and may an existing local recording be used privately? Default remains synthetic public fixtures with no private motion committed.
- Is bounded cold-start seek acceptable in practice for long-memory correction modules? Revision 2 deliberately promises safe one-second causal warm-up, not whole-history equivalence; any later demand for exact history is separate scope, not an unresolved implementation choice.

## Decisions made without another UX question

No loop, no speed control, capture-time pacing, half-open range, preserving Pause, selected-file release-before-selection, Stop retaining position, fresh-watermark realtime return and explicit bounded seek warm-up are specified above. The settled UX does not need to be reopened. Plan approval is still required before code changes.
