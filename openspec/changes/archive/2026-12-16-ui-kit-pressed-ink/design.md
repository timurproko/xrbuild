# Design

## Context

`packages/runtime/src/ui/button.ts` tracks rendered depth independently from the target's held state and uses that depth to shorten the cap. `buttonVisual()` already makes one cap glyph, but the Button does not retain it; Label and Icon draw their inks into textures. The Glass cap is transmitting and emissive, so the white accent token is not itself the final rendered pixel.

The `AppSetting` number variant in `packages/runtime/src/app-settings.ts` requires finite ordered `min`/`max` and positive `step`, and its strict field allowlist has neither a presentation hint nor a unit. The panel's `appSettingsField()` renders all numbers as steppers. Current Render controls are selects; Mouse, Hands and the panel design gallery already use the shared `xrb-range` slider.

## Goals / Non-Goals

- Keep both changes within the existing visual/declaration seams. Do not fork input handlers, change Button gesture or target behavior, widen accepted numeric value semantics, or introduce a new settings endpoint.
- Keep existing Button rendering for themes without the token, preserve App number inputs for legacy declarations, and make no private app changes.

## Decisions

1. Return the existing cap glyph from `buttonVisual()`. In the Button's update/style refresh, use its existing visual press depth and held lifecycle to blend the glyph toward `onCapPressed`. Reuse the same return travel to restore normal ink after release/cancel/disable. Re-resolve the ink on theme replacement at the current pose, before the existing disabled fade. Only the cap glyph participates. Use a reusable local material tint for opted-in glyphs rather than repainting the canvas or reallocating a texture every frame; keep the no-token path unchanged.
2. Start Glass at `#5b6675` for its light held cap. Check contrast using neighboring face and glyph pixels from the real rendered showcase at matched full travel, not the white accent swatch alone. Adjust the Glass token if needed and document the measured contrast. Check a representative non-white accent such as `#168aff` in its rendered fixture as a compatibility comparison; do not apply the Glass ink to unrelated themes.
3. Add optional `control: "slider"` and `unit` to the number declaration's type and allowlist. Reject other control values and malformed units; constrain the suffix to short plain text (up to 16 UTF-16 code units, no control characters). The hint is not inferred from bounds because every existing valid number already declares bounds. Use the existing number input if no hint or usable span exists; incomplete declarations remain invalid under current discovery rules.
4. Use a native range input, shared `xrb-range` styling, declared `min`/`max`/`step`, the field label as its accessible name, and a neighboring readout; expose the formatted value with `aria-valuetext` when a unit is supplied. Draw the readout from the same raw value on initial render, input and any in-place restore. The suffix is display-only, escaped for markup, and never appended to a stored or transmitted value.
5. Update the slider's readout as it moves. Commit idle edits on change; while running, use the existing run-scoped edit path for live movement without duplicating the final change or redrawing captured controls out from under the pointer. Reject stale or read-only edits on the same boundaries as other App settings. Keep the existing run identity, ordering, rollback and Stop behavior.

## Risks / Trade-offs

- Glass transmission depends on background and lighting. Capture baseline and changed versions on the same disposable stock showcase with a matched scene, camera, fixed full press and comparable stereo views; verify legibility on the actual face. Do not change global lighting or claim contrast on every arbitrary background.
- Theme replacement, glyph redraw or re-enable can leave stale material tint. Cover both glyph variants, cancel and disable, and both applying and removing an override while held.
- Native range snapping, rapid live edits and server rejection can desynchronize the displayed number. Exercise stepped values from real keyboard and pointer input, refresh and Stop, and restore the readout when a write rolls back without clobbering a newer edit.

## Migration Plan

Existing themes and manifests require no edits. Apps can add the slider hint with the updated panel/runtime declaration validator. Remove the hint to return to the stepper; saved numeric values are unchanged. No private app is modified in this change.
