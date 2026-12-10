# Design

## Context

See proposal.md for motivation. This is piece 5 of the recorder split, **plan only**. All behavior below is proposed, not implemented or device-verified.

### Inspected authority and baseline

- Base inspected: `b5d4d58e37279cbe21053d7d2df8366351cbb0c5`. The merged `packages/plugin-api` has its v1 root/testing exports, but no recorded-source capability.
- Fetched `feature/ux-stream` / PR 177 at `d6513a6409c34a0d1bc9cf06b4655ebd8c39a7da`, read `openspec/changes/hand-recorder-capture-library/reference/{README.md,recorder-proposal.html,investigation.md}`, design and all spec deltas. That branch was not edited. Its eleven decisions override illustrative mock behavior, including the mock's loop. The task's five-piece split supersedes the reference's older three-PR grouping, not its UX.
- `packages/runtime/src/index.ts:327–350` creates private `HandFrameIngress`; `channel.onHands` pushes native frames directly into it. `hand-source.ts` gates native/WebXR/off and processing generation but has no recorded-source admission or replay clock.
- `native/host/src/main.cpp:199–204` publishes provider HANDS directly. `host_channel.cpp` uses newest-per-type maps in `Client.pending` and `lastFrames_`; writer and `pageExchange` drain by map key, not causal control/data order. A new message type alone would still coalesce/reorder recorded frames and seed old ones to reconnects.
- `hands-live.ts`, `hand-profile-control.ts`, native `hand_profile.h` provide profile ACKs bound to run/sequence/revision. They do not prove a specific document adopted a source. The runtime flushes profiles during `render`, which cannot be the only control path while paused.
- `frame-pause.ts` holds animation callbacks, not clocks or input callbacks. Hand sampling uses `performance.now() + displayLatencyMs`; Interactor has its own wall-clock default. Historical capture timestamps through `hostToPage` would expire, and pausing rAF alone would let replay race ahead.
- `HandFrameIngress.reset/onReset`, `HandInput.reset`, pointer cancellation and mesh invalidation provide useful cleanup pieces. The callback clears runtime hands, calls `interaction.update([])` and invalidates mesh; `HandInput.reset` emits end/lost events. There is no source-switch warm-up/event suppression or atomic app source adoption today.
- `hand-mesh-client.ts` has per-hand/settings tokens, pose generations, late-result checks and a wall-clock `now` for delivery age. Preserve these, adding source-bound reset through the app adapter rather than changing the processor protocol.
- `launch-context.ts` and panel `previewHandPolicy/previewHandProfile` propagate a native Launcher's run/profile to trusted panel preview descendants, with Hand-off checks. Query markers are useful routing context, not document authority.
- `cef_client.h`, `mesh_page_bridge.*`, `host_page_channel.h` are document-lifecycle precedent for **published packaged mesh**. Managed launches still have the ordinary channel; that bridge is neither a managed recorded-source gate nor a grant to reuse its packaged URL policy.
- `docs/hands.md`, `docs/hand-correction-plugins.md`, `docs/hand-mesh-protocol.md` and the hand-input/postprocessing specs confirm current-profile processing, named-preset lock and legacy correction-off exclusions. The latter must be narrowed explicitly, not ignored.

## Goals / Non-Goals

**Goals:** an additive managed-native adapter for the Hands-owned source capability, real app-side adoption proof, no mixed input or cross-document delivery, ordered bounded delivery, coherent hand time, safe interaction/mesh retirement and fresh realtime return in the same still-running app.

**Non-Goals:** owning or redesigning the recorded-input source contract, recording format, file iterator, scheduler or Hands adapter; provider selection/lease takeover; app simulation/time travel or rollback of world state; resetting arbitrary author-owned state; preset unlocking; app-authored integration; standalone packages, unmanaged hosts, browser-only previews, ordinary web visits or immersive WebXR replay; new transport controls, player, viewport, comparison UI, speed/loop options or camera/media replay.

## Decisions

### 1. Consume the Hands contract; no competing source interface

**Single source of truth:** PR 179, `feature/recorder-playback-hands`, commit `35622b57c4efe5f529c7aebcd50395be3a1c7861`, design section **SHARED CONTRACT — recordedHandInputV1 / revision 1**, C1–C8 ([immutable reference](https://github.com/timurproko/xrbuild/blob/35622b57c4efe5f529c7aebcd50395be3a1c7861/openspec/changes/hand-recorder-playback-hands/design.md)). Fetched and read this revision. It is published planning, not an implemented API. Its operations, identities, validation, limits, clocks, warm-up, transport state and failure rules are incorporated by reference, not copied into an app-owned source schema. Only a coordinated owner revision can change them.

The adapter uses C2's `targetEpoch` to bind the actual managed host/run and maps `consumerEpoch` to the authoritative run/document/runtime incarnation, including Launcher-child identity. Host-private route/role associations add the transport fences in decision 3 without adding plugin-facing identity fields. C1 publishes the shared API/validators and neutral runtime seam; implementation must use those merged exports rather than private ingress imports.

**One-by-one audit of the original ten required facts:** Status means planning-contract coverage, not implementation/test completion.

| # / required fact | Status / revision-1 evidence | App-plan reconciliation or remaining request |
| --- | --- | --- |
| 1 — exports, negotiation, descriptors and reasons | **satisfied** — C1, C2, C8 define package/browser/core boundaries, capability v1, descriptors and classified availability | Use the owner's published entries and C8 codes; concrete export symbols are implementation deliverables, not a second API here |
| 2 — lease/identity, retirement, idempotency and adoption receipts | **satisfied** — C2–C4, C6–C7 bind request/target/consumer/lease/timeline, commands, receipts and terminal retirement | Bind native run/document/child authority internally to those identities; reconcile uncertain results through shared state rather than blind retry |
| 3 — checked packets, original clocks/sequences, empty/gap semantics | **satisfied** — C2, C4–C5 cover complete raw observations, provenance and equal captures/publication ordering | Reuse the single checked frame/clock declarations; no HANDS-layout or codec fork |
| 4 — credits, limits, contiguous consumption and deadlines | **satisfied differently** — C3–C4 specify a single unconsumed-frame slot rather than a multi-frame window, including consumption/duplicate/deadline rules | Narrow native lane to that slot and reserved controls; the 200-frame test cycles credits, never queues 200 raw frames |
| 5 — clock ownership, mapping, frontier, prediction and stalls | **satisfied differently** — C4–C5 define the mapped sample time and due-frame frontier rather than a separate display-latency allowance | Use exactly that sample time, not the current app's additional display-latency lead; Buffering stretches wall duration |
| 6 — Pause authority, ordering, ACK and wall liveness | **satisfied differently** — C3–C5, C7 require controls while paused and a seek preview after ACK, not an unchangeable held image | Add a hand-only preview/reset repaint outside held app rAF without stepping app simulation; retain wall watchdogs |
| 7 — range, causal warm-up, discontinuities and outward suppression | **NOT satisfied** in full — C2/C6 give range, bounded one-second causal warm-up and pinch/grab re-arm, but omit contact-driven activation re-arm | **BLOCKING R1** below; do not substitute a managed-only source rule |
| 8 — release/end/failure, freshness and owner loss | **satisfied** — C3, C6–C7 give reset ACK, awaiting-realtime, release watermarks, post-Resume freshness and owner retirement | Old consumer unreachable means cleanup unverified, not restored realtime; preserve Pause and keep live draining |
| 9 — processing generations and geometry/configuration reset | **satisfied** — C6–C7 retire timeline/input state while preserving profile, correction failure/bypass policy and mesh/settings | Reuse those boundaries; retain app-specific late-result/document fences |
| 10 — reusable conformance fixtures and scheduler injection seam | **NOT satisfied** as a reusable handoff — C1 and the acceptance section plan helpers/fake targets, but identify no shared fixture/harness or test clock/consumer injection surface for both adapters | **FOLLOW-UP R2** below; test sharing is not an implemented capability or a new source operation |

**Requests for the coordinator to relay to the contract owner:**

- **BLOCKING R1 — C6/C7 contact re-arm:** clarify in an owner-coordinated contract revision that no contact-driven activation begins solely because the first visible pose after adoption/seek/range reset is already inside an activation region. Specify exit/retraction and subsequent eligible re-entry for poke/volume contacts, alongside pinch/grab neutrality, and cover both Hands and managed adapters with the same fixture. Evidence: `packages/runtime/src/interaction/core/interactor.ts`, volume candidate at lines 596–607, engages from overlap count without pinch/grab; poke arming/modal-behind behavior is at lines 556–583. Suppressing warm-up events alone does not disarm the first visible contact. If the owner intentionally permits immediate contact activation, relay that explicit decision for person review; do not silently weaken this app plan or implement an adapter-only contract fork.
- **FOLLOW-UP R2 — shared testing handoff:** designate the common generated traces/oracles and a reviewed test-only clock/consumer-driving seam through the published testing/runtime boundary, so both adapters exercise C1–C8 using identical schedules. The acceptance section names future tests, not that reusable handoff. This can be an implementation/testing agreement without new public source operations; it is not a transport-schema blocker.

The previous unpublished-contract blocker is replaced by this audit. R1 remains an implementation gate; R2 must be arranged before cross-adapter acceptance can claim shared-fixture parity. Reference the owner's next coordinated revision if R1 is resolved; never amend C1–C8 in this branch.

### 2. Eligible target means the actual running native consumer

The panel adapter attaches to the exact owned active managed built/dev host, not the selected project row or a discovered channel URL. It requires a Hand-enabled effective launch policy, current host support, trusted active top-frame app membership and a compatible runtime registration. Debug's hidden diagnostic host, icon rendering, Hand-off descendants, unsupported runtimes and unmanaged/offline/browser-only contexts remain ineligible with bounded reasons.

Registration says **capable**, not **Playing**. It is issued only once the runtime source gate/reset/clock hooks and current applied profile are ready. Optional correction/mesh preparation or failure remains optional under the target's existing policy; it must not make all replay depend on mesh readiness. Provider detection freshness is a capture prerequisite, not a replay prerequisite: replay can supply hands to a compatible running app with no current hand detected. Nothing in discovery/Play acquires a tracker or changes its source.

Host metadata must keep Hand-off authoritative even if page bootstrap/query data disagrees. Older host vs newer runtime and newer host vs older runtime both refuse new playback without disrupting ordinary supported live input. Guidance distinguishes Rebuild host from Rebuild/relaunch app, Hand disabled and No compatible running target. No automatic migration or fallback to Hands.

Alternative rejected: enable Play from `runner.busy`, SDK package version, profile ACK or first channel connection; none proves the intended current consumer exists.

### 3. Host-authoritative document/consumer binding and fences

Add a neutral managed-input document authority, separate from optional mesh admission. The host owns run instance plus actual owning browser/top frame and a monotonic document generation. The panel resolves permitted root/Launcher descendant app routes from existing checked run/catalog state; CEF verifies the actual loaded top-frame URL/route and launch membership. A page may request registration but cannot choose its authority from `app-native-root`, copied run IDs, Origin alone or self-reported URL. No wildcard origins or relaxation of browser policy.

A native-private document registration grant ties one runtime consumer instance to that current document. Registration, adoption commands, source frames, consumption receipts and release all carry/check the equivalent run/document/consumer/source-operation generations. These are app-adapter associations of the shared contract, not a new public source schema. A runtime disposed/recreated in the same document gets a new consumer and invalidates the old one; two simultaneous runtimes cannot both own the source. Panel observers are not app consumers and cannot fabricate a consumer ACK through the ordinary profile/control path. Enforce roles at routing, not by trusting an ACK field.

Reuse/refactor neutral CEF lifecycle and private grant mechanics where appropriate, without making managed input require mesh or expanding the published-package grant. The controller endpoint stays bound to its owned host; page grants stay in native document context, not URLs, logs, portable profiles, files or packages. Ordinary live channel compatibility may remain, but the new ordered lane and adoption receipts are available only to the registered document consumer.

**Conservative transition policy:** top-frame navigation/redirect, reload, history/fragment route transition, context loss, renderer death, reconnect, consumer replacement, host exit and run replacement retire replay before replacement dispatch. Even a trusted Launcher child or return to the exact same app starts realtime/ineligible until fresh registration; playback never auto-transfers or resumes. A compatible child then becomes eligible for a new explicit Play; an old or Hand-off child cannot inherit it. Retire only affected replay/input associations, not the owning app, provider lease or unrelated mouse/controller state. Route metadata and inherited profile/provider remain the existing launch policy.

Alternative rejected: retain replay across Launcher navigation under one run ID. It creates a window where an old child ACK or pose can feed a replacement app.

### 4. Adoption is a cancellable transaction at the runtime gate

Use C2–C3's operations, states and receipts directly. The host bridge adds routing/authority checks, not a second source state machine.

1. Play pins the existing selected clip/range and the advertised target generation. Acquire the shared exclusive operation; capture and replay cannot overlap. Host validates target/controller identity before forwarding.
2. At a control barrier outside rAF, the runtime verifies effective Hand policy, current profile readiness and all generations. It excludes live delivery, retires pre-switch input/interaction/mesh state and installs the shared clock/source gate. No recorded pose is processed until the required reset/adoption boundary completes.
3. Only the exact registered runtime emits C3's positive adoption receipt after committing that gate. The host validates and relays it; credit then permits warm-up, not a claim of Playing. C6's warm-up-complete ACK is required before Playing/Paused. Neither receipt proves GPU drawing or mesh readiness. A write/queue/profile ACK is never success.
4. Use C3's ACK deadlines and C4's progress rules, not an app-specific source timeout. Missing consumer registration stays unavailable until a valid current registration appears. Stop/cancel, timeout, lost controller or navigation invalidates the bound identities and releases safely even if a late ACK arrives. A runtime may have switched before its ACK was lost: rollback/release is idempotent and fenced at host and runtime, not merely a panel rejection. Unreachable consumer cleanup remains explicitly unverified rather than claiming realtime restoration.
5. Release/Stop is serviced while renderer-paused. It cannot wait for the next render or final data credits. Completion distinguishes fenced recorded input from an actual fresh live pose; while awaiting live data show the contract's honest return status, not a restored cached hand.

Watchdogs/registration control continue outside app rAF. Existing frame heartbeats pause with rendering and cannot be the sole consumer liveness proof. A bounded independent consumer/control heartbeat uses wall time. Permanent blockage eventually revokes the host lane; late callbacks cannot revive it.

### 5. Ordered bounded host delivery, not a new coalesced message type

Keep ordinary realtime eyes/HANDS/status/debug latest-wins behavior. Implement C4's single unconsumed-frame slot through a dedicated consumer-scoped host lane, not a multi-frame raw FIFO or enlarged credit window. Controls/retirement have reserved bounded routing independent of the pose slot. The native writer and page bridge carry C2's identities/receipts unchanged and apply C4's validation, duplicate reconciliation and consumption point; transport send is never credit return. No independent wire identifiers or raw-frame limits are specified by this adapter plan.

The native writer and native page exchange/pipe paths must explicitly support this lane. It cannot pass through `pending[type]`, map-key ordering or `lastFrames_`. Do not broadcast recorded packets to every channel observer, replay an old adoption receipt or seed recorded data to a newly connecting document. Clear the appropriate queued live HANDS seed when changing ownership; the runtime gate is still the final exclusion check for live packets already in flight.

Cancellation/retirement must bypass a full data queue without breaking safety: invalidate the old generation first, purge its undelivered data, then deliver reset/release control with bounded reserved capacity. A missing sequence, invalid packet, exhausted bound, consumer stall or transport loss applies the shared fail/backpressure policy and a visible reason; no drop-oldest/drop-newest continuation and no unbounded buffering. Acquisition callbacks never await this lane; native live acquisition and raw publication observation remain independent.

Profile/geometry configuration and source controls need an explicit barrier association, not assumed ordering between separate sockets. Apply a supported run-only geometry/correction edit with its existing reset and current source-clock time before subsequent captures use it; appearance-only edits remain non-resetting. Stop and target retirement preempt pending optional preparation. Optional mesh keeps its existing newest-pending sampled-pose policy; ordered raw delivery does not require lossless mesh inference.

### 6. Coordinate the app's hand time, not the app's whole simulation

Use C5's input-clock mapping and sample time directly, including C4's due-frame frontier; do not add the runtime's current `displayLatencyMs` to recorded sample time past that frontier. Inject that input clock into correction capture/arrival/sample, SDK smoothing/prediction/debounce/support ages and hand-specific interaction timing. C4–C5 own all gap/equal-capture/Buffering rules; no alternative app pacing or QPC remapping is defined here.

Use a hand-time accessor in the runtime and hand interaction timing rather than replacing `performance.now`, global timers, rAF timestamps, the app's animation clock, eyes or controllers. Ingress correction arrival/freshness assumptions and geometry-reset time also need the same domain; merely swapping `handSampleMs` is insufficient. Preserve native gesture flags and confidence. Paused replays freeze hand sample/support/interaction time and the plugin's position, not wall-clock transport/preparation/watchdog budgets. Pause/resume ACKs establish an ordered boundary; paused duration never becomes a skip or catch-up burst.

Route the existing top-bar Pause through C5's coordinator before releasing/resuming held app rAF callbacks. Ordinary Pause holds the current image, but C5 requires acknowledged seek preview while paused and recorded-pose clearing at release/end. Add a runtime-owned hand-preview/reset repaint using the last scene/camera without advancing app component callbacks, simulation, interaction events or unrelated input. This is a controlled redraw inside the same viewport, not a player or global Resume. Adoption/reset/Stop/control heartbeat remain outside app rAF; paused Play and transport Stop preserve Pause. C7 prevents drawing live input until Resume and requires a fresh post-Resume capture. Actual CEF acceptance must prove the repaint path rather than accepting stale GPU pixels as cleanup.

Mesh uses the final sampled **recorded** pose and mapped hand observation ages; its network/result-age watchdog remains wall-clock. Do not feed frozen virtual time into `HandMeshClient.now`, which would falsely freshen late fits. Source/seek/release invalidates local in-flight associations, topology and held surfaces through the existing generation/token machinery; new source output cannot be matched just by reused numeric hand ID. No mesh setting, processor protocol, preset or provider change is necessary for source switching.

Alternative rejected: globally virtualize the app clock or feed historical QPC straight through `hostToPage`. The former changes the app itself; the latter fails freshness and Pause.

### 7. Atomic source/reset and causal warm-up inside the app

Insert the shared gate immediately before `HandFrameIngress.push` correction/geometry, not after HandInput or drawing. All existing target profile/correction/filter/native-gesture/mesh choices remain authoritative and geometry applies once. Use deliberate core runtime exports for the adapter, never publish the private ingress as a plugin hook.

At adoption, seek/range discontinuity, source failure, release and document retirement:

- Fence old input and async replies first; reset correction history, filter/prediction velocity, support ages, capture debounce and hand identity associations without treating a source switch as a fresh application run that clears unrelated failure policy.
- Cancel SDK hand-origin DOM pointer presses without click; release direct hand grabs/drags as lost/cancelled, clear hover/edge/release-grace memory and standard visuals; invalidate held/topology/in-flight mesh associations. Leave actual mouse/keyboard/controller holds untouched. Audit `interaction.update([])` plus `HandInput.reset` event order rather than assuming it covers every downstream listener.
- Delegate causal seek/range warm-up and its bounds to C6, including its **one-second prefix**, explicit cold-start approximation and no future fitting. Do not initialize from the whole clip prefix or claim whole-history equivalence. Connect outward public gesture/interaction/pointer/visual/mesh suppression and visible-timeline pinch/grab re-arm, including native flags, to that shared implementation. Contact-driven re-arm is the unresolved R1 request, not locally supplied contract semantics.
- Ordinary consecutive recorded captures after re-arm use the existing gesture and interaction path normally. Source switching is not an interaction recorder; it does not replay saved UI events or undo prior app actions.

`HandInput` event subscribers and arbitrary app code can maintain their own state. The runtime guarantees cleanup of its owned pipeline and truthful end/lost notifications, not a rollback of app-authored world state or external side effects. Document this limit; do not invent a universal application reset API.

### 8. Return to fresh realtime without taking acquisition ownership

Apply C7's live mute/draining and return watermarks in the host adapter, retaining normal live validation, clock synchronization and acquisition heartbeats even though viewport admission is muted. Do not confuse zero live ingress during replay with a target liveness timeout. The native bridge clears queued HANDS seeds and enforces the shared sequence/capture-time/freshness fence before passing a new live publication to runtime ingress. If release occurs while paused, keep live draining muted and apply C7's additional post-Resume capture fence; neither a pre-release nor a paused-period buffered pose is eligible. Release/reset ACK means awaiting-realtime, not detected live hands.

If the provider is absent, stalled or has failed, the app stays running with no hands and a bounded real reason until fresh data arrives under its existing acquisition policy. Do not restart hardware, choose Synthetic, resolve another provider or stop/relaunch the app to make return look successful. Source or app lifecycle retirement remains authoritative and cannot be concealed by recorder status. If the panel/plugin disappears, the host/runtime revocation path still excludes recorded frames and safely waits for realtime; no browser-owned drawer timer is the safety mechanism.

### 9. Existing plugin transport and preset policy only

After app conformance passes, register the managed adapter behind the same C1–C2 capability. Reuse the embedded recorder's reader/scheduler, C6 selection/range/position/end behavior, C7 activity exclusion and single drawer transport without copying their implementations. In particular **no looping** is advertised. Target updates use the existing contribution host, not DOM queries, an app iframe or an alternate panel service owned by the plugin. C8's codes/guidance retain the shared ordering; older host/runtime refinements stay transport-specific reasons, not new source codes.

The target's current launch preset and acknowledged run-only overrides remain active across source changes. The named-preset control stays locked; comparing another preset requires supported live overrides or Stop/relaunch. No recorded profile is applied, no file rewrites occur, and no UI layer chooser is added. Reconcile `docs/hands.md`/correction documentation so current-target raw input is distinguished from retained v1 `.xrbhands`/native/CSV/media replay. The postprocessing delta narrows only the applicable legacy exclusion; builds/publications still omit correction as today.

## Dependencies and merge order

| Piece | Owner boundary | Relationship to this change |
| --- | --- | --- |
| 1 — PR 177, `feature/ux-stream` | Plugin activation, header/console slots, recorder library/settings/drawer | Reuse actual published browser/Node context and UI; no edits to that branch |
| 2 — raw native tap | Provider publications before latest-wins in host/headless | Source provenance/capture fixture input; replay must not become a raw publication or enable capture |
| 3 — capture wiring | Durable v2 files from real owned publications, deadline/save | Provides the real library that piece 5 consumes; no alternate codec/storage here |
| 4 — PR 179, `feature/recorder-playback-hands` | Pinned shared revision 1 C1–C8, clock/gate/reset, reader/scheduler and Hands adapter | Published planning dependency audited above; implementation/merge dependency remains, with R1 to resolve and R2 test handoff to arrange |
| 5 — this change | Managed host/runtime admission, ordered bridge, app integration | Last consumer adapter; cannot advertise working app playback before completion |

The conservative integration order is 175 (already present) → 1 → 2 → 3 → 4 → 5. Pieces 1/2 may develop independently and piece 4 may prove its contract with fixtures before capture wiring, but piece 5's final integration/merge follows all four. Planning stays on its own default-branch-lineage branch, not stacked by cherry-picking another worker's in-flight implementation. Reconcile only actual overlaps after dependencies land; shared contract and any legacy-exclusion narrowing already finalized by piece 4 must be preserved rather than overwritten by this draft's baseline text.

**Approval gates:** person approves this app-side plan; coordinator obtains the owner's R1 resolution and any coordinated contract revision; implementation consumes the actually merged pieces 1–4. R2's test handoff must be arranged for shared-fixture acceptance. Publication of revision 1 resolves the old missing-contract dependency, not these gates or implementation approval.

## Targeted acceptance plan (no physical tracker)

All rows below are future implementation checks, not tests run by this planning pass. Use generated public raw fixtures with fixed hashes/expected traces; never commit user motion. Test-only counters/receipts are not product UI or ordinary raw-coordinate logs.

| ID / focused harness | Stimulus | Required evidence |
| --- | --- | --- |
| A — runtime/gate conformance | Same fixture as Hands: two labelled hands, scores/native flags, empty captures, unchanged repeated poses, irregular capture/publication deltas and a gap exceeding freshness | One processing pass per admitted publication in order, same current-profile result/gesture trace at identical sample times, original clocks preserved, transform once; gap expires hand support normally |
| B — controller/host/runtime handshake | Delay/drop/spoof adoption; copy run but change document/consumer; receive ACK after Stop/timeout; race two Play/capture requests | Never Playing on send/profile ACK; only exact adopted operation succeeds; lost-ACK rollback resets; at most one owner; no cross-consumer data |
| C — native channel and page bridge | Cycle 200 captures through the C4 single slot between renders; attempt sends without credit, identical/different retries, starve progress, reconnect and cancel occupied slot | C4 consume/duplicate/frontier rules hold without queueing the whole sequence; controls bypass the slot, acquisition remains unblocked, no map coalescing/order loss or reconnect seed/broadcast |
| D — fake-clock runtime and paused CEF repaint | Pause for 10 s during held input, Play/seek/Stop while paused, range end and delayed consumer | C5 freezes hand time without catch-up; paused seek paints acknowledged preview and release clears recorded drawing without app simulation/events; C7 requires post-Resume live capture; wall deadlines remain real |
| E — interaction/pointer fixture | C6 seek with prehistory longer than its bounded prefix, native/computed pinch/grab, poke/volume overlap (R1), dense prefix/timeout, held DOM/3D drag and reused IDs | Only C6's causal prefix is read; bound overflow fails rather than truncates; no historical outward events; visible gestures need neutral re-arm; R1's shared contact oracle must be resolved, not supplied locally |
| F — delayed mesh/correction fixture | Deliver result for previous source/seek/document after reset, change run-only geometry/correction while replaying, use None/healthy/failing mesh | No old geometry/support/pose accepted; new mesh consumes recorded final pose; input trace independent of mesh; saved preset unchanged; appearance-only edits do not reset |
| G — actual CEF managed fixture app | Built and dev launch; Launcher → compatible child → nested child → return; old/Hand-off child; reload, redirect, route/fragment, reconnect, iframe/popup and renderer loss | Native document authority retires before late dispatch/ACK/reply; no automatic continuation; only a newly registered allowed current document is eligible for explicit Play; inherited provider/profile unchanged |
| H — fresh-live return | Live producer keeps publishing/draining with distinguishable poses during replay and paused release, then stalls/fails and recovers empty/nonempty | No muted input enters ingress/mesh or causes false live-consumption timeout; C7 release/Resume watermarks reject buffered captures; unreachable cleanup is not restored realtime; provider start/stop counts unchanged |
| I — plugin/drawer integration | Select same clip/range with Hands then managed app; old host/runtime/disabled/unmanaged/Debug targets; plugin disable/controller loss | One shared transport/scheduler and exact availability reasons; capture refused during replay; state/position follows adoption/consumption; no new player or viewport; missing target never claims success |

Arrange R2's common public generated traces/oracles and reviewed test-driving seam with piece 4, then run them through both adapters; no shared fixture kit or clock/consumer injection export exists merely because its tests are planned. Compare full-start traces and identical C6-bounded warm-up schedules, never warm-start output against unbounded full-history state. Extend the existing focused `packages/sdk/test/{channel,hand-source,hand-profile-runtime,pointer,interaction-core}.test.ts`, runtime correction/mesh tests, panel host/Launcher fixtures and plugin API boundary tests where behavior is shared. Add app-specific test files such as `managed-recorded-input.test.ts` (runtime), `recorded-input-app.test.ts` (panel), an isolated CEF fixture app and a **filtered/new native test target** for recorded lane/document routing. Existing `host-tests.exe` generally runs all host tests; do not call it targeted coverage without adding a filter. Use the repository's existing browser fixture style and scratch output outside the working copy for this task.

Planned focused commands once files exist (not claims that they run today):

- `pnpm --dir packages/runtime exec tsx --test test/managed-recorded-input.test.ts` plus the specific changed existing runtime files.
- `node --test packages/control-panel/test/recorded-input-app.test.ts` and the new managed playback browser fixture only.
- `node --test packages/sdk/test/channel.test.ts packages/sdk/test/hand-source.test.ts packages/sdk/test/pointer.test.ts packages/sdk/test/interaction-core.test.ts` when those paths change.
- Build/run only the added filtered native recorded-input target and explicit managed CEF fixture; record exact compiler/run commands and binary revision at implementation time. A draft CI leak-fixture build is not native/CEF acceptance.
- Run the recorder plugin's focused app-adapter tests through the owning embedded workspace's existing isolated test lane; resolve its real command after piece 1/4 land, without inventing a current package script.

### Real-device checks (separate evidence, not replaced by fixtures)

With explicitly started tracking and an installed optional correction/mesh processor, record a local short raw clip, keep a real managed Hand app running, adopt it, Pause/seek/Stop/end and navigate Launcher children. Observe no visible old mesh/hold, current target adjustments/correction and normal fresh live return with no extra device open/close. Repeat with tracker disconnected or stalled before Stop: target continues empty, no hardware auto-start or substitute. Verify physical provider publication clocks/cadence and optional processor behavior; fixture equivalence cannot establish tracking accuracy, actual device lease cleanup or real mesh runtime readiness. No installation/download, production publication or private motion export is authorized by this plan.

## Risks / Trade-offs

- [R1 contact re-arm absent from revision 1; R2 reusable testing handoff unspecified] → Relay precise requests to the owner, keep R1 as an implementation gate and arrange shared tests; no adapter-only contract fork.
- [Ordering across control sockets and latest-wins queues] → Dedicated consumer lane, generation barriers and end-to-end credits; preserve ordinary live behavior.
- [Paused app controls or repaint depend on held rAF] → Separate control/liveness service and one-shot hand preview/reset redraw without app simulation; CEF acceptance must show C5 behavior; unreachable cleanup remains unverified.
- [Clock-domain leakage] → Audit correction arrival/sample, SDK, Interactor and mesh separately; wall-time watchdogs never freeze with replay.
- [Application-specific state survives] → Guarantee owned input cancellation, not undoing arbitrary author logic or side effects.
- [CEF fixtures unavailable on this machine] → Report missing native/device evidence explicitly; source/Node tests alone cannot certify document isolation or real hardware.
- [Broad legacy-spec overlap with piece 4] → Reconcile the final delta after its merge, preserve old-format/distribution scenarios and avoid reverting an already narrowed exclusion.

## Migration Plan

After the approval/dependency gates, implement outcome by outcome as listed in tasks.md. Rebuild the affected host/runtime and app bundle explicitly; old bundles stay live-compatible but replay-ineligible with guidance. No stored file or preset migration. Enable managed target advertising last, only once the adapter and actual managed CEF fixture pass. Rollback removes that advertised target, revokes active replay and returns through fresh-live reset; leave recordings and saved presets untouched. Never ship a runtime that accepts frames without the matching host/source contract.

## Open Questions for the person (separate from engineering decisions)

R1 is an engineering contract request for the coordinator to relay, not permission for an app-local behavior change. Optional person review requests that do not alter this plan's scope:

- Which existing managed app should be the additional human acceptance example after the deterministic fixture app?
- Is there a preferred bounded wording for the no-fresh-realtime condition? Default to the existing shared source-status wording, not a new dialog or indicator.

Conservative stop-on-navigation, preset lock, no hardware start, current-profile authority, native-only first integration and no automatic replay continuation remain adapter decisions. C1–C8 revision 1 owns bounded one-second causal warm-up, position/range/selection semantics and no loop. R1/R2 and any owner-coordinated revision remain tracked separately from person-facing preferences.
