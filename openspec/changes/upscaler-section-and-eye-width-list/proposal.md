## Why

Render's Eye width list showed a third entry, Default, only while Panel was chosen: with Full chosen the list read Full and Panel, with Panel chosen Full, Panel and Default. Picking Full while no app ran also saved Full as a choice instead of storing nothing. Upscale and Upscaler sat among the other Render fields, although they set one feature together.

## What Changes

- Eye width lists Full and Panel, and no Default, whichever is chosen, idle and during a run.
- Picking the Eye width its Quality preset or app gives stops choosing it: nothing is saved for Eye width while no app runs, and a run follows the app again.
- Upscale and Upscaler move into their own Upscaler section of Render, after Eye width and before Adaptive FPS, with the same heading and divider line as Adaptive FPS.
- Upscale is labelled Resolution and Upscaler is labelled Type. Their values, keys, saving, presets, packaging and live run behavior stay the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Render shows Resolution and Type in an Upscaler section, and Eye width lists no Default and saves nothing when it returns to the value its preset or app gives.

## Impact

The Render section of the Runtime card draws a third part, and its model gives the two upscale fields separately. Saved Run values keep the `rendering.upscale` and `rendering.upscaler` keys, so saved choices, Run presets, packages and the runtime are unchanged. Other Render fields keep their Default entry.
