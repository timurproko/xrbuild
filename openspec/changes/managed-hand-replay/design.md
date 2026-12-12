# Design

## Start here

**Goal.** (1) One shared per-kind native lane in `recorded_input_bridge.cpp`, mouse behaviour unchanged, with lost-lane cleanup bounded. (2) A recorded hands track replays into the already-running managed app as that app's hand input, through the same lane and PR 185's hand seams.

**Binding inputs.** The person's decisions (`recorder-any-input/decisions.md`, last section 2026-12-12: mouse and hands now, keyboard deferred, everything input-agnostic, merge per outcome, small PRs); `docs/recorded-input-contract.md` C3–C7 and H1–H4; `docs/recorded-input.md`; umbrella plan PR 178 outcome "Managed hand replay reuses shared processing, clock and fresh-live fences".

**Read first, by name.**

- Native: `native/host/src/recorded_input_bridge.cpp` — `BrowserBridge::Impl::MouseTx`, `mouseStart`, `mouseArmed`, `mouseDone`, `mouseFailed`, `mouseTakeoverAbandon`, `mouseTakeoverExpired`, `mouseLost`, `mouseRequest`, `core()` (adopt branch), `session.onLost`, `kMouseGuard`; `recorded_input_bridge.h` (`setTakeoverDeadline`, `mouseFocusLost`); `recorded_mouse.h` (`mouse::Policy`, `Plan`); `native/host/src/main.cpp` around `BrowserBridge::create` (the `modes()` lambda); `native/host/tests/recorded_input_cef_main.cpp` (modes file, `takeover-deadline`, `guard-hold`, `guard-flush`).
- Reference only: commit `08826788` on parked branch `feature/recorder-replay-keyboard` (PR 195), "generalize the native mouse transaction machinery into one per-kind lane". Its `Lane<P, PlanT>` template, `eachLane`, kind-routed guard and the D1 decision are sound; take them. Drop everything keyboard (`recorded_keyboard.*`, `unobservable` receipts, `verify`, keyboard commands).
- Runtime: `packages/runtime/src/managed-recorded-input.ts` (`ManagedInputKindAdapter`, `ManagedRecordedInputConsumer`); `recorded-input-native.ts` (`connectNativeRecordedInput`, `NativeMouseLane`); `recorded-mouse-native.ts` (adapter shape to mirror); `recorded-hand-source.ts` (`RecordedHandSource`); `hand-source.ts` (`HandFrameIngress.setInputClock/reset/silently/sample`); `interaction/core/interactor.ts` (`resetRecordedInput`, `update(..., { sequence, visible })`); `index.ts` (`connectNativeRecordedInput` call, `channel.onHands`, `handIngress.onReset`, the render-time hand sampling).
- Hands module wiring to copy, not fork: `packages/control-panel/ui/hands-view.js` (`beginRecorded`, `consumeRecorded`, `completeRecorded`, `recordedPause`, `releaseRecorded`, `updateRecorded`) and `hands-session.js` (`liveBarrier`, the `returning`/`sequenceFloor`/`liveFloor` admission in `tick`).
- Recorder: `embedded/plugins/hand-recorder/playback-normalize.mjs` (`playbackNormalizer`), `playback.mjs` (hand warm-up path).
- Tests: `packages/control-panel/test/recorded-input-cef.fixture.ts` (`setup`, `mouseLane`, `unconfirmedTakeover`, the core-lane-loss case, `mouseClip`/`recorder` round trips), `recorded-input-cef-page.ts`; `packages/runtime/test/recorded-hand-source.test.ts`, `recorded-mouse-native.test.ts`, `recorded-input-native.test.ts`, `recorded-input-conformance.ts` (`contact-rearm-after-discontinuity`).

## Decisions

### D1. One shared per-kind native lane

Lift the mouse transaction bookkeeping into a CEF-free template, `native/host/src/recorded_lane.h`: per kind one policy, one leased scope, a data slot `[0]` and a reserved cancel slot `[1]`, per-kind tokens, and transaction kinds `Consumer`, `Blur`, `Takeover`, `Lost`. The bridge supplies CEF I/O through a small per-kind sink: send guard/plan to the renderer, inject (mouse: `injectMouse`), reply, post `<kind>-cancelled`. Bridge methods become `eachLane`/`laneAt` loops over registered lanes, exactly as commit `08826788` does, so a later kind is one more lane, not new machinery.

- Renderer messages keep their names per kind: `recorded-input-<kind>`, `-armed`, `-done`. Mouse messages and packets stay byte-identical (`type: "mouse"`, `mouse-busy`, `mouse-unassociated`, `mouse-live`, `mouse-cancelled`).
- The private page guard (`kMouseGuard` → `kInputGuard`) keeps one armed plan per kind; only mouse observes DOM events. Hands has no DOM guard (see D3).
- Adopt: every admitted kind is gated synchronously before the renderer sees the adoption; the deferred adoption is forwarded only after every kind's takeover finished (`waiting` check from `08826788`). A takeover failure refuses the whole adoption and abandons every gated kind.
- Focus loss (`mouseFocusLost` → `inputFocusLost`) runs each lane's `Blur`; hands declares no blur (decision 8: focus loss is a gap, not a cleanup).
- **No behaviour change for mouse.** The existing CEF fixture and `recorded-mouse-tests` are the regression and must pass unchanged, except the deliberate test fix below.

### D2. Lost-lane cleanup is bounded (review item D1)

Today `mouseLost()` turns an in-flight takeover into `Lost` and its deadline then returns early, so an unconfirmed guard keeps the gate and the live mute until navigation or close. Decision: a native `Lost` cleanup, whether newly started or converted from an in-flight takeover or cancellation, carries the same token-bound deadline (`takeoverDeadlineMs`, 5000 ms in production). On expiry the lane disarms only that token, ends ownership, and keeps `awaitingResync`, so live input returns only after neutral evidence — the same end state as an abandoned takeover. Late receipts miss by token. The fail-closed quarantine is therefore at most one deadline long, never unbounded. Document this in `docs/recorded-input.md`.

Test fix from the mouse-hardening review: the adopt-cancel case sends `takeover-deadline 20000` (`unconfirmedTakeover(t, 20000, /adopt-timeout/)`), so core 5000 ms always beats native 20000 ms, and the native-deadline case keeps 1500 ms. Add one CEF case: core lane lost while a takeover is held unconfirmed → bounded at the shortened deadline, gate free, live returns after neutral.

### D3. Hands on the lane: runtime sink, native ownership

Hand input reaches a managed app through the runtime's `HandFrameIngress` (from `channel.onHands`), not through CEF input events. So:

- **Delivery and fence live in the runtime.** Recorded hand observations are applied by a new managed adapter `createNativeHandsAdapter` (`packages/runtime/src/recorded-hands-native.ts`) that drives the app's own `RecordedHandSource(handIngress, { resetInteraction: () => interaction.resetRecordedInput() })`. Geometry, profile, correction, filters, gestures, interaction and mesh are the app's current ones (H1). Do not copy `RecordedHandSource` or the contact barrier.
- **Native keeps ownership honest.** A CEF-free hands policy (`native/host/src/recorded_hands.{h,cpp}`: `acquire`, `gated`, `release`, `awaitingResync`, `resynced`) is registered as the second lane. Its takeover plan is empty (the runtime's synchronous `gate` resets interaction without activation before the adopt ACK). Release goes through the hands lane's cancel slot (`{type:'hands', slot:'cancel', release:true}`) so native knows when ownership ends. The runtime answers native hands plans itself; the receipt is the runtime adapter's own, at the same trust level as consume ACKs.
- **Lane loss.** When the core lane is lost while hands are owned, native starts a `Lost` hands transaction: it posts `{type:'hands-lost', token}` to the document, the runtime adapter releases (reset interaction without activation, restore the live clock, arm the live fence) and replies `{type:'hands', slot:'cancel', token, done:true}`. D2's deadline bounds it; no document means nothing to release.
- **Native advertisement.** `main.cpp`'s `modes()` adds `{kind:'hands', schema:'provider-hands-v1', mode:'raw'}`, available when the app's hand input is selected (`!sel.inputs.empty()`), reason `hands-disabled` otherwise. Stereo is allowed. The runtime adapter reports available only when `handIngress.policy === 'native'`.
- **Live hands are not gated natively.** The host keeps publishing HANDS (other consumers and the fence need them); the runtime mutes `channel.onHands` admission while replay owns hands.

### D4. Fresh-live fence (H2)

New pure `packages/runtime/src/live-hand-fence.ts`, modelled on Hands' `liveBarrier`: on release record the highest seen live sequence and the release time on the page clock; admit a live frame only when `seq > floor`, `hostToPage(capture) - uncertainty > releaseTime` and age ≤ the existing 250 ms bound. The first admitted frame calls `acknowledgeLiveResync(identity, 'hands')`. While muted, live frames update only the seen-sequence watermark. If the app is paused at release, require a capture after Resume. Old frames seeded by `host_channel` on reconnect fail the floors. Unit tests cover each refusal.

### D5. Clock, Pause, seek, release

- Requests carry `positionMs` and, when `inputFrontiers: 1` is negotiated, optional `nextInputOffsets` (kind → next due not-yet-consumed offset in milliseconds). This is an additive revision-5 contract feature; capability version remains 1 and older consumers keep their existing requests. For this single-kind transport the broker derives it from first/next offsets; absent means no pending observation is known. The adapter samples at the minimum of last acknowledged position advanced by wall time and that frontier, never backwards, frozen on Pause and during warm-up. Without a known frontier a stalled scheduler still ages the hand through ordinary support grace. This prevents consume at 0 → sample at 32 → delayed next observation at 16 from failing the shared source's strict `event-frontier` check; that check and standalone Hands semantics remain unchanged (coordinator decision, option A).
- The render path, while hands replay owns the ingress, samples `RecordedHandSource.sample(position)` and passes `{ sequence: visibleCapture, visible }` to `interaction.update`, exactly as `hands-view.js` `updateRecorded` does.
- `control pause/resume` → `setPaused`; the drawn hand and hold freeze (H3), nothing is released (hands are continuous, not digital controls).
- `seek/range` → `reset(position, timeline)` (contact barrier), silent consumes of `[P-1000, P)` (bounded 2000 observations, 5 s), then `reconstructionComplete`. No historical gesture/interaction/mesh dispatch.
- `release` (Stop, Out, selection change) → `release()` restores the live clock and resets interaction; ACK `resynced:false`; D4 finishes the resync.

### D6. Recorder normalizer

`playbackNormalizer` already maps `provider-hands-v1` to mode `raw`. Generalise "one representable provider track" from `target.kind === 'hands'` to any target admitting hands. Mixed admitted kinds stay refused ("Mixed supported input kinds are not playable yet"). The CEF mouse round trip keeps a mouse-only native modes file, so its hands track stays reported as unsupported.

## Outcomes, done-criteria and tests

1. **Shared per-kind native lane, mouse unchanged, lost-lane cleanup bounded.** Done when: mouse runs only through the lane template; `recorded-lane-tests` (new, CEF-free) cover slot/token/kind transitions, D2 expiry and late receipts; `recorded-mouse-tests` and `recorded-input-authority-tests` pass; every existing recorded-input CEF case passes, with the adopt-cancel case at native 20000 ms and the new lost-during-takeover case.
2. **Managed hands replay into the running app.** Done when: native advertises hands and the hands lane; runtime binds the hands adapter; unit tests prove adopt/consume/Pause/seek/release/lost, the H4 contact case through the managed adapter (no stuck pinch or grab, no historical gesture after seek) and every fence refusal; the normalizer admits one hands track for a managed target and refuses mixed; CEF cases with a synthetic v3 hands clip through the sole reader and backend prove delivery into the page runtime, Stop and lane loss without activation.

**Commands** (short `XRB_TEST_ROOT` such as `C:/x/rh`; native build fresh, every target):

```
cmake -S native/host -B C:/x/rhb -G "Visual Studio 18 2026" -A x64 -DXRB_THIRD_PARTY=<existing .cache/native-deps>
cmake --build C:/x/rhb --config Release --parallel
C:/x/rhb/Release/recorded-lane-tests.exe; C:/x/rhb/Release/recorded-mouse-tests.exe; C:/x/rhb/Release/recorded-input-authority-tests.exe
XRB_TEST_ROOT=C:/x/rh XRB_TEST_RECORDED_INPUT_HOST=C:/x/rhb/Release node --test --test-concurrency=1 packages/control-panel/test/recorded-input-cef.fixture.ts
pnpm --filter @app/runtime exec tsx --test test/recorded-hands-native.test.ts test/live-hand-fence.test.ts test/recorded-input-native.test.ts test/recorded-mouse-native.test.ts test/recorded-hand-source.test.ts
XRB_PLUGIN_API=<repo>/packages/plugin-api/index.ts node --test embedded/plugins/hand-recorder/test/playback.test.mjs embedded/plugins/hand-recorder/test/mouse-playback.test.mjs
node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts
```

**CI-critical steps before each push:** `pnpm check:types`; `node tools/name-guard/name-guard.mjs check`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs` (new runtime modules must be reachable from their declared consumers); update `REVIEWED_PREREQUISITE_PRODUCER` in `packages/control-panel/src/prerequisite-producer.ts` with a comment naming the changed native inputs, then the producer tests; `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts` with a short `XRB_TEST_ROOT`; the embedded boundaries job (`pnpm test:embedded --workspace=.artifacts/embedded-boundary-ci` with `XRB_TEST_BROWSER`, then the native-build/embedded-workflows fixture list from `ci.yml` with short `XRB_TEST_ROOT` and `XRB_TEST_NATIVE_WORKSPACE`); the recorded-input CEF fixture on a fresh build.

## What must not change

- Mouse: every packet, refusal code, message name, deadline value (5000 ms production) and DOM outcome. No mouse test is weakened; only the adopt-cancel case gains `takeover-deadline 20000`.
- PR 185 seams: `RecordedHandSource`, `HandFrameIngress`, `Interactor.resetRecordedInput` are reused, not copied; the standalone Hands target and its session fence are untouched.
- No keyboard code, no mixed mouse+hands transport, no new UI, no file format or storage change, no provider start/stop/reconfigure, no OS input injection, no app-state rewind.
- Capture integration still writes the mouse track only.
- No tracker or device; ports 5192–5195 are not used.

## Risks

- [Template refactor changes mouse timing] → mouse paths keep their order of operations; the full CEF fixture is the regression.
- [The runtime's hands receipt is app-world code] → acceptable: hand cleanup is runtime state, consume ACKs already trust the runtime; the native deadline still bounds a silent document.
- [The CEF fixture cannot publish live HANDS] → the fence is proven by pure runtime tests with a fake channel; the gap is stated in the report.
- [Physical acceptance] → synthetic clips only; the person checks with the real tracker after merge.
