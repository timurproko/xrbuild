# Design

## Start here

**One outcome:** a single recorded hands track becomes the hand input of the already-running authorized managed app, on the shared per-kind native lane. The next PR owns mixed mouse + hands transport; keyboard and new UI are excluded.

**Read/modify entry points:**
- Native: new `recorded_hands.{h,cpp}` policy; `recorded_lane.h` `Lane::finish`; `recorded_input_bridge.cpp` `eachLane/laneAt/start/request/done/nativeAbandon/deadlineExpired/laneLost/focusLost`; `main.cpp` `modes()`; CMake and `recorded_input_cef_main.cpp` modes-file registration.
- Runtime: new `live-hand-fence.ts` and `recorded-hands-native.ts` `createNativeHandsAdapter`; `recorded-input-native.ts` kind-routed dispatch/loss; `index.ts` constructor, `channel.onHands`, render sampling, Pause and disposal. Reuse `RecordedHandSource.reset/consume/reconstructionComplete/sample/release`, `HandFrameIngress.setInputClock/reset/silently/sample`, `Interactor.resetRecordedInput` and visible-capture evidence; do not fork them.
- Coordination: `recorded-input.ts` consumer types/broker requests, `managed-recorded-input.ts` negotiation and `recorded-input-native.ts` declarations in the panel; `packages/plugin-api/recorded-input.ts` remains the published re-export boundary.
- Recorder: `playback-normalize.mjs` single-track check; existing `RecordingPlayback` preflight/reconstruct/deliver and sole `input-reader.mjs` remain the scheduler/reader, not new implementations.
- Evidence: parameterize `recorded_lane_tests.cpp` and `recorded-input-cef.fixture.ts`; add fast fence/adapter/policy tests; refresh `prerequisite-producer.ts` reviewed pin and documentation.

**Done:** actual CEF runtime delivery from synthetic writer-created v3 data, current processing exactly once, applied ordered ACKs, silent bounded seek and shared contact oracle, frozen hand Pause, no stuck replay pinch/grab after cleanup, fresh live return, and the same fail-open terminal invariant for hands as mouse. Existing mouse and standalone Hands behavior stay unchanged.

## Context

See proposal.md for motivation. Main's archived `managed-hand-replay/design.md` records the approved remaining tasks and clock decision. The parked `a7681b7e` is reference only: its adapter/fence/frontier plumbing is partial and lacks native policy, runtime wiring and CEF/contact acceptance. It is not implementation evidence. The plan branch preserves that history but its content starts from merged main.

Binding contract: C3–C7 and H1–H5 in `docs/recorded-input-contract.md`, with the coordinator's explicit native fail-open rule superseding any wording that could leave live input muted after unverified cleanup. Standalone Hands from PR 185 stays exactly as on main, including its session/live barriers and backend scheduler.

## Goals / Non-Goals

**Goals:** isolated kind ownership, common input clock and consumption order, shared processing/contact semantics and bounded cleanup independent of rendering. Pure state logic gets fast tests before expensive CEF coverage.

**Non-Goals:** mixed-kind scheduling/reconstruction, keyboard, recorder target-selection/UI work, another reader/clock/hand pipeline, app-state rewind, OS injection, starting a tracker or changing ports 5192–5195. Managed target fixture injection is not a claim that the recorder drawer selects managed apps yet.

## Decisions

### Shared native lane and one terminal path

Implement the CEF-free hands policy (`acquire/gated/release/awaitingResync/failOpen`) as the second registered kind. Native advertisement is `hands/provider-hands-v1/raw` only with Hand selected (`!sel.inputs.empty()`); stereo is allowed. Runtime support must intersect that real native mode and current core policy.

Hands has an empty takeover and no mouse-style native blur plan. It uses reserved `hands-lost` cleanup answered after runtime cancellation. Focus/capture lifecycle remains routed through the shared machinery; it must not create another terminal path or inherit mouse button injection. Every confirmation, failure, expiry, abort, abandon, replacement, same-document retirement, navigation or lane loss ends through `Lane::finish`, with the original token/address/deadline retained. Unverified cleanup unconditionally frees both slots, releases replay ownership and clears replay muting by the existing five-second deadline, regardless of caller lifetime. Report `cleanup-unverified`, never falsely claim old app state was verifiably neutralized. Late receipts cannot reacquire or reset live input.

The runtime receives the exact kind termination and also bounds its ownership/cleanup without render ticks. It revokes old replay callbacks and clears source/interaction/mesh state; a lost receipt cannot strand its local live fence after native fail-open. Do not copy a mouse-specific recovery state machine or add a new cleanup caller dependency.

### One shared hand pipeline and fresh-live admission

Construct/register the adapter only after `index.ts` has ingress, interaction and reset hooks. Gate `channel.onHands` before ingress, interaction or mesh observation, while continuing existing channel/provider drain and health handling. Preserve current profile, correction failure/bypass policy, geometry, mesh settings, view and acquisition ownership.

Use a pure fence tracking the latest seen source sequence and mapped capture-time/uncertainty. Verified release discards muted data and requires a newer sequence, post-release capture and the existing 250-ms age/future/uncertainty checks; paused release additionally requires post-Resume capture. Reconnect seeds are not new observations. Unverified terminal cleanup ends replay ownership and clears muting unconditionally; ordinary live freshness and discontinuity re-arm still prevent stale poses or inherited activation. Missing publications mean Waiting/Stalled, not cached replay, synthetic emptiness or hardware fallback.

Feed recorded observations into the existing source before correction/geometry. Use its mapped input time for hand processing, interaction sampling and mesh pose association; keep correction/mesh/control deadlines on wall time. Apply profile geometry once and fence old fits, identities and callbacks. Pass `visibleCapture` evidence through the normal scene mapping into the existing interaction barrier. Adoption, seek/range and return to live reset pinch/grab, poke/volume contacts, drag and hand-derived pointer holds without activation; hidden warm-up or repeated renders cannot re-arm.

### Approved next-unconsumed frontier, not a weaker source check

Regression: reset at 0, complete reconstruction, consume offset 0, sample at 32, then receive the correctly ordered observation at 16: the current source correctly raises `event-frontier`.

Negotiate additive `inputFrontiers: 1` and optional consumer-request `nextInputOffsets` (kind to due unconsumed offset), using contract revision 5 without changing capability version 1. The single-kind broker derives this from first/next offsets, including controls/reset/reconstruction completion. Older consumers receive their existing shape. Sample monotonically at the minimum of acknowledged position plus elapsed playing wall time, Out and the known hand frontier. Freeze during Pause/warm-up; absent frontier preserves ordinary gap aging. Keep the shared source's event-frontier check and standalone Hands unchanged. A future mixed global successor is not automatically a kind-specific frontier.

### Reconstruction and evidence use existing seams

Pause freezes continuous drawn hands/mesh/hold and input time, without new debounce, interaction or repeated inference; verified Pause is not release. Seek/range reconstruct only `[max(0,P-1000),P)`, at most 2,000 observations/five wall seconds, silently; no historical gestures, pointer actions or mesh dispatch. Preview retains target Pause and is a causal approximation, not app rewind. Stop/Out/failure retire work and cancel holds independently of rendering.

Require one representable hands track for any target admitting hands, not merely `target.kind === 'hands'`. Keep mixed supported kinds refused before gates, with unsupported tracks reported and reader integrity/order retained. The existing writer, sole reader and backend feed the actual CEF runtime fixture; no private parser, fake ACK, synthetic OS event or alternate hand/contact oracle is acceptable.

## Done criteria and targeted commands

Extend the existing 108-row cleanup/interrupt/receipt table with a hands binding rather than creating independent hand ending cases. Include Pause, seek/range reset, Stop/Out, focus loss, hash retirement, navigation, lane loss and aborted caller, with on-time/late/absent receipts; assert deadline-owned cleanup, both slots free, ownership/muting ended and fresh live hand acceptance after every unverified end. Real CEF binds those traces to actual runtime source/gesture state and verifies no stuck pinch/grab, no historical activation and ordinary later re-armed interaction. Successful Pause keeps its specified frozen continuous state until resume/release.

All scratch, logs, native build output and disposable workspaces go in the assigned external task folder. Before implementation tests, obtain that folder's actual DOS short path using the filesystem short-path API; set `ROOT` to that real path, not a junction or nonexistent spelling. Set existing browser/toolchain/dependency variables through normal discovery (`XRB_TEST_BROWSER`, `CMAKE`, `GENERATOR`, `DEPS`). Create separate short subdirectories there. No full local suite; the following are focused checks for the touched lane and its required integration gates:

```text
pnpm --dir packages/runtime exec tsx --test test/live-hand-fence.test.ts test/recorded-hands-native.test.ts test/recorded-hand-source.test.ts test/recorded-input-native.test.ts test/recorded-mouse-native.test.ts
node --test packages/control-panel/test/recorded-input.test.ts packages/control-panel/test/managed-recorded-input.test.ts packages/control-panel/test/recorded-input-socket.test.ts packages/control-panel/test/recorded-input-policy.test.ts packages/plugin-api/test/recorded-input.test.ts packages/plugin-api/test/surface.test.ts
node --test packages/control-panel/test/hands-recorded-input.test.ts packages/control-panel/test/hands-stream.test.ts
node --test embedded/plugins/hand-recorder/test/playback.test.mjs
pnpm check:types
pnpm check:names
node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs
node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts
"$CMAKE" -S native/host -B "$ROOT/n" -G "$GENERATOR" -A x64 -DXRB_THIRD_PARTY="$DEPS"
"$CMAKE" --build "$ROOT/n" --config Release --clean-first --parallel
"$ROOT/n/Release/recorded-lane-tests.exe"
"$ROOT/n/Release/recorded-hands-tests.exe"
"$ROOT/n/Release/recorded-mouse-tests.exe"
"$ROOT/n/Release/recorded-input-authority-tests.exe"
XRB_TEST_ROOT="$ROOT/c" XRB_TEST_RECORDED_INPUT_HOST="$ROOT/n/Release" node --test --test-concurrency=1 packages/control-panel/test/recorded-input-cef.fixture.ts
XRB_TEST_ROOT="$ROOT/d" XRB_DELIVERED_INPUT_FIXTURE="$ROOT/n/Release/delivered-input-tests.exe" node --test --test-concurrency=1 packages/control-panel/test/delivered-input-native.fixture.ts
XRB_TEST_ROOT="$ROOT/p" node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts
XRB_TEST_ROOT="$ROOT/e" node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts
```

Run shared contact-rearm conformance through the managed adapter plus existing standalone Hands focused regressions. Use an explicit prepared embedded workspace where owner checks need one; retain browser/native fixture requirements rather than treating skips as passes. Recompute the reviewed producer fingerprint only after auditing all changed native sources/CMake, then run its pin tests; never weaken the pin. Every native target used above, including the CEF executable and any isolated-desktop runner, is built fresh (`--clean-first`); CI's skipped native job is not evidence of a build. Public-build and embedded boundaries use the short real `XRB_TEST_ROOT`, browser discovery and checked native workspace when required. Report exact commands, skips and results, with no tracker/device acceptance claim.

## Risks / Trade-offs

- Clock-frontier plumbing can accidentally change other consumers → additive negotiation, old-shape tests and the 0/32/16 regression; no source-check weakening.
- Native ownership ends while runtime remains muted → shared terminal notification plus render-independent runtime expiry and table-driven CEF fresh-live assertions.
- Cleanup cannot prove arbitrary app-state rollback → retain explicit unverified diagnostics; ensure runtime-owned gesture/contact cancellation without promising user callback rollback.
- Synthetic coverage is mistaken for physical acceptance → label it synthetic throughout; the person separately checks the sole tracker after delivery.

## Migration Plan

No file/settings/UI migration or provider lifecycle change. Older peers keep live input and advertise no managed hands support. Rollback removes the hands registration/binding, retaining recordings, the shared lane and ordinary mouse/standalone Hands behavior. This plan does not implement mixed transport or select managed targets in the recorder drawer.
