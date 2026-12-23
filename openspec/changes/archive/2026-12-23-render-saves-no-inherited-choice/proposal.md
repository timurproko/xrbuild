## Why

While no app runs, picking a Render value that the field's Quality preset or app already gives still saved it as a choice for Ambient Occlusion, Anti-aliasing, Render scale, Resolution and Type. Only Eye width stored nothing then, and a run already dropped such a value for every field. Eye width also judged the app's own `app.json` choice wrongly: picking it after another value saved it again.

## What Changes

- While no app runs, picking the value a Render field's Quality preset or app gives removes that field's saved choice instead of saving the value, for Ambient Occlusion, Anti-aliasing, Render scale, Eye width, Resolution and Type.
- The value a field inherits is the one it shows once its saved choice is gone: the saved preset's value when the saved group names one, else the app's own `app.json` choice, its `renderingDefaults` or the panel's default for Eye width, Resolution and Type.
- Default leaves a field's list once its choice is removed this way, as it does after Default itself. The other fields keep their Default entry.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Render keeps no saved choice equal to the value a field inherits, for every Render field while no app runs.

## Impact

Only the idle save of a single Render field changes. Picking a Quality preset, Default, edits during a run, saved keys, Run presets, packages and the runtime are unchanged. Choices saved before keep their value until the field is picked again.
