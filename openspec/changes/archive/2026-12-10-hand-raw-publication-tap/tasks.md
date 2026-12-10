# Tasks

Implementation approved for the three native/core outcomes below. PR targets main and depends on PR 177 merging first; that dependency is satisfied by main commit d1537c1dfdc988e90e4257f268271af42cd1024d, merged into this branch without rewriting. Piece 3 owns capture/writing; PR 179's SHARED CONTRACT revision 2 C1–C9 at commit 35b03093f5d868ca6ed8a72c29632570f2a35b98 owns recorded-input playback, including contact re-arming and shared conformance fixtures.

## 1. Both native producers preserve bounded owned publications before live drops

- [x] 1.1 Add the shared preallocated collector and original-callback attachments before app ID remapping/channel coalescing and Hands latest-frame replacement; check both producer adapter seams with callback-buffer reuse and exact native-byte fixtures.
- [x] 1.2 Preserve source/session/epoch, dedicated attempt order, original clocks, complete fields, reserved bytes and 0–255 hands; cover equal captures, unchanged poses, signed zero, malformed headers/peers and explicit rejection gaps in the new CEF-free raw-publication-tests target.
- [x] 1.3 Add the separate authenticated ordered raw transport with bounded queues, one in-flight event and independent gap/terminal control; fixtures force contention, full queues, no ACK, retirement and unknown crash tails without changing the existing live path or provider lease.
- [x] 1.4 Build/run only the new native target and needed test worker/ABI fixtures, measure representative/maximum-size capacity and callback timing, and document the transport/budget contract in docs/hand-provider-sessions.md; report any unavailable managed-host compile explicitly.

## 2. The panel brokers authenticated source epochs and fresh-data eligibility

- [x] 2.1 Bind the broker and private bootstrap to managed app and Hands launch snapshots, stripping inherited secrets and refusing Debug, Hand-off, unmanaged and unsupported targets; focused host/session fixtures check no acquisition start or extra lease.
- [x] 2.2 Implement checked QPC mapping and independent 250-ms capture-age eligibility expiry; raw-hand-publications.test.ts covers waiting, valid empty/repeated data, old captures received recently, uncertainty/future bounds, staleness recovery and clock discontinuity.
- [x] 2.3 Implement bounded shared broker history, atomic start watermark and ordered owned event reads; raw-hand-publications.test.ts covers accepted-prefix ordering, subscriber overrun, exact terminal settlement and late-source refusal.
- [x] 2.4 Add raw-hand-transport.test.ts with isolated native fixtures covering authentication, old epochs, slow/paused live delivery, full queues, graceful stop and process loss; document freshness, passive ownership and old-runtime guidance in the relevant Hands/session docs.

## 3. Selected extensions receive the pinned versioned read-only capability

- [x] 3.1 Publish version-one types/constants/validators through the plugin API and its reviewed owning entry, bump the additive package minor and update api-surface.json; the focused API, surface and browser tests confirm compatibility and a Node-free browser graph.
- [x] 3.2 Bind rawHandPublicationsV1 per selected extension/home/AbortSignal within the merged bounded activation lifecycle and advertise it only after outcomes 1–2 work; focused API/extension tests cover snapshot/watermark/copy isolation, pending reads and late activation retirement, busy/restart preservation and refusal to treat header generations as source eligibility, without provider control.
- [x] 3.3 Document public methods/events/limits, original sequence/clocks and physical-device checks in docs/embedded-extensions.md and Hands/session docs; focused regressions retain shared host.session polling/lifecycle and the unchanged disabled Record tooltip, while the report leaves writing, activity arbitration and revision-2 C1–C9 playback out of scope.

## Physical follow-up

- The person-run device checks in design.md remain unverified until explicitly authorized: actual tracker clocks/counts/signals and sustained overhead, Pause/overflow/stop behavior, calibration compatibility and physical release/reacquisition. Synthetic fixtures do not certify them.
