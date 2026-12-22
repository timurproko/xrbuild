## Context

The Debug plugin keeps one shared `overlay` object in the workspace's `presets.json`: `position`, an optional `align`, `opacity` and `size`. `overlayDefaults` reads it, every resolved preset takes it (`resolveAppPreset`), and the panel passes it into the run's debug config and into packages through `portableDebugConfig`. The runtime's overlay (`debug-overlay-dom.ts`) places its toolbar with a fixed `top:8px` rule, scales it from its top-left corner, places the card sheet below it when cards are at the top, and opens its DOM dropdown lists below their buttons. A woven display, whose mouse spans the panel, shows copies of one hidden working toolbar in each eye.

## Goals / Non-Goals

**Goals:** Let the Debug page choose Top or Bottom once for every app's toolbar. Keep a bottom toolbar inside the output with its lists readable and the cards clear of it, in 2D, in each 3D eye and on a woven display. Leave every saved workspace and package as it is until Bottom is chosen.

**Non-goals:** Offer Bar position in the running toolbar or per preset. Move the toolbar to the left or right edge. Change where cards go for a given Position.

## Decisions

- **One optional key, `toolbar`, in the shared overlay options,** with `top` or `bottom`. Left out, it reads as Top, so documents and packages saved before it stay valid and unchanged, as `align` did. The Debug plugin owns the list of edges (`TOOLBAR_EDGES`); the panel's package check and the runtime's type name the same two values.
- **The Debug page writes it like Size,** a select in the Overlay tab that saves the shared options. It is not added to the running toolbar: the request is a global setting, and the running toolbar's choices change only the current run.
- **A bottom toolbar uses `bottom:8px` and scales from its bottom-left corner,** so it grows upward with Size and the output's height and keeps the same 8 px gap as a top toolbar. The runtime marks the toolbar `data-edge="bottom"`, and one rule opens its lists upward from that mark. Woven copies clone the toolbar with its mark and inline placement, so each eye shows it at the bottom too.
- **Cards keep 8 px clear of the toolbar only on its edge.** Cards at the bottom end 16 px above a bottom toolbar, as cards at the top start 16 px below a top toolbar; cards on the other edge reach that edge, as bottom cards always did.
- **A changed edge applies where other shared options do:** at an app's next start, and when its presets are composed again while it runs.
