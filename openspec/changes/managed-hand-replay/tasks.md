## 1. Shared per-kind native lane, mouse unchanged, lost-lane cleanup bounded

- [x] 1.1 Add CEF-free `native/host/src/recorded_lane.h`: per-kind lane with data and reserved cancel slots, tokens and Consumer/Blur/Takeover/Lost transactions; bridge supplies CEF I/O through a per-kind sink (reference: commit 08826788).
- [x] 1.2 Move mouse in `recorded_input_bridge.{h,cpp}` onto the lane: kind-routed guard (`kInputGuard`), `eachLane`/`laneAt`, `inputFocusLost`; mouse packets, names, refusal codes and the 5000 ms deadline unchanged.
- [x] 1.3 Bound cleanup from creation with transaction-owned document/token/deadline and one exact-token disarm function for every ending path, independent of policy ownership/live resync.
- [x] 1.4 Add `recorded-lane-tests` (CMake target) for slot/token transitions, creation-time deadlines, Lost conversion, terminal disarm and the 20-row cleanup/interleaving matrix.
- [x] 1.5 CEF fixture: adopt-cancel uses `takeover-deadline 20000`; the 20-row Pause/blur/release/takeover versus live/focus interleaving matrix proves bounded disarm and later ordinary live clicks.
- [x] 1.6 Update the prerequisite-producer pin and its comment; document the bounded lost-lane rule in `docs/recorded-input.md`.
