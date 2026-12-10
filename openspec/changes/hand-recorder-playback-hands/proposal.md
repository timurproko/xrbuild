# Proposal

## Why

The recorder library needs to feed recorded raw hand input into the Hands session that is already running, without replacing its preset or opening a player. Source adoption, ordered replay delivery and a coordinated input clock do not yet exist; a shared contract is needed before the separate managed-app adapter can be planned safely.

## What Changes

- Publish one target-neutral `recordedHandInputV1` capability through `@xr-build/plugin-api`, with consumer adoption acknowledgement, exclusive source ownership, ordered credits, replay clock and safe source retirement.
- Implement its first adapter only for an explicitly running standalone Hands session. Keep acquisition alive but mute its delivery while recorded input owns the gate before existing correction/geometry/filtering.
- Extend the core-owned embedded recorder plugin with bounded v2 JSON iteration and the existing drawer's Play/Stop/position/In/Out transport. The current Hands preset, correction, filters, interaction and mesh remain authoritative.
- Make Pause freeze input time; make seek/range changes acknowledged resets with causal warm-up and no historical interaction. Discontinuities require pinch/grab neutrality and poke/volume exit/retraction before eligible later activation; both adapters share one test-only trace/oracle and clock/consumer harness. Stop, Out and failure clear recorded state and await fresh realtime without starting hardware or stopping the target.
- Narrow legacy frozen-profile/correction-off replay rules to retained formats. Preserve those formats and readers unchanged; do not use their replay path for the new capability.
- Keep managed apps unavailable in this slice with honest reasons; the separate adapter consumes this contract without redefining it.

## Capabilities

### New Capabilities

- `recorded-hand-input`: target-neutral admitted replacement of a running consumer's realtime hand input, with bounded ordered transport, replay-time control and safe return.

### Modified Capabilities

- `plugin-api`: publish the neutral versioned capability and its checked data/types without exposing core internals.
- `hands-module`: admit the capability into the existing running Hands view, preserving current processing and optional mesh.
- `hand-provider-session`: distinguish new current-target raw input from retained frozen-profile replay, keeping the acquisition lease and genuine fresh return.
- `hand-postprocessing`: allow current correction for admitted v2 input while retaining legacy and distribution exclusions.

## Impact

Planned core work touches the plugin API surface/testing entry, neutral source gate/clock in the runtime's published hand-input seam, Hands service/client/view/stream lifecycle and dual-clock mesh association. Plugin work stays in `embedded/plugins/hand-recorder`; file formats and drawer scheduling do not move into core. Documentation changes cover Hands, session ownership and correction/mesh clock semantics. Provider C ABI, native HANDS layout and persisted preset/provider selection do not change.

Dependencies and order: merged plugin API PR 175 → piece 1 hosting/library (PR 177) and piece 2 native raw tap → piece 3 capture wiring → this piece 4 → piece 5 managed-app adapter. Pieces 1 and 2 can land independently after 175; this plan does not implement their work. Planning is parallel; implementation requires plan approval and adoption of the actual merged prerequisite APIs. The stable shared contract is the marked section in `design.md`, revision 2.
