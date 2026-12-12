# Proposal

## Why

The shared capture coordinator records Hands but cannot yet persist the managed Desktop delivered-mouse source. Add the mouse adapter so testing takes can contain Mouse and Hands on one active timeline without a second lifecycle or reader.

## What Changes

- Register Mouse alongside Hands, requiring the actual managed run/document/surface and capture-ready delivered source; separately validate any enabled Hands source.
- Write separate v3 tracks with applied-Pause sequence fences, bounded state checkpoints, active-time Max, verified-prefix finalization and recovery.
- Drop deferred keyboard/text at the adapter seam, including when observed alongside Mouse; a keyboard-only app has no recordable track. Unknown non-deferred kinds remain unavailable.
- Reject unrepresentable mouse input explicitly at capture admission, consistently with existing mouse replay preflight, without rounding or silently losing events.
- Show a validated Mouse/Hands summary in the existing row detail, preserving flat selection, controls, technical identity and Hands-only isolation.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-recorder`: mouse capture, the temporary Mouse/Hands scope, replay-compatible persistence and existing-row kind summary.
- `input-capture-targets`: exact delivered-source joining and digital-source readiness independent of separately supplied Hands.

## Impact

Recorder adapter/registration, shared coordinator, bounded writer/reader/publication and optional sidecar summary validation; neutral capture-target/runner metadata and delivered-source readiness; synthetic capture, recovery, replay-preflight and browser fixtures. Update recorder and delivered-input documentation. No native edits, keyboard/text recording, managed Hands or mixed-kind replay, new UI components, device starts, OS capture or settings migration.
