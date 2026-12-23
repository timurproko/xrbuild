## Why

Render's Eye width list showed a third entry, Default, only while Panel was chosen: with Full chosen the list read Full and Panel, with Panel chosen Full, Panel and Default. Picking Full while no app ran also saved Full as a choice instead of storing nothing. Upscale and Upscaler sat among the other Render fields, although they set one feature together.

While an Update ran, including the step that finishes workspace plugins after one, the status bar showed a needed Rebuild greyed out beside the running job, and an Update offered for new commits stayed lit and enabled while its own Update ran. While a Rebuild ran, Rebuild disappeared and nothing in the bar said a rebuild was under way.

## What Changes

- Eye width lists Full and Panel, and no Default, whichever is chosen, idle and during a run.
- Picking the Eye width its Quality preset or app gives stops choosing it: nothing is saved for Eye width while no app runs, and a run follows the app again.
- Upscale and Upscaler move into their own Upscaler section of Render, after Eye width and before Adaptive FPS, with the same heading and divider line as Adaptive FPS.
- Upscale is labelled Resolution and Upscaler is labelled Type. Their values, keys, saving, presets, packaging and live run behavior stay the same.
- While a Rebuild runs, the status bar shows `Rebuilding...` with a spinner where Rebuild was; while an Update runs, `Updating...` where Rebuild or Update was. They look like the `Reloading...` label a restart shows.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Render shows Resolution and Type in an Upscaler section, and Eye width lists no Default and saves nothing when it returns to the value its preset or app gives. The status bar shows Rebuilding... or Updating... while that job runs.

## Impact

The Render section of the Runtime card draws a third part, and its model gives the two upscale fields separately. Saved Run values keep the `rendering.upscale` and `rendering.upscaler` keys, so saved choices, Run presets, packages and the runtime are unchanged. Other Render fields keep their Default entry. The status bar draws one more label, beside the Reloading... label; what needs Rebuild, Update or Restart, and what blocks them, is unchanged.
