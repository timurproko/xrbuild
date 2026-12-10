# Proposal

## Why

The approved recorder treats a recording as alternative raw input to the target already running, but managed apps currently have neither recorded-source admission nor an adoption acknowledgement. This fifth slice plans the host/runtime adapter so replay cannot silently mix sources, cross documents or reuse old interaction and mesh state.

## What Changes

- Advertise compatible running managed native Hand consumers only after a host-authoritative document/consumer handshake; acknowledge source adoption at the actual runtime gate, not on send or profile ACK.
- Carry the Hands-owned recorded-input contract through bounded ordered host transport, with run/document/consumer retirement and explicit Launcher-child re-admission.
- Use that contract's clock, Pause, seek/reset and fresh-realtime return semantics inside the existing app pipeline, retaining the target's preset, correction, filters, interaction and mesh.
- Extend the embedded recorder's existing single transport to admitted app targets through the published plugin API; refuse older, Hand-disabled, unmanaged, Debug and browser-only targets honestly.
- Add fixture-driven native, runtime and plugin acceptance; document compatibility, physical-device checks and the managed-run preset lock.

This PR is plan-only. It defines app-adapter behavior, not a second recorded-input source contract or permission to implement.

## Capabilities

### New Capabilities

None. Recorded-input source semantics belong to the separate Hands playback change.

### Modified Capabilities

- `hand-input`: add managed recorded-input eligibility, document-bound adoption, ordered app delivery, clock/reset integration and realtime return requirements.
- `hand-postprocessing`: narrow the legacy correction-off replay exclusion for explicitly adopted new raw-input playback, retaining distribution and older-format exclusions.

## Impact

- Core: `native/host` channel, managed launch metadata and document lifecycle; `packages/runtime` private ingress and sampled-hand coordination; `packages/control-panel` active-run/Launcher target authority and adapter lifecycle.
- Public boundaries: reuse the Hands worker's `recordedHandInputV1` capability via `@xr-build/plugin-api`; core-only runtime helpers use deliberate `@app/runtime/core` exports. No plugin private ingress import, app-authored integration, provider ABI change or HANDS layout change.
- Plugin: `embedded/plugins/hand-recorder` reuses its reader/scheduler, drawer and selection; no second player, viewport, layer chooser or file authority.
- Dependencies: PR 175's API is present at the inspected base. Piece 1 is PR 177 (`feature/ux-stream`); pieces 2 and 3 supply native raw publication/capture wiring; piece 4 (`feature/recorder-playback-hands`) owns the shared source contract and Hands adapter. Piece 5 lands last. Exact contract requirements and merge ordering are in design.md.
- Compatibility: no automatic rebuild, migration, provider start or packaged/unmanaged replay. Existing recordings and saved presets remain untouched; named presets stay locked throughout managed runs.
