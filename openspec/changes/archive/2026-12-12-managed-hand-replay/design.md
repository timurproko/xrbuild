# Design

## Start here

**This PR's goal:** one shared per-kind native lane, unchanged ordinary mouse delivery, and bounded cleanup with fail-open return of the owner's live input on every unverified end. Managed hands replay is explicitly a separate follow-up; its approved tasks and clock decision are retained below for a fresh implementer.

**Read first:** `native/host/src/recorded_lane.h` (`LaneTransaction`, `Lane::store/slotOf/convertLost/takeNative/abandon`); `recorded_input_bridge.cpp` (`eachLane`, `laneAt`, `start`, `request`, `done`, `nativeAbandon`, `deadlineExpired`, `laneLost`, `focusLost`, `kInputGuard`); `recorded_mouse.{h,cpp}` (unchanged policy); `main.cpp` focus/capture-loss forwarding; `native/host/tests/recorded_lane_tests.cpp`; `packages/control-panel/test/recorded-input-cef.fixture.ts` (unconfirmed takeover/Pause/release cases).

Binding inputs remain the person's recorder decisions (mouse and hands now, keyboard deferred), revision-4 `docs/recorded-input-contract.md` C3–C7 and H1–H4, and `docs/recorded-input.md`. This PR delivers only the native-lane foundation, not another target kind.

## Shared per-kind native lane

`recorded_lane.h` holds one policy and leased document per kind, a data slot `[0]`, reserved cancellation slot `[1]`, per-kind tokens and Consumer/Blur/Takeover/Lost transactions. The bridge supplies CEF guard delivery, injection, replies and delayed tasks. `eachLane`/`laneAt` route those operations; mouse is the only production registration in this change.

Renderer messages retain per-kind names. Mouse packets/messages, refusal codes, native injection order, cancellation suppression and dispatch receipts stay unchanged. `kInputGuard` arms by kind; only mouse observes DOM events. Adoption gates admitted kinds synchronously, defers forwarding until their takeovers finish, and abandons the gated set on takeover failure. Focus/capture loss now enters `inputFocusLost` and the shared blur path.

Integration with main `587cc337` required manual resolution in `recorded_input_bridge.cpp`, `recorded_input_bridge.h` and `prerequisite-producer.ts`. The mouse sink retains main's `mouseTransition` callback on CEF and DevTools routes for delivered-input capture-loss ordering, alongside the shared lane and bounded release cleanup. Applied Pause and the exported replay fixture sink are retained unchanged; the combined producer pin is recomputed.

The parked keyboard branch's commit `08826788` was reference only. Its sound lane structure was extracted without keyboard planners, editable/text facts, unobservable receipts or verification code.

## Bounded Lost cleanup

Every cleanup owns its original document, token and absolute deadline from creation (5000 ms in production), including Pause, blur, release, takeover, new Lost cleanup and data-association cancellation. The timer is scheduled before publishing its guard; Lost conversion preserves that deadline. `Lane::finish` is the sole terminal function for confirmation, failure, expiry, caller abort, abandon, replacement and document loss.

**Coordinator decision superseding the earlier neutral-fenced failure policy:** expiry or any unverified cleanup end unconditionally disarms exact guard tokens, frees both slots, releases replay policy ownership and clears live-muting state. Live input returns fail-open, independent of caller/consumer state, lane loss, live neutral evidence or another release attempt. A fresh physical down/up must click normally. The app may still hold an old unverified replay press; record `cleanup-unverified` rather than claiming neutralization. Replay authority/activity may stay unavailable, but the owner's own live mouse cannot stay muted. No OS input, synthetic activating up or app-state rollback is added. Successful Pause/blur still owns its ongoing replay; a normal verified Stop retains its existing neutral/live-resync barrier.

**Failure sequences and direct invariant coverage:** release can end ownership before its guard confirms; a live up can then clear `lane.scope`. A hash change during pending Pause can abort that caller and fail its release behind an occupied slot while the core remains connected. Merely disarming a transaction is insufficient: ownership itself must end in the same terminal function. Cleanup remains addressed by `tx.scope`, but failure recovery never depends on that separate live-resync address or a later caller.

The pure table covers 4 cleanup kinds × 9 interruptions (none, live move/up/down, focus loss, hash, navigation, core-lane loss, caller abort) × 3 receipts (on-time, late, never): 108 rows. Every unverified end directly asserts both slots free, policy not gated/not awaiting resync, an explicit cleanup-unverified diagnostic and successful fresh live down/up without a preliminary neutral up. On-time successful Pause/blur is followed by normal verified Stop, not treated as a failed replay. Real-CEF cases cover all three review sequences, the 20 live/focus/lane-loss rows without neutral preconditioning, Pause hash/navigation/caller-abort with all three receipt timings, and missing receipts beyond the production deadline.

The adopt-cancel CEF case sets native deadline 20000 ms so the core's 5000 ms adoption timeout wins deterministically. The native-deadline case remains shortened to 1500 ms. Unconfirmed takeover proves bounded ownership, ignored late receipts and fail-open return; successful subsequent explicit replay still uses ordinary verified release/resync.

## Done criteria and targeted commands

Mouse uses the shared lane; pure lane, mouse and authority tests pass; the 108-row pure fail-open table, real-CEF interruption regressions and mouse/reader/backend regressions pass. Every native target is freshly rebuilt after native changes. Integration with main retains both the lane and delivered-input fixes; the reviewed prerequisite-producer fingerprint is recomputed from that combined source.

```text
cmake -S native/host -B C:/x/rhb -G "Visual Studio 18 2026" -A x64 -DXRB_THIRD_PARTY=D:/Git/xrbuild/.cache/native-deps
cmake --build C:/x/rhb --config Release --clean-first --parallel
C:/x/rhb/Release/recorded-lane-tests.exe
C:/x/rhb/Release/recorded-mouse-tests.exe
C:/x/rhb/Release/recorded-input-authority-tests.exe
XRB_TEST_ROOT=C:/x/rh XRB_TEST_RECORDED_INPUT_HOST=C:/x/rhb/Release node --test --test-concurrency=1 packages/control-panel/test/recorded-input-cef.fixture.ts
XRB_TEST_ROOT=C:/x/rhd XRB_DELIVERED_INPUT_FIXTURE=C:/x/rhb/Release/delivered-input-tests.exe node --test --test-concurrency=1 packages/control-panel/test/delivered-input-native.fixture.ts
node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts
pnpm check:types
node tools/name-guard/name-guard.mjs check
node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs
XRB_TEST_ROOT=C:/x/rhpb node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts
```

Embedded owner/fixture checks use a short `XRB_TEST_ROOT`, explicit existing `XRB_TEST_BROWSER`, and `XRB_TEST_NATIVE_WORKSPACE` as previously recorded. No full local suite, tracker/device or ports 5192–5195.

## What must not change

Ordinary mouse mapping/packets/refusals/native default behavior and the 5000 ms production deadline (the explicit unverified-cleanup fail-open policy is the approved exception); standalone Hands processing, source/clock/contact seams and acquisition; file format/storage, recorder transport/UI and provider lifecycle. No keyboard, mixed transport, managed hands registration, OS injection or app-state rewind is delivered here.

## What this PR delivered / what remains

### Delivered here

The shared native lane and bounded lost-lane cleanup, including cancellation after release has already ended policy ownership, with pure bookkeeping tests, real-CEF regression coverage and reviewed producer enrollment. The approved second outcome is not implemented by this PR.

### Follow-up state and entry points

Partial managed-hands work is preserved at commit `a7681b7e80f113180d25f0b1f7f185fefeb62ffe` on `feature/recorder-replay-hands-kind`, based on `bc840331`. No follow-up PR was opened. It includes runtime adapter/fence/frontier plumbing and tests, but no native hands policy/advertisement, runtime `index.ts` binding, managed contact oracle or v3-to-CEF hands coverage. A fresh implementer must carry the separate follow-up scope rather than infer delivery from this handoff.

Read `RecordedHandSource` (`reset/consume/reconstructionComplete/sample/release`), `HandFrameIngress` (`setInputClock/reset/silently/sample`), `Interactor.resetRecordedInput` and visible-capture `update`, runtime `recorded-input-native.ts` and `index.ts` (`channel.onHands`, normal render sampling), Hands module `hands-view.js` recorded operations and `hands-session.js` live barriers, and recorder `playback-normalize.mjs`/`playback.mjs`. Reuse these seams; do not copy processing or contact rules.

Native hands should own a second lane with an empty takeover, no blur and runtime-acknowledged `hands-lost` cleanup bounded by the native deadline. Advertise `hands/provider-hands-v1/raw` only when hand input is selected (`!sel.inputs.empty()`); stereo is allowed. Runtime support requires native hand policy. The host continues publishing live HANDS; a runtime fence mutes ingress/interaction/mesh while replay owns hands and requires sequence/capture-time watermarks, the existing 250 ms freshness bound and post-Resume capture after paused release. Pause freezes continuous hand state. Seek/range uses the accepted silent one-second/2000-observation/five-wall-second warm-up; Stop/Out/lane loss cancels without activation. The normalizer admits one hands track for a managed target and still refuses mixed kinds. Synthetic v3 writer/sole-reader/backend cases must prove actual runtime delivery, Stop and lane loss; pure fence tests do not establish device acceptance.

### Clock decision already approved by the coordinator (option A)

**Reproduction:** `RecordedHandSource.reset(0)` → reconstruction complete → consume offset 0 → sample at 32 → receive the correctly ordered next observation at 16 produces `event-frontier`. Blindly advancing from last acknowledged position by elapsed wall time allows ordinary transport jitter to break the strict source frontier.

**Decision:** propagate the next-unconsumed frontier to the managed adapter as an additive optional consumer-request field, negotiated with the contract's existing additive version mechanism (partial implementation uses revision 5, `inputFrontiers: 1`, `nextInputOffsets` kind → offset; capability version remains 1). The field identifies the next due not-yet-consumed observation for that kind; absent means none is known. Sample at the minimum of last acknowledged position advanced by wall time and that frontier, never backwards; freeze during Pause/warm-up. With no frontier known, stalled delivery still ages the hand through ordinary support grace. Older consumers retain their request shape. Do **not** weaken the shared source's `event-frontier` check or change late-observation semantics. Standalone Hands replay stays exactly as on main. Carry the reproduction as a managed-adapter regression.

### Outcome 2 tasks retained verbatim (follow-up only, not this change's tasks)

- [ ] 2.1 Add CEF-free `native/host/src/recorded_hands.{h,cpp}` policy (acquire, gated, release, awaiting-resync) with native tests; register it as the hands lane (admit hands track descriptors, empty takeover, no blur, `hands-lost` Lost plan answered by the runtime).
- [ ] 2.2 Advertise `hands/provider-hands-v1/raw` in `main.cpp` `modes()` when the app's hand input is selected; the CEF fixture executable reads it from its modes file.
- [ ] 2.3 Generalise the runtime native lane in `recorded-input-native.ts` per kind (mouse unchanged) and add the hands lane messages (`hands` slots, `hands-lost`).
- [ ] 2.4 Add pure `packages/runtime/src/live-hand-fence.ts` with tests: sequence and capture-time floors, 250 ms age, post-Resume capture, reconnect seeds refused.
- [ ] 2.5 Add `packages/runtime/src/recorded-hands-native.ts` (`createNativeHandsAdapter`) over `RecordedHandSource` with tests: adopt, consume, Pause freeze, seek warm-up without historical gestures, release, lane loss, H4 contact case.
- [ ] 2.6 Wire `index.ts`: bind the hands adapter, mute `channel.onHands` while owned and feed the fence, sample replay hands in the render path with visible-capture evidence.
- [ ] 2.7 `playback-normalize.mjs`: one representable hands track for any target admitting hands; mixed kinds still refused; owner tests.
- [ ] 2.8 CEF fixture cases with a synthetic v3 hands clip through the sole reader and backend: delivery into the page runtime, Stop and lane loss without activation; mouse round trips unchanged.
- [ ] 2.9 Update the producer pin, `docs/recorded-input.md` and the contract progress line.
