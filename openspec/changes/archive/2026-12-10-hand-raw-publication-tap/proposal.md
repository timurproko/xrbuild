# Proposal

## Why

The recorder library has no reliable native observation source: existing app and Hands transports replace publications before a recorder can see them. A neutral, read-only pre-drop capability is needed before capture can preserve actual provider output without acquiring another device lease.

## What Changes

- Copy and validate actual provider callbacks in both the managed app host and headless Hands worker before ID remapping, latest-frame replacement or channel coalescing; preserve complete raw fields, original clocks, publication ordering and genuine empty observations.
- Deliver bounded asynchronous observation with explicit rejection gaps, overflow and terminal retirement, independently of live rendering and acquisition ownership.
- Compute fresh-source eligibility from valid current-epoch capture data within the existing 250-ms freshness allowance, excluding Debug background, Hand-disabled and unmanaged targets.
- Publish the tested `rawHandPublicationsV1` server capability through the selected-owner extension host and additive pinned plugin API; no private plugin imports or premature advertisement.
- Add focused native/transport/API fixtures and document remaining physical-device acceptance.

## Capabilities

### New Capabilities

- `raw-hand-publications`: read-only, before-drop native publications, bounded delivery, provenance, source eligibility and retirement for existing owned acquisition.

### Modified Capabilities

- `plugin-api`: publish the versioned raw-publication capability and checked types/validators through the existing extension context, with additive surface pins.

## Impact

- Native shared observation/transport code, `native/host/src/main.cpp`, `native/provider-session/main.cpp` and its `published_frame.h` integration; no provider ABI or existing HANDS wire change.
- Panel host/session supervisors, a neutral raw-publication broker, owner-scoped extension capabilities, public API surface and focused tests/docs.
- Existing latest-wins live input and retained v1 recorder/replay remain unchanged. No recorder UI, file writer, capture commands, activity lease, duration enforcement or playback implementation is included.

## Dependency and approval boundary

This is piece 2 of 5. It depends on piece 1, PR 177, and cannot merge before that dependency. **The dependency is now satisfied:** PR 177 merged into main as `d1537c1dfdc988e90e4257f268271af42cd1024d`; this branch merged origin/main without rewriting history and builds on its final code. The PR targets main. The earlier inherited-change publication blocker is resolved.

Use the merged target-generation mounts, shared browser session/poll helpers, extension-busy restart protection and bounded activation/retirement rather than introducing competing lifecycle machinery. Header identity is not source freshness or playback admission. This piece leaves the disabled Record button and its single-word Record tooltip unchanged, with no added unavailability sentence.

Piece 3 owns capture/writing and home activity arbitration. PR 179's proposed SHARED CONTRACT **revision 2, C1–C9**, at commit `35b03093f5d868ca6ed8a72c29632570f2a35b98` in `openspec/changes/hand-recorder-playback-hands/design.md` owns recorded-input playback. This change preserves its required original clocks, complete frames, strictly increasing publication sequence and source/session/epoch provenance without implementing or redefining playback, contact re-arming or playback conformance fixtures. Plan publication is not implementation approval.
