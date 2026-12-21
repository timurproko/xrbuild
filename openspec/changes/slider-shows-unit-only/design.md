## Context

An App setting with `control: "slider"` draws a stepper, the slider, and a readout after the slider. The readout repeated the stepper's number with the unit appended (`60%`), and the panel rewrote it on every slider or stepper change. A slider without a unit repeated the bare number. The readout is hidden from assistive technology; the slider carries the value and unit as its accessible value.

## Goals / Non-Goals

**Goals:** Show the number once, in the stepper, and keep the unit visible after the slider for every App slider.

**Non-goals:** Change the stepper, the slider's range or steps, the accessible value, saving and live edits, the Mouse section's cursor Scale slider, or the Hands adjustments, which have no readout.

## Decisions

- Render the readout only when the setting declares a unit, with the unit as its whole text. The panel no longer rewrites it when the value changes; it still updates the slider's accessible value.
- Use the three-column row only when a readout is present. Without one the slider fills the remaining width instead of leaving an empty column and gap.
- Drop the readout's minimum width, which reserved room for changing numbers. A fixed unit needs only its own width, so it sits one gap after the slider.

## Risks / Trade-offs

- A person reading the value now looks at the stepper only. The stepper sits on the same row, directly before the slider.
