## Why

In Meta Quest Browser a mixed reality page is composited as room × (1 − alpha) + colour, so a page can dim and tint the room
but never brighten it. Headset Output MR has no Environment control today. Brightness and Tint give the person a way to
change how the room looks behind the app.

## What Changes

- With Headset Output MR, Environment shows Brightness (0–100 %, default 100 %) and Tint (a colour swatch, with Strength
  0–100 %, default 0 %). VR keeps its Color swatch.
- The values are saved as Headset-only portable values beside the VR Color, left out at their defaults. Run, Build and
  Publish stamp them for MR; a live Run changes them through the runtime-settings channel with frame confirmation and
  shows "Refreshing" until the next frame shows them, as Color does.
- The runtime clears the MR frame to one premultiplied colour instead of transparent, with coverage from Brightness and
  Strength and colour from Tint. App content, `scene.background`, lights and renderer values stay as they are, and
  `xr.passthroughBackground: false` keeps the app's own behaviour.
- A Debug Tests Headset test, MR Environment: Brightness and Tint, compares the room as it is with Brightness 50 % and
  Tint 50 % and reports the p95 GPU time each costs, against a bar of 0.2 ms.

## Capabilities

### Modified Capabilities

- `app-runtime`: The MR look is drawn as one premultiplied clear; the HDR measurement text names VR Color-only controls.
- `control-panel`: Environment shows Brightness and Tint for MR and changes them live.
- `platform-targets`: The saved MR look is a Headset-only portable value stamped for MR.
- `debug-module`: A Headset test measures the MR look.

## Impact

`packages/runtime` (xr-environment, drawXr, headset pointer client), `packages/control-panel` (settings service, panel,
portable values, Environment section, live channel), `tools/pc-checks` and their tests. Lift and Shadows were not picked
and are not built.
