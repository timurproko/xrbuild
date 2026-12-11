# Proposal

## Why

Desktop runs currently cannot record enabled mouse or keyboard input, even though typed v3 storage already exists. The requested capture must reflect input delivered to the running app, including typing, rather than host messages merely submitted to the embedded browser.

## What Changes

- Plan mouse and keyboard capture as separate tracks in the same take as enabled hands, using the existing recorder lifecycle and sole reader under recordedInputV1 revision 4 (C1–C9, H1–H5, R1–R3).
- Require an authenticated, document-scoped delivered-input observation source with original sequencing, clock mapping, focus and applied Pause evidence before admitting either new kind. An idle registered source is valid; recent events are not required.
- Preserve bounded journaling/checkpoints, half-open verified prefixes, active-time Max, exactly-once publication and explicit crash recovery; do not fork the writer/reader or hands implementation.
- Surface per-track presence only through a coordinator-approved existing recorder component; retain one Record button, one selection and one transport, without track toggles or a new UI pattern.
- Document that clips and partials under the resolved integration home's `recordings/` directory may contain everything typed into the app, including secure fields. No consent gate or field suppression is added; payloads remain out of logs, packages and exports.

**Planning stop / prerequisite absent:** the current Desktop path ends at browser send calls, not an observable delivered-input stream. There is no production document-bound mouse/key/text observation publisher, full mouse forwarding, text/edit/composition correlation, or consumer-applied Desktop Pause evidence. This plan does not authorize creating an OS hook, treating enqueue as delivery, or implementing the separate managed replay lane. Implementation must wait for the missing seam or an explicitly approved prerequisite plan revision.

## Capabilities

### New Capabilities

None; reuse existing capture and recorder capabilities.

### Modified Capabilities

- `input-capture-targets`: delivered Desktop input source admission with exact document identity, bounded evidence, focus/policy and verified Pause frontiers.
- `hand-recorder`: enabled-kind Desktop multi-track capture, shared lifecycle/durability, track-presence integration and explicit typed-text privacy.

## Impact

Conditional implementation touches the published capture-target/plugin capability surface and panel hosting; the recorder's `hands-capture.mjs`, server, browser, existing storage integration/tests and owner documentation. Storage stays `xrbuild-input-session` v3 with existing mouse/keyboard schemas and version-one seconds-based sidecars. No dependency, settings identity or legacy file migration is planned.

Prerequisite delivery may need native presenter/browser/runtime changes, but those are not silently included in this capture slice. Playback, browser-platform capture, cross-source acceptance and device tests remain separate. No runtime support is claimed by this planning PR.
