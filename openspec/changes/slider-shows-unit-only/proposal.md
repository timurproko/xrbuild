## Why

A number setting shown as a slider repeats its value: the stepper shows `60`, and the readout after the slider shows `60%` again. The stepper is enough to read the number, so the repeat only takes room from the slider.

## What Changes

- Show only the declared unit after an App setting's slider, such as `%`, and nothing when the setting declares no unit.
- Give a slider without a unit the row's remaining width.
- Keep the slider's accessible value with the unit, such as `60%`, so screen readers still hear the number and its unit.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `app-settings`: A bounded number setting's slider shows the number once, in its stepper, and only the unit after the slider.

## Impact

Every App setting declared with `control: "slider"` changes the same way, through the one shared App slider control. Values, saving, live edits and the manifest format are unchanged.
