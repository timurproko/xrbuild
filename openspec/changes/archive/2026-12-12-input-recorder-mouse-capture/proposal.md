# Proposal: extract the per-kind capture coordinator

## Why

Hands capture already owns the lifecycle needed by future input kinds. Extract that lifecycle now without changing Hands behavior, so the separate mouse-track delivery can register an adapter instead of duplicating timers, storage or cleanup.

## What Changes

- Deliver only the shared per-kind capture coordinator and the existing hands adapter/compatibility entry.
- Establish literal hands baseline cases before refactoring, retaining all existing regression assertions.
- Keep eligibility, active-time Pause/Max, bounded admission/checkpoints, verified-prefix saving and reservation cleanup unchanged.
- Preserve the original mouse outcome verbatim in design.md under What remains; it is not implemented by this pull request.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This is a behavior-preserving refactor; specs are explicitly skipped.

## Impact

Recorder-owned `hands-capture.mjs`, new `input-capture.mjs`, focused owner tests and recorder README. No native/core capability changes, new recordable kinds, deferred-keyboard policy changes, file format, writer/recovery/reader, UI or settings changes. Technical change ID remains `input-recorder-mouse-capture` to preserve the existing delivery link.
