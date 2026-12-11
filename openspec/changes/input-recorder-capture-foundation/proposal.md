## Why

The approved recorder drawer and local library exist, but Record has no backend. Capture must start input-agnostic: one clip, independently stored typed tracks, one timeline, and bounded durable storage, rather than a hand-only writer that later needs migration. The existing readable v2 hand codec and UUID/metadata library are retained.

## What Changes

This is a plan for the **first** independently reviewable capture PR: plugin-owned v3 container/streaming reader, bounded journal writer, atomic library publication and explicit partial recovery. Production Record/Play/Stop remain unavailable in this slice. No input is observed yet.

The full capture delivery and dependencies are in `design.md`, including concrete managed/native and browser tap points, typing, Pause/deadline semantics and approved UI integration. Each later slice needs its own plan/approval and targets main; those slices are not extra Implementation outcomes in this PR.

The first implementation is conditional on agreement with the shared playback contract owner's revision 3. Revision 2 in PR 179 cannot replay this multi-track format as written. This plan does not edit PRs 178, 179 or 180 or claim their proposed interfaces exist.

## Capabilities

### New Capabilities
- `input-recording-storage`: typed readable recording container, shared timing, bounded streaming persistence, exactly-once publication and explicit recovery of owned partials.

### Modified Capabilities
- `hand-recorder`: retain the v2 codec and passive library while adding v3 storage internals, without enabling production capture or playback.

## Impact

First-slice code will remain under `embedded/plugins/hand-recorder/`: additive format/reader/writer/recovery modules, narrowly extended library commit handling and owner tests/docs. Technical plugin ID, folder, config identity and sidecar seconds stay unchanged. No native, runtime, browser input tap or provider acquisition changes belong to this slice. Real input, including typed data, remains local and excluded from logs, packages, exports and committed fixtures.
