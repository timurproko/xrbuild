# Proposal

## Why

The approved recorder treats a recording as alternative raw input to the target already running, but managed apps currently have neither recorded-source admission nor an adoption acknowledgement. This fifth slice plans the host/runtime adapter so replay cannot silently mix sources, cross documents or reuse old interaction and mesh state.

## What Changes

- Advertise compatible running managed native Hand consumers only after a host-authoritative document/consumer handshake; acknowledge source adoption at the actual runtime gate, not on send or profile ACK.
- Carry PR 179's pinned `recordedHandInputV1` revision 2 (C1–C9, public capability version 1) through its single-slot ordered host transport, with run/document/consumer retirement and explicit Launcher-child re-admission.
- Use that contract's clock, Pause, bounded one-second causal seek warm-up, no-loop and fresh-realtime return semantics inside the existing app pipeline, including paused seek/reset repaint without stepping the app.
- Extend the embedded recorder's existing single transport to admitted app targets through the published plugin API; refuse older, Hand-disabled, unmanaged, Debug and browser-only targets honestly.
- Add fixture-driven native, runtime and plugin acceptance; document compatibility, physical-device checks and the managed-run preset lock.

This PR is plan-only. It references the source contract without redefining it; design.md audits all ten requested facts and confirms that revision 2 resolves the contact-rearm and shared-testing requests, with no remaining blocking contract gap.

## Capabilities

### New Capabilities

None. Recorded-input source semantics belong to the separate Hands playback change.

### Modified Capabilities

- `hand-input`: add managed recorded-input eligibility, document-bound adoption, ordered app delivery, clock/reset integration and realtime return requirements.
- `hand-postprocessing`: extend piece 4's current-target correction scenario to managed apps, preserving its Hands scenario, distribution restrictions and older-format exclusions.

## Impact

- Core: `native/host` channel, managed launch metadata and document lifecycle; `packages/runtime` private ingress and sampled-hand coordination; `packages/control-panel` active-run/Launcher target authority and adapter lifecycle.
- Public boundaries: reuse the Hands worker's `recordedHandInputV1` capability via `@xr-build/plugin-api`; core-only runtime helpers use deliberate `@app/runtime/core` exports. No plugin private ingress import, app-authored integration, provider ABI change or HANDS layout change.
- Plugin: `embedded/plugins/hand-recorder` reuses its reader/scheduler, drawer and selection; no second player, viewport, layer chooser or file authority.
- Dependencies: PR 175's API is present at the inspected base. Piece 1 is PR 177 (`feature/ux-stream`); pieces 2 and 3 supply native raw publication/capture wiring. Piece 4 is PR 179 (`feature/recorder-playback-hands`), pinned at `35b03093f5d868ca6ed8a72c29632570f2a35b98`: its design section SHARED CONTRACT — recordedHandInputV1 / revision 2, C1–C9, is authoritative. Piece 5 lands last and consumes C9's exact shared testing exports; current audit and merge order are in design.md.
- Compatibility: no automatic rebuild, migration, provider start or packaged/unmanaged replay. Existing recordings and saved presets remain untouched; named presets stay locked throughout managed runs.
