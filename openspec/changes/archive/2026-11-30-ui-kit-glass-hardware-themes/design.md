# Design

## Decisions

- **Physical materials everywhere.** `material()` returns `MeshPhysicalMaterial`; with transmission, clearcoat and
  sheen at zero it renders as the standard model, and the theme contract's same-class rule still holds. Glass needs
  transmission on control bodies, which a standard material cannot carry.
- **Shader hooks travel with recipes.** `Material.copy` drops `onBeforeCompile`; `styleMesh` copies the hook and its
  program cache key on commit, and the reference no-op restores Default. Each hook sets an explicit cache key.
- **Lights follow animated colours.** Hardware `led()` meshes carry a per-vertex `glow` attribute: housing parts take
  a fixed colour, lit parts emit the colour the control already animates (switch on, selected key, lit tick), or a
  fixed light colour. No control code learns about lights.
- **Disabled fade dims emission.** `Control.fade` also scales `emissiveIntensity`; `led()` and Glass `rim()` read it
  from the live material (the hook is a function bound to it) to put lights out, grey housings and dim glass.
- **Glass channels are thin plates.** Knobs are solid pucks reaching down to a thin channel plate, so a pressed knob
  never sinks behind (and so through) transmissive glass.
- **One footprint exception.** Glass slider channels are as tall as the switch (27 mm) with rounded ends centred on
  the knob's end positions; they run up to 7.5 mm past the slider's original track at each end. All other controls
  stay inside their reference footprint; the contract test records this allowance.
- **Showcase scenery stays in the app.** Backdrop, window board and room reflections are UI Kit app code, shown only
  for Glass/Hardware; a renderer that cannot build the reflection map skips it.
