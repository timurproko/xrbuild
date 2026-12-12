# Proposal: capture delivered mouse input

## Why

Desktop now reports verified delivered-input Pause frontiers, but Record still captures hands only. Capture the owner's app-delivered mouse input into the existing typed clip so the current mouse replay preflight can accept recorder-created tracks.

## What Changes

- Extract the hands lifecycle into one bounded capture coordinator with per-kind adapters; preserve existing hands behavior as the first outcome.
- Register mouse capture from `deliveredAppInputV1`, with a separate mouse track alongside any hand tracks, one active clock/reservation/writer and applied-control sequence fences.
- Admit only capture-ready Desktop mouse sources. Reconcile source readiness with mixed Mouse+Hands policy without claiming the digital source supplies hands.
- Explicitly discard keyboard/text at the adapter registry; keyboard/typing/IME capture and replay remain deferred, even when Keyboard is enabled. Unknown non-deferred enabled kinds still refuse capture.
- Preserve active-time Max, uncertainty exclusion, checkpoints, verified-prefix finalization/recovery and bounded admission. Show Mouse in the existing clip detail text, without new components or track controls; Hands stays hands-only.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-recorder`: per-kind capture, mouse tracks, explicit deferred keyboard policy and existing-row track presence.
- `input-capture-targets`: Desktop readiness covers its own digital source independently of separately provided hands, while recorder eligibility checks all non-deferred enabled kinds.

## Impact

Recorder-owned `hands-capture.mjs`, new shared coordinator and mouse adapter, server/browser/library publication metadata and synthetic tests; core `delivered-app-input.ts` readiness and its tests; documentation and these two spec deltas. Reuse v3 format/writer/recovery/sole reader, published plugin capabilities and existing mouse normalizer. No native changes, devices, system-wide capture, new track chooser, managed hand replay or mixed-kind playback in this slice.
