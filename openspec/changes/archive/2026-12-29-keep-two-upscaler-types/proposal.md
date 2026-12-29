## Why

The Type menu can add a third option named Default when Linear is chosen. FSR1 is already the default filter, so a separate option is redundant.

## What Changes

- Show only Linear and FSR1 in the Upscaler Type menu before and during a run.
- Read a legacy saved Type of `default` as FSR1 and keep the existing fallback to FSR1 when no source selects a type.
- Apply Type-only changes to the running WebGL scene at the current Upscale resolution.

## Capabilities

### Modified Capabilities

- `control-panel`: Type has only two options and reads legacy settings as FSR1.
- `app-runtime`: A live Type change selects the WebGL upscaler at the current scene size.

## Impact

The Render tab, settings decoding and the runtime-managed WebGL 2 scene pass change. Other fields, app-owned passes and the default filter do not change.
