# Proposal

## Why

Native mouse replay is on main (PR 193). The managed-native keyboard registry is still empty, so a recorded keyboard track cannot play in the running Desktop app. This slice makes synthetic recorded keys, typing and IME composition reach the app again as real delivered input. It reconstructs held state safely on seek and adoption, and cancellation cannot leave keys or modifiers stuck, type text twice or activate anything. It first closes the three follow-ups from the approving review of PR 193.

## What Changes

- Fix the three PR 193 review follow-ups, each with a regression test:
  - F1: abandon a mouse takeover when its adopt operation is cancelled or times out. Live input still waits for resync.
  - F2: refuse CapsLock on mouse events that would take the DevTools route.
  - F3: the guard suppresses the untagged `pointermove` that cleanup produces when it cancels a multi-button hold.
- Add a pure keyboard model and a lossless v3 storage projection for keys, text and composition. Each text transaction has exactly one delivery route, so nothing is typed twice. Reconstruction replays a checkpoint plus the silent history after it, and never types historical text.
- Generalize the native recorded-mouse transaction structure into a shared kind-lane structure, without forking it, and add a CEF-free keyboard policy. Real CEF key, char and IME input is acknowledged only by the private guard's dispatch receipt.
- Cancel replay-owned keys, modifiers and composition without activation on Pause, seek/range, Stop/Out, focus loss, and consumer or lane loss. Fence live keyboard and IME input while replay owns the keyboard. The keyboard lease holds the page's logical CEF focus without activating the OS window.
- Register `keyboard`/`app-keyboard-v1`/`default` in both the native and runtime registries, then play writer-created synthetic clips through the sole reader, the existing backend, the real broker and the real CEF keyboard sink.

## Capabilities

### New Capabilities

None. This change extends the existing recorded-input boundary.

### Modified Capabilities

- `recorded-input`: managed Desktop keyboard and text delivery, applied keyboard receipts, live keyboard fencing and resync, non-activating keyboard cancellation, keyboard checkpoint reconstruction and storage projection; mouse takeover deadline, CapsLock route refusal and chord-cancel suppression.
- `app-runtime`: automatic binding of the keyboard adapter to the current native consumer.

## Impact

Code touched:

- Native: host recorded-input bridge, the new focused `recorded_keyboard` policy, presenter and client key/IME entry points, and `main.cpp` registration.
- Runtime: keyboard source model and adapter, plus `connectNativeRecordedInput` lane packets.
- Recorder: the embedded normalizer and the reconstruction branch.
- Tests: the recorded-input CEF fixture and page, and the reviewed producer pin.

Out of scope:

- No device, capture producer change, file-format change, mixed-kind transport, managed Hands, new UI, OS hook or OS clipboard access, or app-state rewind.
- Paste and clipboard shortcuts are refused in this slice rather than reproduced.

A Desktop clip that holds both a supported mouse track and a supported keyboard track now refuses with "Mixed supported input kinds are not playable yet". Before this change the keyboard track was reported unsupported and only the mouse track played. This is the honest result until the mixed-transport slice. This is PR 178's keyboard outcome extracted on its own, not its other outcomes.
