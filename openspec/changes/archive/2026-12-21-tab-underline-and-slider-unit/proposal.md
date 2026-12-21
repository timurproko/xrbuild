## Why

Two small control panel inconsistencies.

At a fractional display scale, such as Windows 150% with 125% browser zoom, the selected-tab underline is drawn one device pixel thick on some tab bars and two on others. A 1px filled box covers one or two device rows depending on where its tab bar lands, so the Runtime and App section tabs can look thinner or thicker than Active and Run.

A number setting shown as a slider repeats its value: the stepper shows `60`, and the readout after the slider shows `60%` again. The stepper is enough to read the number, so the repeat only takes room from the slider.

## What Changes

- Draw the shared selected-tab underline as a border whose width snaps to whole device pixels: 1px rounded to the nearest device pixel, so one row at 100% and 125% and two from 150% to 200%.
- Keep its colour, rounded ends, divider alignment, position and motion unchanged.
- Show only the declared unit after an App setting's slider, such as `%`, and nothing when the setting declares no unit.
- Give a slider without a unit the row's remaining width.
- Keep the slider's accessible value with the unit, such as `60%`, so screen readers still hear the number and its unit.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: The shared tab and search indicator keeps one device-pixel thickness on every tab bar at any display scale.
- `app-settings`: A bounded number setting's slider shows the number once, in its stepper, and only the unit after the slider.

## Impact

One shared design-system rule changes, so every tab bar and search underline in the panel follows it. At 100% and 200% nothing changes. At fractional scales underlines that showed one or two rows by position now show the rounded thickness everywhere.

Every App setting declared with `control: "slider"` changes the same way, through the one shared App slider control. Values, saving, live edits and the manifest format are unchanged.
