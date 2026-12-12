## 1. Shared per-kind native lane, mouse unchanged, lost-lane cleanup bounded

- [x] 1.1 Add CEF-free `native/host/src/recorded_lane.h`: per-kind lane with data and reserved cancel slots, tokens and Consumer/Blur/Takeover/Lost transactions; bridge supplies CEF I/O through a per-kind sink (reference: commit 08826788).
- [x] 1.2 Move mouse in `recorded_input_bridge.{h,cpp}` onto the lane: kind-routed guard (`kInputGuard`), `eachLane`/`laneAt`, `inputFocusLost`; mouse packets, names, refusal codes and the 5000 ms deadline unchanged.
- [x] 1.3 Bound lost-lane cleanup: an in-flight or new native Lost cleanup gets the token-bound deadline; on expiry disarm that token, end ownership, keep awaiting-resync.
- [x] 1.4 Add `recorded-lane-tests` (CMake target) for slot/token transitions, deadline expiry, Lost conversion and late receipts.
- [x] 1.5 CEF fixture: adopt-cancel case sends `takeover-deadline 20000`; new case for core-lane loss during an unconfirmed takeover.
- [x] 1.6 Update the prerequisite-producer pin and its comment; document the bounded lost-lane rule in `docs/recorded-input.md`.

## 2. Managed hands replay into the running app

- [ ] 2.1 Add CEF-free `native/host/src/recorded_hands.{h,cpp}` policy (acquire, gated, release, awaiting-resync) with native tests; register it as the hands lane (admit hands track descriptors, empty takeover, no blur, `hands-lost` Lost plan answered by the runtime).
- [ ] 2.2 Advertise `hands/provider-hands-v1/raw` in `main.cpp` `modes()` when the app's hand input is selected; the CEF fixture executable reads it from its modes file.
- [x] 2.3 Generalise the runtime native lane in `recorded-input-native.ts` per kind (mouse unchanged) and add the hands lane messages (`hands` slots, `hands-lost`).
- [x] 2.4 Add pure `packages/runtime/src/live-hand-fence.ts` with tests: sequence and capture-time floors, 250 ms age, post-Resume capture, reconnect seeds refused.
- [ ] 2.5 Add `packages/runtime/src/recorded-hands-native.ts` (`createNativeHandsAdapter`) over `RecordedHandSource` with tests: adopt, consume, Pause freeze, seek warm-up without historical gestures, release, lane loss, H4 contact case.
- [ ] 2.6 Wire `index.ts`: bind the hands adapter, mute `channel.onHands` while owned and feed the fence, sample replay hands in the render path with visible-capture evidence.
- [ ] 2.7 `playback-normalize.mjs`: one representable hands track for any target admitting hands; mixed kinds still refused; owner tests.
- [ ] 2.8 CEF fixture cases with a synthetic v3 hands clip through the sole reader and backend: delivery into the page runtime, Stop and lane loss without activation; mouse round trips unchanged.
- [ ] 2.9 Update the producer pin, `docs/recorded-input.md` and the contract progress line.
