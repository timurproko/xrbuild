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

Piece 4 (`feature/recorder-playback-hands`, its draft PR) owns `recordedHandInputV1`: target discovery and source lease, adopt/ACK, credits/order, clocks, Pause/seek/range, warm-up/reset, release/fresh-return and failure semantics. These names describe the expected seam from PR 177, not a local schema definition. The app adapter translates that published seam to host/runtime operations. No alternate plugin-facing methods, duplicate validator or renamed local contract will be introduced here.

Initial investigation and the pre-publication recheck of `git ls-remote --heads origin feature/recorder-playback-hands` and its open PR query both returned no branch/PR. The source contract therefore cannot yet be certified. This is a conditional app-side plan: before implementation, fetch that branch once published, read its contract section and pin its SHA/PR here. Implementation is blocked on contract reconciliation, not permitted to guess.

**Exact information needed from piece 4:**

| Needed contract fact | Why the managed adapter needs it |
| --- | --- |
| Published export paths, version negotiation, target descriptor and unavailable reasons | Add managed-native support to the same capability without private imports or inferring support from a running flag |
| Opaque target/source lease identity and retirement, command idempotency, adoption success/failure receipt and consumer identity extension | Bind every app command, ACK and packet to the actual run/document/consumer; cached profile ACK is insufficient |
| Packet validation and original capture/publication clocks, source/publication sequence and empty/gap semantics | Preserve original evidence; carry all admitted captures through unchanged processing rather than reinterpreting a file |
| Credit units, byte/frame/batch limits, contiguous consumption watermark and deadlines | Implement bounded ordered native queues and distinguish sent, queued and actually consumed |
| Clock ownership, epoch/seek mapping, scheduling frontier, latency prediction bound and stalled-delivery policy | Keep the app's sample/interaction time from running ahead of delivered captures or jumping on resume |
| Pause authority, acknowledgement and ordering against frames/Stop; liveness clock | Freeze replay while retaining real wall-clock watchdogs, including adoption while renderer-paused |
| Range endpoints, causal pre-roll/warm-up completion, seek/range retirement and outward-event suppression | Reuse exactly the Hands behavior, especially an In point inside a pinch or a recorded gap |
| Release/end/failure receipt, post-release live freshness fence, plugin disconnect/disable behavior | Restore only fresh realtime, never a cached HANDS frame or implicit hardware start |
| Processing/source generation and geometry/configuration reset interaction | Keep temporary live overrides and late mesh/correction results correctly associated |
| Adapter conformance fixtures and scheduler injection seam | Run identical traces against Hands and app adapters rather than duplicate expected behavior |

If the contract requires renderer-local direct ingress access, lacks delayed remote adoption/credits, assumes a Hands page identity, cannot freeze the app's hand time independently of wall liveness, or allows only run-bound ACKs, that is a **BLOCKING finding for the coordinator to relay to piece 4**. Request an amendment there; do not fork it here. Exact wire identifiers and queue constants are pinned only after that contract exists. App-specific document authority and transport policy below can be planned independently.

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

Use the source contract's states/receipts. Conceptually the adapter passes from live/capable to pending adoption, then recorded (possibly paused), then releasing/waiting-fresh-live or retired. Those labels explain the adapter, not a second API state machine.

1. Play pins the existing selected clip/range and the advertised target generation. Acquire the shared exclusive operation; capture and replay cannot overlap. Host validates target/controller identity before forwarding.
2. At a control barrier outside rAF, the runtime verifies effective Hand policy, current profile readiness and all generations. It excludes live delivery, retires pre-switch input/interaction/mesh state and installs the shared clock/source gate. No recorded pose is processed until the required reset/adoption boundary completes.
3. Only the exact registered runtime emits the positive adoption receipt, after committing that gate. Host validates and relays it; only then may the plugin report Playing/Paused and deliver credited captures. It is adoption evidence, not proof pixels were rendered. A write/queue/profile ACK is never success.
4. Pending adoption uses the shared contract's finite wall-clock allowance once published; do not invent a separate source timeout here. App capability registration has a proposed independent three-second observation window, after which missing support is unavailable until fresh registration. Stop/cancel, timeout, lost controller or navigation invalidates the operation generation and releases safely even if a late ACK arrives. A runtime may have switched before its ACK was lost: rollback/release is therefore idempotent and fenced at host and runtime, not merely a panel rejection.
5. Release/Stop is serviced while renderer-paused. It cannot wait for the next render or final data credits. Completion distinguishes fenced recorded input from an actual fresh live pose; while awaiting live data show the contract's honest return status, not a restored cached hand.

Watchdogs/registration control continue outside app rAF. Existing frame heartbeats pause with rendering and cannot be the sole consumer liveness proof. A bounded independent consumer/control heartbeat uses wall time. Permanent blockage eventually revokes the host lane; late callbacks cannot revive it.

### 5. Ordered bounded host delivery, not a new coalesced message type

Keep ordinary realtime eyes/HANDS/status/debug latest-wins behavior. Add a dedicated source-operation FIFO with the shared credit/size bounds. Admission, captures, Pause/seek/range barriers, end/release and receipts preserve causal order for this one consumer. A credit is returned at the contract's consumption point after app validation/ingress processing, never when socket send succeeds. Original recording/publication sequence is separate from channel's mixed u32 header sequence.

The native writer and native page exchange/pipe paths must explicitly support this lane. It cannot pass through `pending[type]`, map-key ordering or `lastFrames_`. Do not broadcast recorded packets to every channel observer, replay an old adoption receipt or seed recorded data to a newly connecting document. Clear the appropriate queued live HANDS seed when changing ownership; the runtime gate is still the final exclusion check for live packets already in flight.

Cancellation/retirement must bypass a full data queue without breaking safety: invalidate the old generation first, purge its undelivered data, then deliver reset/release control with bounded reserved capacity. A missing sequence, invalid packet, exhausted bound, consumer stall or transport loss applies the shared fail/backpressure policy and a visible reason; no drop-oldest/drop-newest continuation and no unbounded buffering. Acquisition callbacks never await this lane; native live acquisition and raw publication observation remain independent.

Profile/geometry configuration and source controls need an explicit barrier association, not assumed ordering between separate sockets. Apply a supported run-only geometry/correction edit with its existing reset and current source-clock time before subsequent captures use it; appearance-only edits remain non-resetting. Stop and target retirement preempt pending optional preparation. Optional mesh keeps its existing newest-pending sampled-pose policy; ordered raw delivery does not require lossless mesh inference.

### 6. Coordinate the app's hand time, not the app's whole simulation

Consume piece 4's original-clock mapping and replay clock without redefining its formula or gap rules. Preserve original provider capture/publication clocks and sequences as provenance; provide mapped capture/sample time consistently to correction, SDK smoothing/prediction/debounce/support ages and hand-specific interaction grace. Sampling must respect the contract's delivery frontier so a slow lane cannot age hands ahead of its admitted data or jump to catch up silently.

Use a hand-time accessor in the runtime and hand interaction timing rather than replacing `performance.now`, global timers, rAF timestamps, the app's animation clock, eyes or controllers. Ingress correction arrival/freshness assumptions and geometry-reset time also need the same domain; merely swapping `handSampleMs` is insufficient. Preserve native gesture flags and confidence. Paused replays freeze hand sample/support/interaction time and the plugin's position, not wall-clock transport/preparation/watchdog budgets. Pause/resume ACKs establish an ordered boundary; paused duration never becomes a skip or catch-up burst.

The existing top-bar Pause still holds the app renderer and last drawn image. During recorded input it additionally requests the shared replay pause; Resume does not release held rAF callbacks until the source-clock barrier is installed. While paused, adoption/reset/Stop/control heartbeat still work; a Play accepted into an already paused app stays paused until Resume. Internal cleanup does not promise to repaint the GPU image until rendering resumes. Stop does not unpause or restart the app. A hidden/suspended consumer backpressures or fails under the contract; it does not fast-forward a recording on visibility return.

Mesh uses the final sampled **recorded** pose and mapped hand observation ages; its network/result-age watchdog remains wall-clock. Do not feed frozen virtual time into `HandMeshClient.now`, which would falsely freshen late fits. Source/seek/release invalidates local in-flight associations, topology and held surfaces through the existing generation/token machinery; new source output cannot be matched just by reused numeric hand ID. No mesh setting, processor protocol, preset or provider change is necessary for source switching.

Alternative rejected: globally virtualize the app clock or feed historical QPC straight through `hostToPage`. The former changes the app itself; the latter fails freshness and Pause.

### 7. Atomic source/reset and causal warm-up inside the app

Insert the shared gate immediately before `HandFrameIngress.push` correction/geometry, not after HandInput or drawing. All existing target profile/correction/filter/native-gesture/mesh choices remain authoritative and geometry applies once. Use deliberate core runtime exports for the adapter, never publish the private ingress as a plugin hook.

At adoption, seek/range discontinuity, source failure, release and document retirement:

- Fence old input and async replies first; reset correction history, filter/prediction velocity, support ages, capture debounce and hand identity associations without treating a source switch as a fresh application run that clears unrelated failure policy.
- Cancel SDK hand-origin DOM pointer presses without click; release direct hand grabs/drags as lost/cancelled, clear hover/edge/release-grace memory and standard visuals; invalidate held/topology/in-flight mesh associations. Leave actual mouse/keyboard/controller holds untouched. Audit `interaction.update([])` plus `HandInput.reset` event order rather than assuming it covers every downstream listener.
- Consume the contract's causal warm-up captures with outward hand gesture/interaction/pointer events and mesh dispatch suppressed. No historical click/drag can mutate the app during seek. Re-arm at its defined completion; a hand already pinching/grabbing or penetrating a poke target at a discontinuity must not synthesize a fresh press until an eligible release/exit and new gesture/contact. This includes native flags, not only computed debounce.
- Ordinary consecutive recorded captures after re-arm use the existing gesture and interaction path normally. Source switching is not an interaction recorder; it does not replay saved UI events or undo prior app actions.

`HandInput` event subscribers and arbitrary app code can maintain their own state. The runtime guarantees cleanup of its owned pipeline and truthful end/lost notifications, not a rollback of app-authored world state or external side effects. Document this limit; do not invent a universal application reset API.

### 8. Return to fresh realtime without taking acquisition ownership

During replay keep the existing provider lease/lifecycle unchanged and mute only its app delivery. A live provider may continue publishing/being observed, but cannot update recorded tracks, raw comparison, gestures or mesh. On Stop, range end, failed adoption or operational failure, retire recorded generations and reset first, then admit a validated live publication generated after the return fence and fresh under the existing policy (250 ms at the inspected baseline). A held host `lastFrames_` value, a live packet buffered during replay or recording's last pose cannot satisfy return.

If the provider is absent, stalled or has failed, the app stays running with no hands and a bounded real reason until fresh data arrives under its existing acquisition policy. Do not restart hardware, choose Synthetic, resolve another provider or stop/relaunch the app to make return look successful. Source or app lifecycle retirement remains authoritative and cannot be concealed by recorder status. If the panel/plugin disappears, the host/runtime revocation path still excludes recorded frames and safely waits for realtime; no browser-owned drawer timer is the safety mechanism.

### 9. Existing plugin transport and preset policy only

After app conformance passes, register the managed adapter behind the same published capability. Reuse the embedded recorder's file validation, scheduler, range semantics, exclusive capture/replay lease and single drawer transport. Target discovery/current state updates use the existing contribution host, not DOM queries, an app iframe or an alternate panel service owned by the plugin. Selection or range changes follow piece 4's behavior, not a second app-specific scheduler.

The target's current launch preset and acknowledged run-only overrides remain active across source changes. The named-preset control stays locked; comparing another preset requires supported live overrides or Stop/relaunch. No recorded profile is applied, no file rewrites occur, and no UI layer chooser is added. Reconcile `docs/hands.md`/correction documentation so current-target raw input is distinguished from retained v1 `.xrbhands`/native/CSV/media replay. The postprocessing delta narrows only the applicable legacy exclusion; builds/publications still omit correction as today.

## Dependencies and merge order

| Piece | Owner boundary | Relationship to this change |
| --- | --- | --- |
| 1 — PR 177, `feature/ux-stream` | Plugin activation, header/console slots, recorder library/settings/drawer | Reuse actual published browser/Node context and UI; no edits to that branch |
| 2 — raw native tap | Provider publications before latest-wins in host/headless | Source provenance/capture fixture input; replay must not become a raw publication or enable capture |
| 3 — capture wiring | Durable v2 files from real owned publications, deadline/save | Provides the real library that piece 5 consumes; no alternate codec/storage here |
| 4 — `feature/recorder-playback-hands` | Recorded-source contract, clock/gate/reset and plugin reader/scheduler, Hands adapter | Hard design/implementation dependency; reconcile exact contract before approval to implement and reuse conformance tests |
| 5 — this change | Managed host/runtime admission, ordered bridge, app integration | Last consumer adapter; cannot advertise working app playback before completion |

The conservative integration order is 175 (already present) → 1 → 2 → 3 → 4 → 5. Pieces 1/2 may develop independently and piece 4 may prove its contract with fixtures before capture wiring, but piece 5's final integration/merge follows all four. Planning stays on its own default-branch-lineage branch, not stacked by cherry-picking another worker's in-flight implementation. Reconcile only actual overlaps after dependencies land; shared contract and any legacy-exclusion narrowing already finalized by piece 4 must be preserved rather than overwritten by this draft's baseline text.

**Approval gates:** person approves this app-side plan; piece 4 publishes its contract; coordinator reconciles any listed BLOCKING contract findings; update this same plan to reference the agreed contract before implementation. This draft must not be interpreted as inventing an absent contract.

## Targeted acceptance plan (no physical tracker)

All rows below are future implementation checks, not tests run by this planning pass. Use generated public raw fixtures with fixed hashes/expected traces; never commit user motion. Test-only counters/receipts are not product UI or ordinary raw-coordinate logs.

| ID / focused harness | Stimulus | Required evidence |
| --- | --- | --- |
| A — runtime/gate conformance | Same fixture as Hands: two labelled hands, scores/native flags, empty captures, unchanged repeated poses, irregular capture/publication deltas and a gap exceeding freshness | One processing pass per admitted publication in order, same current-profile result/gesture trace at identical sample times, original clocks preserved, transform once; gap expires hand support normally |
| B — controller/host/runtime handshake | Delay/drop/spoof adoption; copy run but change document/consumer; receive ACK after Stop/timeout; race two Play/capture requests | Never Playing on send/profile ACK; only exact adopted operation succeeds; lost-ACK rollback resets; at most one owner; no cross-consumer data |
| C — native channel and page bridge | Deliver 200 recorded captures between renders, mix control/data, starve credits, reconnect and fill bounded queue | Every admitted capture consumed exactly once or explicit fail/backpressure; no map coalescing/order loss, bounded memory, acquisition callback unaffected; no recorded reconnect seed/broadcast |
| D — fake-clock runtime | Pause for 10 s during held input, Play while paused, Stop while paused, seek forward/back and range end; delay consumer | Position/capture/sample/observation/hand-grace frozen; no catch-up on Resume; wall heartbeat/deadlines still expire; Stop resets without unpausing; no frozen-clock mesh freshness claim |
| E — interaction/pointer fixture | Adopt or seek into native/computed pinch/grab and penetrating poke; source switch during DOM/3D drag; numeric ID reused | Warm-up emits no outward press/click/drag/mesh; old holds cancel once without click; new press needs re-arm; actual mouse/controller holds unchanged; normal subsequent recorded interaction works |
| F — delayed mesh/correction fixture | Deliver result for previous source/seek/document after reset, change run-only geometry/correction while replaying, use None/healthy/failing mesh | No old geometry/support/pose accepted; new mesh consumes recorded final pose; input trace independent of mesh; saved preset unchanged; appearance-only edits do not reset |
| G — actual CEF managed fixture app | Built and dev launch; Launcher → compatible child → nested child → return; old/Hand-off child; reload, redirect, route/fragment, reconnect, iframe/popup and renderer loss | Native document authority retires before late dispatch/ACK/reply; no automatic continuation; only a newly registered allowed current document is eligible for explicit Play; inherited provider/profile unchanged |
| H — fresh-live return | Keep live producer running with distinguishable poses throughout replay, buffer one before Stop, then stall/fail it and later publish fresh empty/nonempty | Zero live ingress during replay; Stop/end/failure cannot restore cached pose; only post-fence fresh publication admitted; app/provider start/stop counts unchanged; empty is valid input |
| I — plugin/drawer integration | Select same clip/range with Hands then managed app; old host/runtime/disabled/unmanaged/Debug targets; plugin disable/controller loss | One shared transport/scheduler and exact availability reasons; capture refused during replay; state/position follows adoption/consumption; no new player or viewport; missing target never claims success |

Extend the existing focused `packages/sdk/test/{channel,hand-source,hand-profile-runtime,pointer,interaction-core}.test.ts`, runtime correction/mesh tests, panel host/Launcher fixtures and plugin API boundary tests where behavior is shared. Add app-specific test files such as `managed-recorded-input.test.ts` (runtime), `recorded-input-app.test.ts` (panel), an isolated CEF fixture app and a **filtered/new native test target** for recorded lane/document routing. Existing `host-tests.exe` generally runs all host tests; do not call it targeted coverage without adding a filter. Use the repository's existing browser fixture style and scratch output outside the working copy for this task.

Planned focused commands once files exist (not claims that they run today):

- `pnpm --dir packages/runtime exec tsx --test test/managed-recorded-input.test.ts` plus the specific changed existing runtime files.
- `node --test packages/control-panel/test/recorded-input-app.test.ts` and the new managed playback browser fixture only.
- `node --test packages/sdk/test/channel.test.ts packages/sdk/test/hand-source.test.ts packages/sdk/test/pointer.test.ts packages/sdk/test/interaction-core.test.ts` when those paths change.
- Build/run only the added filtered native recorded-input target and explicit managed CEF fixture; record exact compiler/run commands and binary revision at implementation time. A draft CI leak-fixture build is not native/CEF acceptance.
- Run the recorder plugin's focused app-adapter tests through the owning embedded workspace's existing isolated test lane; resolve its real command after piece 1/4 land, without inventing a current package script.

### Real-device checks (separate evidence, not replaced by fixtures)

With explicitly started tracking and an installed optional correction/mesh processor, record a local short raw clip, keep a real managed Hand app running, adopt it, Pause/seek/Stop/end and navigate Launcher children. Observe no visible old mesh/hold, current target adjustments/correction and normal fresh live return with no extra device open/close. Repeat with tracker disconnected or stalled before Stop: target continues empty, no hardware auto-start or substitute. Verify physical provider publication clocks/cadence and optional processor behavior; fixture equivalence cannot establish tracking accuracy, actual device lease cleanup or real mesh runtime readiness. No installation/download, production publication or private motion export is authorized by this plan.

## Risks / Trade-offs

- [Shared contract not published] → Conditional plan only, explicit requirements above; relay incompatibility rather than create a parallel API.
- [Ordering across control sockets and latest-wins queues] → Dedicated consumer lane, generation barriers and end-to-end credits; preserve ordinary live behavior.
- [Paused app never processes controls] → Source/reset/liveness service outside render callbacks; held GPU image limitation documented; hung script still has a finite host revocation path.
- [Clock-domain leakage] → Audit correction arrival/sample, SDK, Interactor and mesh separately; wall-time watchdogs never freeze with replay.
- [Application-specific state survives] → Guarantee owned input cancellation, not undoing arbitrary author logic or side effects.
- [CEF fixtures unavailable on this machine] → Report missing native/device evidence explicitly; source/Node tests alone cannot certify document isolation or real hardware.
- [Broad legacy-spec overlap with piece 4] → Reconcile the final delta after its merge, preserve old-format/distribution scenarios and avoid reverting an already narrowed exclusion.

## Migration Plan

After the approval/dependency gates, implement outcome by outcome as listed in tasks.md. Rebuild the affected host/runtime and app bundle explicitly; old bundles stay live-compatible but replay-ineligible with guidance. No stored file or preset migration. Enable managed target advertising last, only once the adapter and actual managed CEF fixture pass. Rollback removes that advertised target, revokes active replay and returns through fresh-live reset; leave recordings and saved presets untouched. Never ship a runtime that accepts frames without the matching host/source contract.

## Open Questions for the person (separate from engineering decisions)

No product decision is required to publish this conditional plan. Optional review requests that do not alter its scope:

- Which existing managed app should be the additional human acceptance example after the deterministic fixture app?
- Is there a preferred bounded wording for the no-fresh-realtime condition? Default to the existing shared source-status wording, not a new dialog or indicator.

Conservative stop-on-navigation, preset lock, no hardware start, current-profile authority, native-only first integration and no automatic replay continuation are decisions made above, not unresolved questions. The missing piece-4 contract is an engineering dependency for the coordinator/worker, not a question asking the person to design a transport.
