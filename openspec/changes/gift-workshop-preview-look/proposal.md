# Proposal

## Why

The approved Gift Workshop preview shows bare values beside a title above a control (Gold, 5 of 10, 2 gifts) and a focused Accent text field as a dark blue well with a ring. The kit showed longer status lines and a black well.

## What Changes

- With its title above, Swatches, Segmented, OptionTiles, Slider and Stepper show only their value; the Stepper takes an optional unit word.
- A focused Accent text field keeps its well and shows the focus ring; an error keeps its red.

## Capabilities

### Modified Capabilities

- `ui-kit-themes`: the status of a control with its title above, and the Accent look of a focused text field.

## Impact

`packages/runtime/src/ui` (controls and text field), the Voice Assistant stepper adapter and the workshop scene.
