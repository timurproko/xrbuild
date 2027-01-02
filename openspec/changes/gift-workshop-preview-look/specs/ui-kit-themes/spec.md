# Spec delta

## MODIFIED Requirements

### Requirement: A text field shows its state

The hint SHALL read Required while an empty required field is not focused, Type or speak while it is focused, `Dictating · say "Done" to finish` while it is dictated into, or a red error. A focused field SHALL show a blinking caret and a focus ring, and a clear button while it holds text. Words still being heard SHALL be dimmer than final text until they are final.

#### Scenario: The Accent look
- **WHEN** a field is focused in the Accent theme
- **THEN** its well stays the dark blue well with a focus ring around it, and an error ring keeps its red

## ADDED Requirements

### Requirement: A title above a control leaves a bare value

With its title above, Swatches, Segmented, OptionTiles, Slider and Stepper SHALL show only the value as their status (Gold, 5 of 10, 2 gifts), and the longer status again when the title is below. A Stepper takes an optional unit word, one text or one and many.

#### Scenario: Title above and below
- **WHEN** a stepper of 2 with the unit gift or gifts has its title set above and then below
- **THEN** its status reads 2 gifts and then Value: 2
