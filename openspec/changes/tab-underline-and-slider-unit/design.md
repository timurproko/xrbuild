## Context

**Tab underline.** The shared indicator (`.xrb-tab-indicator` and the legacy `::after` fallback) was a 1px-tall box filled with the accent colour. Chrome snaps a filled box's top and bottom edges to device pixels separately, so at 150% a 1.5-device-pixel fill covers one or two rows depending on its sub-pixel position, and at 187.5% mostly two and sometimes one. Each tab bar sits at its own position, and the Runtime and App section tabs sit inside a horizontal scroller lower on the page, so bars disagree and a bar can change when the page above it changes height. Borders are different: a border's width is snapped to a whole number of device pixels before painting, wherever the box lands.

**Slider readout.** An App setting with `control: "slider"` draws a stepper, the slider, and a readout after the slider. The readout repeated the stepper's number with the unit appended (`60%`), and the panel rewrote it on every slider or stepper change. A slider without a unit repeated the bare number. The readout is hidden from assistive technology; the slider carries the value and unit as its accessible value.

## Goals / Non-Goals

**Goals (tab underline):** Every tab bar and search underline in the panel draws the selected-tab underline with the same number of device rows at any display scale, matching Active and Run as they look at 187.5%.

**Non-goals (tab underline):** Change the underline colour, rounded ends, divider alignment, motion, the divider lines, tab typography or the settings tab scroller.

**Goals (slider readout):** Show the number once, in the stepper, and keep the unit visible after the slider for every App slider.

**Non-goals (slider readout):** Change the stepper, the slider's range or steps, the accessible value, saving and live edits, the Mouse section's cursor Scale slider, or the Hands adjustments, which have no readout.

## Decisions

- Paint the indicator as a bottom border on a zero-height box instead of a filled 1px box. Border-width snapping makes the thickness independent of position.
- Use `calc(var(--xrb-tab-underline-h) + .4px)` as the border width. Border snapping rounds down, so a plain 1px would be one row at every scale below 200% and make Active and Run thinner than they look now. The extra 0.4px rounds 1px to the nearest device pixel instead: one row at 100% and 125%, two at 150%, 175% and 187.5%, two at 200%. The `--xrb-tab-underline-h` token keeps its 1px layout meaning, which the settings tab scrollers use to reach the heading divider.
- Drop the fill. A fill beside the border would paint its own one-or-two rows again.
- Render the readout only when the setting declares a unit, with the unit as its whole text. The panel no longer rewrites it when the value changes; it still updates the slider's accessible value.
- Use the three-column row only when a readout is present. Without one the slider fills the remaining width instead of leaving an empty column and gap.
- Drop the readout's minimum width, which reserved room for changing numbers. A fixed unit needs only its own width, so it sits one gap after the slider.

## Risks / Trade-offs

- At 150% the underline is now always two device rows, where before it was one at most positions. This is the thickness Active and Run already showed at the reported 187.5% scale.
- At 225% and above the rounding gives one row more than a plain 1px would (three at 250%, four at 300%). Those scales are rare on panel screens, and every bar still agrees.
- CDP device-metrics emulation reports the ratio but keeps 1x border snapping, so the regression test launches Chrome with a real display scale.
- A person reading the value now looks at the stepper only. The stepper sits on the same row, directly before the slider.

## Validation

In an isolated panel in headless Chrome at native display scales of 100%, 125%, 150%, 175%, 187.5% and 200%, shift the tabbed cards through 16 sub-pixel offsets and count the accent rows each underline paints, before and after. Capture the Apps page at 187.5%, the scale of the report, before and after. A browser test checks that every panel tab bar's underline is two whole device pixels thick at 187.5%. The existing shared-geometry and settings-tab tests read the indicator's border colour and width.

For the slider, capture the App card's Sound section at 187.5% in Chrome before and after, with a percent slider and a slider without a unit. The App slider browser tests check that the readout is the unit, a unit-less slider has none, and the slider's accessible value still carries the number and unit.
