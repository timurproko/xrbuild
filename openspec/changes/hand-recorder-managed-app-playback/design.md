# Design

## Context

See proposal.md. This is the authorized input-agnostic **planning revision**, not code or permission to implement. Historical change/branch identity remains `hand-recorder-managed-app-playback` / `feature/recorder-playback-apps`; the product is Input recorder.

### Authority and inspected evidence

- The person's input-agnostic decisions supersede investigation recommendations: app/module input only; capture all app-enabled kinds including typing/secure fields without new consent/exclusions; separate stored tracks; no track chooser; replay all target-supported recorded tracks; input seek never rewinds the app; focus/no-input is a track gap, not explicit-resume Pause. Existing drawer/viewport UX and technical `hand-recorder` identity remain.
- The person accepts one-second **hand** causal seek warm-up; exact hand comparisons play the In/Out range through. Synthetic verification suffices for software review. Workers do not start the tracker; the coordinator later gives the person a device checklist once Record works.
- Read the input-agnostic investigation, especially “PR 178 retained versus changed,” and the contract owner's PR 178 conformance list. Approved PR 177 reference/eleven decisions, investigation and specs were read previously at `d6513a6409c34a0d1bc9cf06b4655ebd8c39a7da`; new input decisions supersede its hand-only scope, not its visual design.
- This task's unchanged implementation base is `b5d4d58e37279cbe21053d7d2df8366351cbb0c5`; planning head before revision was `49d45ceca91a8a2dc0d4cf994fb4bb483fd56591`. Fetched main snapshot `d15c368eae614853d7fedc4b6ae4c48bb168cefb` was not merged. Main's existing recorder library/slots are foundations, not functioning capture/replay.
- Rechecked `native/host/src/presenter.cpp:63–78`, `main.cpp:433–457`, `cef_client.h:224–252`: native forwarding currently handles move/left button plus key/character messages; mouse drag modifier state, other buttons/wheel/capture/focus/composition coverage are incomplete. Keyboard modifiers poll physical state. This is not a recorded-input tap, text transaction codec or consumer ACK.
- `packages/runtime/src/index.ts:327–350` feeds channel HANDS straight to private ingress. `channel.ts` and native `host_channel.cpp` remain newest-per-type; map ordering/seeds cannot preserve cross-track replay. Profile ACK is not source adoption or input consumption.
- `Runtime.bindMouse` maps full-panel versus stereo-eye coordinates and distinguishes `pointerProvenance`; downstream Interactor injection would miss arbitrary app DOM/key listeners and text defaults. Hand-generated pointer events are output, not a second physical mouse track. `app-shell.ts` and native debug/Escape handling demonstrate the separate shell control plane.
- Existing `frame-pause.ts` only holds rAF, leaving input/default editing callbacks possible. Hand reset/pointer cancellation/mesh tokens are useful seams, not generic digital state neutralization. There is no shared keyboard held-state/composition service or generic replay cancellation ACK today.

## Goals / Non-Goals

**Goals:** managed native built/dev apps and trusted Launcher descendants adopt every automatically supported recorded hand/mouse/keyboard track through one generic lease/timeline, with real consumer proof, type-specific state handling, unchanged target settings and honest typed/default-action support.

**Non-Goals:** owning the generic source contract, capture writer, file format or common scheduler; an OS macro recorder, OS hooks/SendInput/window activation/clipboard reader; browser-only, standalone packaged/unmanaged or immersive XR/controller replay in this delivery; app-state rewind, deterministic application simulation, private event-oracle forks, new viewport/chooser/player/loop/speed control or extra keyboard consent/exclusions. Existing enabled-app policy and shell/security controls are not weakened.

## Decisions

### 1. Pin the owner contract and keep all source semantics there

**Single source of truth:** PR 179, `feature/recorder-playback-hands`, commit `2ab4cfb870c3d5914a8a1df93983b56709ba284f`, [immutable design](https://github.com/timurproko/xrbuild/blob/2ab4cfb870c3d5914a8a1df93983b56709ba284f/openspec/changes/hand-recorder-playback-hands/design.md): **SHARED CONTRACT — recordedInputV1 / revision 3**, C1–C9, plus **Hands-kind adapter H1–H5**. Fetched/read the whole design and owner report. Capability version remains 1; hand-only draft names were unpublished and are not preserved as a second public API.

C1–C9 owns track schemas/registry, v3 file interpretation and v2 normalization, computed track selection, adoption/state, ordering/credits, clocks, reconstruction/cancellation/resync and conformance. H1–H5 owns hand codec/processing/contact/freshness policies. Incorporate by reference rather than duplicate shapes, constants or algorithms. Managed transport encodings and native authority bindings do not redefine them. Core adapters use reviewed runtime entries; the embedded plugin uses only published plugin API/browser contexts.

#### Audit against the original ten facts, generalized to tracks

| Fact | Revision-3 coverage | Adapter consequence |
| --- | --- | --- |
| 1 — exports/negotiation/descriptors/reasons | Satisfied: C1/C2/C8 | Use `recordedInputV1`, actual enabled kind/schema/mode/bounds and aggregate/per-track state; no generic `handInput:true` prerequisite |
| 2 — identities/lease/retirement/ACK/idempotency | Satisfied: C2/C3/C4/C7 | Bind native host/run to target epoch and document/runtime/child incarnation to consumer epoch; adopt the exact computed set atomically |
| 3 — checked payloads/provenance/clocks/gaps | Satisfied differently: C2/C4/C5 plus H1 | Typed event envelopes and per-track sequences/checkpoints replace universal HANDS assumptions; preserve original timing uncertainty and origin |
| 4 — credits/order/bounds/deadlines | Satisfied: C3/C4 | One global event slot across admitted tracks, per-kind plus aggregate bounds and real consume ACK; no per-kind parallel credit windows |
| 5 — clock mapping/frontier/stalls | Satisfied differently: C4/C5/H3 | Shared position/frontier; each adapter uses owned input time, never patches arbitrary app timers/event trust or imports live QPC mapping |
| 6 — Pause/ACK/liveness | Satisfied differently: C5/C7/H3 | Digital keys/buttons/modifiers/capture neutralize on Pause; hand drawing/hold freezes; controls/watchdogs remain real and serviceable |
| 7 — seek/range/reconstruction/event suppression | Satisfied differently: C6/H3/H4 | Digital checkpoint reconstruction reaches minute-long holds silently; only hand processing uses accepted one-second warm-up; no old text/actions replayed by seek |
| 8 — release/failure/owner loss/live return | Satisfied differently: C3/C7/H2 | Digital app-scoped resync differs from fresh-hand watermarks; unreachable cleanup is unverified, not restored live |
| 9 — processing/reset/configuration generations | Satisfied: C6/C7/H1–H4 | Reset only admitted kind ownership; preserve target settings, unrelated live kinds and correction failure policy |
| 10 — shared fixture/harness | Satisfied: C9/H4 | Consume `recordedInputConformanceV1` / `createRecordedInputConformanceHarness`, common and supported subsets, through actual consumer seams |

**No blocking semantic contract gap identified at planning level.** Actual codec types/budgets, common runtime implementation and CEF mode evidence are outstanding deliverables, not implemented capabilities. Prior R1/R2 are retained by H4 and generic C9, not lost in the rename.

**Precise implementation handoff requests, not local contract amendments:**

- To PR 179 owner: publish the C2 mouse/keyboard/text transaction/checkpoint validators and registered replay-route identifiers with finite measured event/text/state limits before native codec binding; publish C9's exact bundle/version/expected traces through the named testing entries. If those artifacts cannot represent a real native transaction or cancellation trace, relay the failing synthetic trace for an owner-coordinated revision, never fork the schema.
- To capture owner, coordinated with PR 179: pin the app producer handoff for enabled-track inventory, original ingress/text-commit clocks/origin/transaction association and digital checkpoint/resync state. The writer owns total-order watermarking and storage; native app sources supply truthful normalized observations/state. No second capture writer, private plugin import or renamed hand tap is introduced here.

### 2. Negotiate the actual app and compute the automatic replay set

Use the panel-owned running native host and actual loaded app, not the selected project row, a channel URL, package version or profile ACK. Effective app configuration supplies enabled kinds; registered consumer adapters supply supported schema/mode/bounds and current availability. Mouse/keyboard-only apps do not need Hand or a tracker. A saved Hand choice neither grants nor blocks unrelated kinds.

Adopt the complete clip inventory via C2; use C3's automatic supported projection without a user track toggle. Unsupported kinds/schemas remain preserved and reported, not claimed delivered. Supported-but-disabled, unavailable, malformed or incompatible required mode/sink fails the transaction rather than being relabelled unsupported. At least one admitted track is required. Multiple supported tracks all adopt or all roll back; a failed track cannot disappear later to keep the clip “playing.” Shared position/range still spans unsupported-track-only and event-free intervals.

Do not advertise keyboard as complete because physical keys work while dropping typing/IME/edit transactions, nor mouse as complete from move/left-button only. Publish precise capabilities only after actual mode conformance; fail honestly on a required mode that cannot be represented. Older SDK/host, Debug background, icons, unmanaged/package/browser-only/XR contexts retain applicable refusal/rebuild guidance, not fallback to another running target.

Alternative rejected: keep Hand-enabled eligibility and bolt on DOM listeners; it excludes intended apps and hides text/mouse fidelity gaps.

### 3. Preserve exact run/document/child authority and role separation

Retain host-private authority from the previous plan: exact owned host/run, actual owning CEF browser/top frame, checked app route and monotonic document generation, plus one runtime consumer incarnation. Checked panel/catalog launch membership establishes root/trusted child routes; query markers, copied run IDs, Origin alone and page-supplied URLs do not establish authority. Bind these facts internally to C2 target/consumer/lease/timeline and admitted set; add no parallel plugin-facing identity schema.

Only the registered actual document consumer can acknowledge gate adoption, event application or cancellation. Controller/observer channels cannot manufacture receipts. Native-private grants stay out of URLs, logs, files, portable profiles and exports. A runtime recreated in the same document gets a new consumer; two runtimes cannot claim one source. Reuse neutral CEF lifecycle/grant mechanics without requiring mesh or widening packaged published-mesh grants.

Navigation/redirect/reload/history/fragment route change, context or renderer loss, reconnect, consumer/run replacement and trusted Launcher-child/return transitions retire the old lease before replacement dispatch. No automatic replay transfer or continuation. A compatible new child registers fresh kind/policy support and needs a new explicit Play; an old/disabled child cannot inherit tracks. Preserve its existing inherited provider/profile policy where applicable. Child frames/popups/other browsers cannot borrow grants. Cleanup retires only owned admitted state, not the app or unrelated controls.

### 4. Carry atomic transactions and global order through the host

Implement C3 gate/reset/clock/adopt at a serialized consumer boundary independent of app rAF. Validate the computed set and establish all per-kind gates before an exact positive ACK. Only then return C4 credit; reconstruction-complete ACK, not adoption alone, permits Playing. Set/refusal/timeout/lost receipt/partial failure rolls back every tentative adapter and awaits verified cleanup/live resync. Unreachable consumer means failed/awaiting cleanup, not restored input. Use owner control/progress deadlines and an independent wall control heartbeat; rendering Pause cannot disable Stop.

Keep ordinary realtime eyes/HANDS/status/debug latest-wins behavior. The new native writer and page exchange/pipe lane instead carries **one global staged typed event** and reserved controls, outside `pending[type]`, `lastFrames_`, map-key ordering and broadcast/reconnect seeds. Validate per-kind and aggregate budgets before copying. C4 determines exact duplicate reconciliation, global delivery sequence and `(offsetMs, clipSequence)` merge order. A delayed move/hand event cannot be overtaken by a ready key-up. `nextOffsetMs` refers to the admitted global merge; no fabricated per-kind credits or “all sends completed” consumption.

Cancellation invalidates generations first, clears the occupied slot and uses reserved capacity. A full pose slot cannot starve key release/cleanup/Stop, but normal key-up never jumps earlier recorded input. Missing due data clamps all admitted input time as Buffering; known track gaps or empty enabled tracks do not. Unsupported tracks may be projected out, never a failed admitted track. Acquire/retain normal live producers and bounded draining; callbacks never await disk or the replay lane. Do not feed injected/cleanup data back into recording.

### 5. Native mouse adapter: app input, not an OS macro or Interactor shortcut

Place the physical-mouse source gate before native CEF app delivery, after app policy and reserved host controls, not after SDK target picking. Extend the existing normalized native path to carry declared buttons/held-buttons/modifiers, movement, wheel units and focus/cancel/lost-capture boundaries. Preserve normalized app-surface coordinates and original viewport/scale/mapping evidence; validate current mono/stereo/full-panel mapping. Never resize/move the viewport or warp the OS pointer to reproduce coordinates. Refuse undeclared relative/pointer-lock modes or incompatible mapping rather than guess.

Replay through the current owning CEF app/document so app DOM listeners, SDK/component pointer routing and normal browser default actions are downstream. A call to `SendMouse*` is only enqueue, not event consumption. Add event-scoped delivery association and renderer/runtime receipt after the authorized document's actual dispatch/default-processing boundary, tied to the global event and generation. Do not equate render ticks, cursor movement or a fabricated test ACK with delivery. Actual CEF fixtures prove standard/default action behavior, not arbitrary asynchronous app business success.

Use document/source/capture-generation-owned button and logical/virtual capture state. On C7 boundaries clear only leased mouse state, cancel drag/capture without click/drop activation, restore cursor presentation and report the exact observable cancellation behavior. Do not steal physical capture, focus a window, replay shell controls or claim ordinary mouse-up can never activate a custom listener. A mode unable to neutralize its state cannot advertise support.

Respect provenance: hand-derived pointer output is not physical mouse capture and is not recorded twice. A replayed hand track may still produce its usual derived pointers. Live unadmitted hands/controllers must not be disabled by a blanket mouse listener filter/reset; keep source ownership distinguishable even where legacy events share numeric pointer IDs. If a target mode cannot isolate that ownership, refuse it rather than silently cancel unrelated input. Test replay mouse beside live unadmitted hand emulation as well as a clip containing both tracks.

### 6. Native keyboard and typing adapter: actual editing once

Gate accepted app keyboard/text routes before CEF delivery, preserving the separate emergency Stop/security/shell/debug plane. No global hooks, OS `SendInput`, independent clipboard access, auto focus or arbitrary replay-selected DOM selectors. Current authorized app focus is the destination. Capture/replay every app-enabled keyboard input, including typing into editable/secure fields, under the person's non-production testing policy; no new consent or hidden field filtering. Text data/partials stay local/private and out of routine logs, exports and committed fixtures.

Bind C2's codec to actual native raw-key/character/composition/edit transactions with one declared authoritative route per transaction. Keep physical code/location, logical key/layout semantics, repeat/modifiers and delivered edit/composition association distinct. The normal key/default path plus a second independent text insertion must never both commit the same character. A paste's app-delivered edit can be a transaction; the recorder does not inspect the global clipboard or snapshot input values/DOM to implement it. Selection/edit defaults and composition start/update/commit/cancel must follow the declared native route, not a universal `dispatchEvent(new KeyboardEvent)` approximation.

Use replay-owned key/modifier/repeat/composition state, not physical `GetKeyState` to manufacture recorded modifiers or layout behavior. Native/renderer event-scoped receipts match actual key dispatch and the chosen edit/default/composition completion. One global event ACK cannot stand in for every later asynchronous edit; a recorded transaction's declared steps/routes must be associated and verified exactly once through the codec before its mode is advertised. If the codec cannot express the actual trace, send that bounded synthetic trace to the owner rather than invent a local text contract.

Use C7's explicit cancellation protocol: neutralize leased keys, repeats, replay-asserted modifiers/locks and incomplete composition without deferred commit. Cleanup is distinguishable from ordinary activation/default editing; test SDK and app listeners/default effects. Arbitrary app code may observe cancellation and produce its own side effects; no app-state rollback or universal no-side-effect guarantee is possible. Failing neutralization remains unverified/unsupported, not false success. Pause neutralizes digital controls; Resume cannot recreate held downs or use stale modifier/repeat snapshots to press.

Physical-key plumbing and text/default-action work merit separate implementation reviews. A keys-only intermediate does not advertise complete `app-keyboard-v1` typing. Required text modes fail honestly until proven; no disabled/failed supported track is silently skipped.

### 7. Per-kind clocks, reconstruction, focus gaps and live resynchronization

Use C5's one shared event frontier and sample/position clock, with independent wall control/transport/CPU/process budgets. Do not replace app `performance.now`, global timers, event trust, event timestamps or the app's unrelated animation/network state. Imported clock evidence/uncertainty is validated by the common codecs. C4 Buffering can stretch wall playback but not reorder/catch-up-burst. Application Pause additionally reaches all leased adapters outside rAF; it is not merely holding the GPU image.

Digital Pause/reset executes C7 neutralization; hand Pause follows H3 frozen drawing/hold. Seek/range reconstructs **all admitted** state under one new timeline before ACK. Mouse/keyboard use the latest bounded checkpoint plus intervening state transitions, even a key pressed minutes earlier. Reconstruction is silent: never retype history, replay clicks/repeats, emit downs, restore physical pointer capture or rewind app scene/text/selection state. Unknown state stays explicitly disarmed/awaiting resync or fails per contract, not invented neutral. The person-accepted one-second hand prefix applies only to H3; exact hand comparisons play In/Out continuously.

Support acknowledged paused preview/reset repaint inside the same viewport without advancing app component callbacks, simulation or outward input actions. Native text/DOM cleanup remains serviced while paused. Resume only rebases the shared wall anchor and applies digital re-arm; it does not restore checkpoint-held presses.

Focus/blur/lost-capture are app-input boundaries, not a new wait-for-explicit-Resume state. Deliver recorded boundaries through the relevant adapter, neutralize affected state, then let known gaps/other tracks advance. Never redirect a key to a panel/drawer field or activate a window. Losing actual document/sink/mode authority with a due undeliverable event fails/releases the lease; it is neither harmless idle nor permission to drop that event. A quiet key/mouse track has no hand-style freshness timeout.

Stop/end/failure retires recorded generations, performs per-kind cancellation and ACKs awaiting-live-resync. Digital adapters use current app-scoped producer key/button/modifier/focus state with an explicit barrier; held controls cannot become presses, unknown state remains honestly awaiting and later transitions re-arm. Do not poll unrelated desktop input. Idle digital input may remain empty indefinitely while control liveness continues. Hand return alone uses H2 sequence/capture-age/watermarks, with an additional post-Resume capture if paused. Live acquisition/validation/clock sync/draining remain healthy while muted; lack of viewport admissions cannot falsely time out replay. No provider starts/stops, fallback source or OS capture takeover. Reset only the leased kinds; if no hand track is admitted, do not invalidate hand filters/holds/mesh.

### 8. Managed hand adapter reuses H policies; it is not the common coordinator

For admitted hands bind H1, H3, H4 and H2's freshness/drain semantics to the managed host/runtime; H2's standalone Hands target-registration clause is not reused as a second app target. Insert before current correction/geometry ingress. Use the actual target profile/run-only overrides, native flags, filters, scene mapping and final sampled mesh once. Named managed presets remain locked; nonidentity geometry/correction edits keep their existing safe reset under the current lease/clock, appearance-only edits do not reset.

Use H4's exact contact barriers and C9 hands subset, including adoption, seek/range and hand realtime return. Numeric IDs, old correction/support/anatomy and mesh topology/results cannot cross source/timeline/document boundaries. Wall result-age safety remains independent of mapped hand support time; optional mesh never gates hand input. No blanket all-input reset is hidden inside a hand switch. Recorded mouse/keyboard cleanup belongs to their adapters, and live unadmitted mouse/keyboard stays untouched by a hand-only lease.

### 9. Plugin, writer and UI integration boundaries

The existing plugin reader/scheduler consumes C1–C9's v3 typed, physically separate tracks/global merge, including explicitly normalized v2 one-hand input. That remains the owner/capture work; do not copy it into the app adapter. Native app producers expose accepted typed input/checkpoint handoff to the capture owner using reviewed public core/API registration. The writer owns frozen enabled-track inventory, clock watermark ordering, pause-aware capture timeline and independent wall maximum/durable partial recovery. A quiet digital producer is not a missing tracker; a missing enabled capture adapter makes capture unavailable, not a silently incomplete take.

Integrate only after actual capability/consumer proof. Keep one flat-list selection and global transport; automatic projection is not a user track selector. State distinguishes admitted/unsupported tracks using existing allowed error/accessibility routes; no extra chips, row details, Play/Stop tooltips or new explanation surface. Keep Record tooltip Record and all approved layout/selection/duration semantics. User-facing Input recorder rename preserves technical identity/configuration. Do not record the drawer/panel/Hands orbit/zoom or capture replay/cleanup/derived duplicates.

## Implementation split and dependency proposal

This scope is too large for one implementation review. **Recommendation to the coordinator: retain PR 178 as the umbrella plan until the split is approved; propose separately scoped changes/PRs for the slices below before coding.** Do not silently implement the umbrella and call the child PRs follow-ups. The six task/outcome groups below define the extraction boundaries; no extra PRs are opened by this planning update.

| Slice / proposed small PR | Delivered boundary and local evidence | Dependencies / advertising |
| --- | --- | --- |
| A — managed authority and track negotiation | Host/document/child grants, computed-set adoption/rollback, exact ACK roles, C9 common binding; native trust tests | Owner's published common foundation; test targets only until real adapters exist |
| B — ordered managed typed-event bridge | Single global slot, native writer/page bridge, controls/deadlines/reconciliation; multi-track fixture ordering | A plus common codecs/harness; no generic support inferred from inert ACKs |
| C — native mouse delivery | Complete declared app mouse route, mapping/buttons/wheel/capture/cancel/resync, accepted-source handoff; actual CEF fixture | A/B; coordinate observation/checkpoint API with capture; advertise only proven modes |
| D — native keyboard and typing | Physical state/repeat/layout and actual character/composition/edit/default route, cancellation, checkpoint/resync; actual CEF typing fixtures | A/B and C2 text codecs; optionally split D into key-state plumbing then text transactions, with no full keyboard advertisement between them |
| E — managed hands integration | Reuse H processing/clock/freshness/contact/mesh behavior; existing app fixture | A/B plus shared H implementation; independent of C/D, no new tracker requirement |
| F — mixed-track transport integration | Actual mixed common/subset conformance, plugin capability/reader/transport hookup and compatibility/docs | All advertised adapters, capture producer/codec handoff; writer needed for captured end-to-end clips, synthetic v3 fixtures suffice beforehand |

Coordinator chooses C/D/E order; there is no product mouse-first/hands-first demand. Common foundation must precede all managed adapters. Under PR 179's current boundary that foundation lands with its Hands adapter; an earlier independent managed slice needs an explicitly approved common-foundation extraction, not private copies. Existing hosting/library 175/177 is reused; raw hand tap 180 stays hand-specific and supplies only hand capture. Mouse/keyboard sources/checkpoints require their own accepted app ingress binding, not a new provider ABI. The old fixed 1→2→3→4→5 sequence is superseded.

Do not merge/rebase the base merely to refresh evidence. Reconcile actual API/spec overlaps after owner changes land; preserve its generic and H requirements and legacy exclusions. The coordinator evaluates this plan against the person's standing decisions; this update contains no implementation authorization.

## Targeted acceptance plan (prospective; no tracker needed)

Use C9's exact `recordedInputConformanceV1` and `createRecordedInputConformanceHarness`, owner file `packages/runtime/test/recorded-input-conformance.ts`, published only through `@app/runtime/testing` and `@xr-build/plugin-api/testing`. Inject clock/consumer driving through that seam; do not fabricate ACKs, patch global clocks, skip native delivery or replace the common oracle. Common inert cases prove coordinator mechanics only; actual CEF required for supported native mouse/keyboard/text modes. Every slice includes its own tests/docs, not a final testing phase.

| ID | Fixture / stimulus | Required oracle |
| --- | --- | --- |
| A | Actual owned host registration, two runtime instances, copied fields/observer ACK, Launcher child/nested child/return, old or disabled child, route/reload/redirect/iframe/popup/reconnect/renderer loss | Only exact authorized current document/set adopts; old lease retires before late dispatch/ACK/text/mesh; no automatic continuation; no hardware start |
| B | Mouse→key→hand interleaving and same-time ties; 200 events cycled through the single slot, stalled move then key-up, no-credit/duplicate/different-payload retry, Stop while occupied | Exact admitted global order/once-only consumer application, unsupported projection visible, failed admitted track not dropped; bounded bytes/state and reserved controls |
| C | Clip with unsupported controller schema, hands-only target, supported-but-disabled keyboard, no admitted tracks, empty tracks/range, quiet mouse/keys | C3 computed set and atomic refusal; whole clip time reaches Out across unsupported/idle spans, no synthetic empty input or 250-ms key timeout |
| D | Actual native mouse move/drag, all declared buttons, modifiers, wheel units, lost capture, mono/stereo/full-panel mapping, opt-out drawing, live unadmitted hand-derived pointer beside replay mouse | Correct app/SDK/default input and source-scoped capture/cursor cleanup without click/drop/OS warp; replay/derived data never becomes physical capture |
| E | Actual CEF keydown/up/repeat/modifiers, short tap between renders, layout/logical character pairs, editable/secure fields, beforeinput/input, composition update/commit/cancel and app-delivered paste edit | Exact transaction association and one actual edit/default route; no duplicated/missing text, fake trust/clipboard reader/field exclusion/consent gate; receipt after dispatch/edit boundary, not enqueue |
| F | Pause 60 s mid-drag/key/modifier/composition hold; paused adopt/seek/Stop; checkpointed hold begun minutes earlier; unknown state; stale modifier/repeat snapshots | Shared time freezes, digital state neutralizes, reconstruction emits no old text/actions/downs, Resume does not re-press; controls/wall deadlines work; app state not rewound |
| G | Recorded blur/cancel then long gaps, another track active, live focus/sink authority loss with due event, seek/Stop/Out/owner loss then idle digital resync or already-held physical controls | No explicit-resume mode/focus theft/wrong-field delivery; known gaps run, unavailable due sink fails; honest cleanup/resync and later real transitions re-arm |
| H | Hands subset: complete raw/equal-time/empty observations under current adjustment/correction, H3 warm-up, H4 contact oracle, delayed mesh/source reset, fresh post-release/post-Resume capture | Processing once with current settings, shared hand contact behavior, no old support/topology/reply; wall mesh age not frozen; no reset of unadmitted digital state |
| I | Synthetic v3 mixed clip through real built and dev managed app plus plugin, all supported subsets, changing selection/range, no hand track app, cancellation racing navigation | One existing transport, exact state/position/admitted list/unsupported report, no chooser/player/preset unlock; actual combined ordering, no cross-document inputs or replay recapture |

Focused **future** test files: runtime `managed-recorded-input.test.ts`; panel `recorded-input-app.test.ts` and `recorded-input-app-browser.test.ts`; new filtered native recorded-input target/CEF fixtures. Use existing SDK `channel.test.ts`, `pointer.test.ts`, `interaction-core.test.ts`, profile/hand correction/mesh tests only when changed. Add exact per-kind native/consumer targets alongside each slice before ticking it; existing broad `host-tests.exe` is not a targeted run without a filter. Do not run full local suites.

Prospective commands after those files exist:

- `pnpm --dir packages/runtime exec tsx --test test/managed-recorded-input.test.ts`
- `node --test packages/control-panel/test/recorded-input-app.test.ts packages/control-panel/test/recorded-input-app-browser.test.ts`
- Build/run only the added filtered native authority/typed-lane/mouse/keyboard/text target(s) and fixture-pinned CEF app; record exact compiler/run commands and binary revisions during implementation.
- Use the embedded plugin's prepared isolated workspace and owner's focused playback test command for integration; do not invent a current script or call a full embedded suite targeted.

No new source/test file, native executable, generic adapter or conformance helper is delivered by this plan. Tests/data/text are synthetic and local. For exact hand processing comparison play the selected In/Out range through rather than compare seek preview to full history.

### Physical checks after synthetic verification

**The person's confirmed sole working hand tracker is the only hand-provider acceptance target; workers must not start it.** Its private name remains outside public artifacts. There is no pre-existing real recording. Once Record/capture works, the coordinator gives the person a short dev-panel checklist: create the first hand clip using the recorder, replay it in the same compatible running app, Pause/seek/Stop/end and navigate Launcher children; check current processing, safe contacts/mesh and fresh realtime return, including hand absent/stalled at Stop. No second provider check is planned. Until then all hand tests use synthetic fixtures; real tracker/driver/clock/mesh quality is unverified and is checked afterwards, not a gate inferred from synthetic evidence.

Mouse/keyboard physical layout, AltGr/dead-key/IME, wheel and capture-window-boundary behavior need separate eventual native input checks, not another tracker or an existing real recording. Software CEF fixtures exercise synthetic text/defaults and are enough for code review under the standing instruction; they do not prove every hardware layout or real user motion. Coordinator decides efficient delivery order and later person checklist; this worker runs no tracker/app here.

## Risks / Trade-offs

- [Generic API hides hand-only assumptions] → Consume C1–C9 registry and H policies separately; no hand prerequisite or hand timeout for digital input.
- [Native enqueue mistaken for text/event consumption] → Real event/transaction-scoped document receipts and actual CEF oracles; no advertisement on inert or DOM-only evidence.
- [Digital cleanup can affect custom listeners] → Explicit cancellation modes and tests; preserve no automatic default commit/click while documenting app-observable cancellation, not universal rollback.
- [Secret-like test typing retained] → Person's no-exclusion decision is explicit; app-only local data, no payload logs/exports/uploads/clipboard reader and synthetic committed fixtures. No false secret detector or hidden filter.
- [Unknown focus/checkpoint state] → Honest fail/disarm/resync per C6/C7, no focus stealing, invented neutral or explicit-resume mode.
- [Multiple adapters drift in ordering/neutrality] → One common coordinator/frontier/harness; H4 subset preserved, no private per-kind clocks/credit windows/oracles.
- [Single implementation PR too large] → Approve/extract A–F first, split D if needed, each with targeted tests/docs and explicit capability gates.

## Migration Plan

Historical plan identity and plugin config remain stable. Generic draft names replace unpublished hand-only names deliberately; no installed API removal, dual plugin or preset/settings reset. Retain v2/v1/legacy readers explicitly, add v3 only through the owner; never rewrite user clips. Upgrade host/runtime/app bundle explicitly for supported native capabilities, with rebuild/relaunch guidance for older peers. Rollback withdraws affected kind advertising, cancels the lease atomically and waits for verified per-kind live resync without changing the app or files. Deployed old peers cannot accept new events merely by copying a recording.

## Open Questions / coordinator decisions

- Approve the proposed A–F PR extraction and choose efficient adapter order/common-foundation extraction if desired. This is delivery decomposition, not an unresolved product behavior or authorization to implement now.
- Which existing managed sample should supplement deterministic CEF fixtures, and which already installed optional processor should accompany the later person-run sole-tracker checklist? These choices do not change app scope or capability rules.

No new product decision is needed for typing inclusion, track projection, focus gaps, input-only seek, no loop or accepted one-second hand warm-up. If an actual codec/cancellation trace cannot satisfy revision 3, relay the concrete trace to the contract owner rather than silently weaken the requirement.
