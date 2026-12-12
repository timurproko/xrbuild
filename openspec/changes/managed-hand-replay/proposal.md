# Proposal

## Why

Mouse replay into running managed Desktop apps is on main (PR 193, hardened by PR 198), and standalone Hands replay is on main (PR 185). The person's 2026-12-12 scope is mouse and hands now, keyboard later, with a shared per-kind native lane so any kind can be added without redesign. The native transaction machinery is still mouse-only, and a running managed app cannot yet receive a recorded hands track as its hand input.

## What Changes

- Turn the mouse-only transaction machinery in `recorded_input_bridge.cpp` into one shared per-kind lane (takeover, guard/receipt, data and reserved cancel slots, focus loss, lost-lane cleanup and deadlines parameterised by kind). Mouse behaviour is unchanged.
- Decide review item D1 on purpose: a native cleanup that is in flight (or newly started) when the core lane is lost is bounded by the same token-bound deadline as a takeover; on expiry the lane ends ownership and live input returns only after neutral evidence. No unbounded quarantine remains.
- Make the adopt-cancel takeover fixture deterministic (native deadline 20000 ms in that case).
- Register the `hands` kind (`provider-hands-v1`, mode `raw`) on the managed lane: native advertises it when the app has hand input, the runtime binds a managed hands adapter that reuses PR 185's `RecordedHandSource`, `HandFrameIngress` input clock/reset and `Interactor.resetRecordedInput` contact barrier. Live native hand frames are fenced while replay owns hands and return only through a fresh-live watermark. Pause, seek/range, Stop/Out and core-lane loss release without stuck pinch or grab; seek reconstructs from the accepted one-second causal warm-up without replaying historical gestures.
- Let the recorder's existing normalizer admit a single hands track for a managed app target. Mixed mouse+hands clips stay refused (next PR).

## Capabilities

### New Capabilities

None; extend the existing recorded-input boundary.

### Modified Capabilities

- `recorded-input`: shared per-kind native lane with bounded lost-lane cleanup; managed app hands delivery, fresh-live fence and release.
- `app-runtime`: automatic binding of the managed hands adapter to the current native consumer and the app's own hand ingress.

## Impact

Native host bridge (`recorded_input_bridge.{h,cpp}`), a new CEF-free lane header and hands policy with native unit tests, `main.cpp` mode advertisement, the CEF fixture executable; runtime managed native lane, a new managed hands adapter and pure live-hand fence, `index.ts` wiring; recorder `playback-normalize.mjs`; synthetic v3 reader-to-CEF tests; `docs/recorded-input.md` and the contract progress line. Native source changes need a new reviewed prerequisite-producer pin. No device, no keyboard, no mixed mouse+hands transport, no new UI, no file-format change, no provider start/stop, no app-state rewind.
