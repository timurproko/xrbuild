# Design

## Context and authorization

This is the separate follow-up to merged PR 179, not an extension of its completed scope. Base main is `d2726228f4cf9c2e47bba4c9e51d00f759403e7f`: foundation PR 179 merged as `e9ff41c5dd1ba3d08e96d5592c1bdcaa9a58f324`; capture storage PR 181 is merged and independently verified. The coordinator explicitly permits implementation after the complete plan is published unless a product decision appears. This planning pass contains no implementation and makes no device claim.

Authoritative semantics remain [recorded-input revision 4, C1–C9/H1–H5](../../../docs/recorded-input-contract.md). Preserve its accepted one-second hand warm-up, contact oracle, automatic supported set, no app rewind, no per-track chooser and R1–R3. No new product decision is required to make the storage/normalized boundary explicit.

Observed current code:

- Panel owns `RecordedInputBroker` and scoped replay/activity facades but registers no production target. Runtime/API/testing publication and prior review fixes are merged.
- `hands-session.js:167–196` drains and admits live packets from requestAnimationFrame, conflates last viewport admission with a ten-second liveness check, and clears hands from a live freshness timer. Merely muting pushFrame would therefore stop healthy replay or clear its input.
- `hands-view.js` makes legacy replay set recordedSession, disable correction and reject mesh. New replay must remain a source of the current running session, not reuse that mode or call clearSession.
- `HandFrameIngress.boundary()` and view geometry resets use performance.now directly. Input-clock injection must be distinct from correction's wall-budget clock, not a global performance.now patch.
- `Interactor` volume engagement can start from initial overlap; modal poke can arm behind its surface. H4 requires a shared source-reset barrier, not a private pinch/grab-only Hands workaround.
- Recorder server currently exposes library/config only and browser transport buttons remain disabled. `RecordingLibrary` already has an active-file guard and ID/revision/contained-path operations; the scheduler must wire those rather than accept browser paths.
- PR 181's `input-reader.mjs` preflights full structure/global order/hash, returns immutable tracks/header and one async merge iterator, rejects concurrent iteration, and forbids close while iterating. It supplies sparse range indexes/checkpoints and v2 normalization. No sibling reader belongs here.
- Storage and normalized transport are intentionally different: schema object versus string, physical/boundary origins, wrapped publication/sample, clock mapping segments, and checkpoint/focus/cancel/clock-segment records. Stored digital budgets can exceed normalized budgets and key/text correlation is not inferred by payload shape. Passing file data straight into the broker would be incorrect.

## Goals / Non-Goals

**Goals:** current-session Hands replay through real consumer ACKs; retained acquisition with fresh-only live return; reusable hand reset/contact/time seams; one bounded backend scheduler consuming the merged reader; one acknowledged existing transport and explicit compatibility/error behavior.

**Non-Goals:** another reader/parser/index/writer or capture source/timer/Record lifecycle; native app mouse/keyboard/text delivery; browser-only/unmanaged/package admission; changing default profile/correction/mesh behavior or distribution; tracker fallback; per-track/target picker, loop/speed or another viewport; full-history/app-state seek. No source branch code is copied.

## Decisions

### 1. Runtime-owned hand adapter before current processing

Add a published runtime hand-source adapter next to HandFrameIngress, with an explicit input-clock/reset binding and current profile/correction/mesh authority. It receives normalized provider-hands-v1 observations (mode default), retains original full frame/provenance and supplies the mapped capture time separately. Geometry applies once. Off, pre-filter and owns-smoothing retain their existing policy and ordinary raw-bypass/failure state. Transport observes all 255 hands even though drawing capacity remains unchanged.

Inject input time into hand reset, capture/sample/support ages, gesture/interaction sampling and mesh pose association. Keep a separate monotonic wallNow for correction callback allowance, HTTP/worker deadlines and original mesh dispatch-age admission. Optional mesh remains final-sampled, newest-pending and non-authoritative for consumption; late topology/fits are fenced by input/source/configuration generations.

Use the accepted causal hand prefix `[max(0,P-1000ms),P)`, including before In when needed, at most 2,000 observations/five wall seconds. Suppress historical interaction/gestures/drawing/mesh dispatch. At P, use only a last causal pose within ordinary support grace; no pose before first capture, future fitting or whole-history equivalence. Hand Pause freezes mapped time/drawn pose/hold without repeated inference. Exact comparison plays In/Out continuously. Digital checkpoint state is never reconstructed from this one-second hand prefix.

**Rejected:** injecting directly into private page ingress, loading recorded presets, entering retained replay mode, or patching global/app clocks. These bypass current policy or virtualize unrelated state.

### 2. Shared contact re-arm, driven by visible capture evidence

Expose runtime reset/contact-barrier behavior for both Hands and managed hand adapters. On adopt, seek/range, return-to-live and relevant safe geometry/source resets, cancel held input without activation and clear identity/filter/correction/mesh history while retaining selections/settings/view.

Initialize a per-hand/per-target barrier in actual scene geometry. Pinch/grab require visible neutral then a later close. Volume requires a full exit with zero points within its release/hysteresis envelope, then eligible re-entry. Poke requires front-side retraction against the original physical surface then a later approach, including modal-behind variants. Hidden warm-up, zero/missing/stale observations, repeated renders of one capture and elapsed wall time cannot supply evidence. Reused IDs cannot inherit state. Non-activating hover/drawing continues and normal thresholds resume after re-arm.

Use the existing test-only contact-rearm-after-discontinuity oracle through actual runtime/consumer seams. Do not fork it in Hands or permanently disable volume/poke. Ordinary unrelated live interaction is not globally changed to enforce replay barriers.

### 3. Core-owned standalone Hands target and independent control plane

Register through core broker only after the actual authenticated owning Hands page/session negotiates the hand protocol and current consumer epoch. Bind target to the exact session/document; idle, stale, unsupported or managed-owned Hands advertises no standalone target. Registration does not acquire/start a provider. Preserve all prior consumer/timeline/role/sequence fences and coalesced target-Pause reconciliation.

Use the existing authenticated Hands service/page capability for a bounded ordered replay control/data binding; not recorder DOM access or a second native provider. Consumer commands run in serialized asynchronous control handling independent of requestAnimationFrame, with reserved cancel/release capacity and five-second wall deadlines. ACK adoption only after gating live ingress/reset/time installation, consumption after current input processing once, and reset/release only after actual cleanup. Profile/socket/HTTP/render/mesh success is not input ACK.

Separate producer health/drain from viewport admission. While recorded hand input owns the gate, retain the same worker, acquisition lease, socket, heartbeat, clock sync and bounded live drain/ACK. Prevent every muted ingress/interaction/mesh path, including stale timers. Actual process/session/page failure still retires ownership; replay exceeding ten seconds alone is not failure. No provider reconfiguration/reacquisition on Play/Pause/seek/drawer Stop.

On release discard pending live observations, fence old work and record the latest observed sequence plus mapped producer/consumer release time. Await a new sequence with capture at/after watermark, passing the existing 250-ms age, uncertainty and future checks. ACK awaiting-live-resync until actual evidence; never free ownership falsely. Preserve target Pause, clear recorded drawing, continue drain, and require post-Resume capture before live admission. Actual Hands Stop retains its normal acquisition teardown.

### 4. One capture-owned reader and explicit normalized bridge

In the selected embedded recorder component consume `input-recording-reader` -> `embedded/plugins/hand-recorder/input-reader.mjs`; `openRecording(file)` -> `{header,tracks,hash,stats,events,checkpoint,close}`. Resolve only library ID/revision paths in the server-resolved home. Check metadata duration/range seconds against reader header milliseconds, hash/identity, target and normalized budgets before mutating a gate. Keep raw immutable and metadata revision-safe; final complete:false prefixes remain incomplete in state, journals never reach adoption.

Map storage track schema/version, source/track epochs, units/stage, original source sequence/clocks/uncertainty and clip order explicitly. Do not fabricate a single clock offset for segmented/unknown mappings; mapped event offsets remain authority and original provenance remains available. Hand publication/sample becomes the existing full normalized hand observation, without geometry/profile authority or identity remap. V2 comes only through the reader's existing normalization.

Add a bounded negotiated ordered **state-record envelope** to the public normalized boundary for checkpoint, focus, cancel and clock-segment records; existing gap remains explicit. This is data normalization, not another storage codec/parser. The state record shares credit/order/sequence/ACK fences. Checkpoint updates silent state without a fake capture or clearing an otherwise healthy hand; cancel/focus/clock transitions execute kind-specific reset/state semantics without outward historical actions. Preserve original origin and prohibit state metadata from authorizing physical/replay/cleanup actions. Consumers that cannot support a needed state record refuse before adoption. Keep the existing source-only action checks; do not casually retag cleanup as physical input or drop sequence numbers.

This PR provides the complete hands/state bridge. Scheduler orchestration remains kind-agnostic: automatically compute the target-supported set, retain/report other tracks and require a compatible normalizer for every admitted kind. A supported kind/mode/state/budget with no lossless bridge refuses the whole set before adoption; never silently call it unsupported or guess keyboard transaction routes. Managed digital adapters/normalizers are their owner’s work; no native typing capability is implied here. This preserves current contract semantics rather than pretending storage and transport schemas are byte-identical.

**Rejected:** whole-file JSON.parse, another sparse index, direct sibling/private code loads, dropping checkpoint/clock records, mapping digital payloads by superficial similarity, or silently truncating larger storage budgets to transport limits.

### 5. Bounded scheduler and lifetime

Add plugin-local playback scheduler/normalizer modules, not file readers. Use the sole reader's admitted merge with at most one bounded next-event look-ahead plus the globally pending delivery; no per-track payload queue or full-clip retention. Preserve original clipSequence ties; deliverySequence is contiguous per replay timeline. Metadata consumes the same ordered frontier, never a parallel lane.

Backend owns pacing against broker position/credit and nextOffsetMs, not browser animation. Missing due progress buffers/stretches wall duration; known sparse/empty tails advance to Out. Pause freezes shared input time. Uncertain ACKs reconcile state/last receipts; no blind resend. Controls carry exact consumer/timeline identities except idempotent lease release/state lookup. Coalesce only unsent drag requests and fence all late reads/ACKs by operation generation.

For seek/range, cancel/settle the existing async iterator before checkpoint lookup or starting another iterator; a bounded task group owns reader lifetime. Hand warm-up and any admitted digital checkpoint/history reconstruction are silent, independent and bounded. On Stop/Out/selection/owner loss/disable/restart, revoke sends, return the iterator, await it, release the core lease and close the reader in deterministic cleanup. Failed cleanup remains failed/busy, not realtime. Wire RecordingLibrary's active guard; changes/deletion cannot invalidate an in-use raw file. Shared InputActivityRegistry, not independent activity flags, excludes capture/playback.

### 6. Existing single strip and documentation

Use existing owner-scoped extension request/state routes. Play/Stop/seek/range/selection bind to backend ACKed state; opening a file or setting profile does not show Playing. Selection first releases the old source, never auto-Plays. Stop retains position; explicit Play from Out restarts at In while preserving target Pause. Surface aggregate/integrity/unsupported facts only through existing state/accessibility/error routes, not new chips/details/player/tooltips. Keep flat name/range rows, one strip, no per-track/target chooser, loop or speed UI. Hands orbit/settings and recorder controls never become application-input tracks.

Keep technical hand-recorder ID/config/library. Use settled Input recorder user-facing naming as part of this integration without duplicating capture-owned UI changes. Do not add a Record command/source/active-duration timer; capture lifecycle remains separate. Update Hands/provider/correction/recorded-input and embedded recorder docs to distinguish legacy frozen replay, new current-target input and actual supported targets.

Repair only the archived foundation design's broken shared-contract href from three to four parent segments (`../../../../docs/recorded-input-contract.md`), keeping archived historical meaning and manifest metadata unchanged. Add a path-resolution regression/check so archive depth is exercised. This documentation repair belongs to outcome 4; planning does not silently mark that outcome implemented.

## Implemented protocol details

The page samples/ages input from confirmed common-clock positions on its authenticated control poll, even if
RAF stops. It does not extrapolate a second clock past an unacknowledged remote Pause. Repeated frozen
position/generation/capture queries reuse the current result. Relevant measured joint support/age is required
for re-arm and activation; unknown/unsupported/held/stale geometry cannot supply an exit or re-entry.

A bounded identity-only history distinguishes exact canceled ACKs from forged/wrong ACKs: retired ACKs grant
no credit but do not kill a healthy current consumer. A new lease waits for the preceding live-resync receipt,
and target Pause reconciliation serializes before a new source control. Source command admission is bounded,
with independent Stop capacity. Reader IO closes before final-tail dispatch or explicit release; same-hash reopen
supports a later seek. Active range changes apply to the ACKed session immediately and publish metadata only
after the library pin/input lease clear. No captured settings, extra reader or digital transaction guesses are added.

## Verification mapped to outcomes

1. Runtime hand/state API: published browser graph/surface/module-boundary checks; current-profile/correction/clock/mesh input equivalence, 255 hands/empty/ties, causal warm-up bounds and exact shared contact oracle. Commands: runtime-filtered tsx tests for recorded-hand-source, hand-correction-ingress, hand-mesh-page and contact fixtures; API surface/recorded-input tests.
2. Hands target: node tests for hands-recorded-input and existing hand-session/clock/transport seams; independent paused-render control, muted drain longer than ten seconds, same worker/lease, duplicate Pause and missing/stale epoch regressions, fresh release/Resume and actual retirement. Inert test sources never become product targets.
3. Reader/scheduler: embedded playback tests use the actual merged reader/writer fixtures for v2/v3, metadata/equal-time sequence, incomplete frontier, file mutation, interrupted iterators, state-only events, supported-but-unrepresentable refusal, global backpressure, seek/Out and capture conflict. Assert reader stats/bounded look-ahead, no second parser/import boundary.
4. Single transport: actual plugin/Hands test seams in real isolated browser, light/dark/narrow layouts, held range drag/latest selection, Stop versus Hands Stop, backend work with drawer closed, no extra chooser/tooltip/viewport; link resolution check; relevant docs match delivered facts.

During implementation run focused changed tests and the CI public-build/embedded-boundaries test steps locally; include the Node module-boundaries gate and published-entry browser fixture so the previous CI mistake cannot recur. Use installed browser/toolchains, isolated output roots and existing public test harnesses; no full unrelated suite, no CI polling. Report optional skips/TODOs honestly.

Physical acceptance remains the person's sole working tracker only, using the first real clip created by capture, never an assumed existing recording. Until source/lifecycle/UI capture produces it, software fixtures are the available acceptance evidence. Later confirm same camera ownership through controls, competitor Busy, current processing once, safe contacts and fresh return; device clocks/driver behavior/gesture/mesh quality are not inferred from synthetic success.

## Risks / Trade-offs

- [State records exceed current normalized vocabulary] -> explicit additive negotiated state envelope and regression before scheduler binding, not silent skip or storage fork.
- [Muted live freshness clears/stops replay] -> independent producer health/drain and input gate/clock, tested past ten seconds and through Pause.
- [Paused render prevents cleanup] -> serialized asynchronous control with independent wall deadlines, not RAF-based application.
- [Late fits or identity reuse activates stale input] -> source/timeline/geometry fences and shared visible-capture re-arm oracle.
- [Reader cancellation leaks pinned file] -> settle one iterator before checkpoint/reset/close; ownership remains busy on unverified cleanup.
- [Generic transport mistaken for digital delivery] -> hands-only target/bridge advertised here, explicit refusal for unsupported representation and separate managed-owner evidence.

## Migration / rollback

No file/settings/provider ABI migration or raw rewrite. Keep legacy formats/readers/replay semantics. Publish additive API seams and pins before consumers. Rollback retires target/lease and scheduler, closes its reader, preserves clips/presets and leaves ordinary live Hands usable. The archived link fix does not rewrite acceptance metadata or a merged PR body. Stop and raise a coordinator decision if implementation needs to change product scope, C1–C9/H1–H5 meaning, storage grammar or supported typing semantics.
