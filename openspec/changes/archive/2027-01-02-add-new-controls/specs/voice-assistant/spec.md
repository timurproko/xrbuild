# Spec delta

## ADDED Requirements

### Requirement: Voice marks a set control with a ring

When Action feedback is on, a control set by voice SHALL show a ring around its body for 1.5 seconds. With Action feedback off, no ring SHALL show. Voice SHALL NOT write "Set by voice" in a control's status line.

#### Scenario: The ring shows and goes
- **WHEN** a control is set by voice with Action feedback on
- **THEN** the ring shows for 1.5 seconds and then goes

#### Scenario: Feedback off
- **WHEN** a control is set by voice with Action feedback off
- **THEN** no ring shows

### Requirement: Swatches, tiles, steppers and step bars can be driven by voice

VoiceSwatches and VoiceOptionTiles SHALL be choice controls whose options accept aliases. VoiceStepper SHALL be a number control: a set value, up and down, where up and down without an amount move by one. VoiceStepBar SHALL offer one go-to-step action per step, refused as disabled for steps not reached and for the current step. All SHALL work in English, Russian, Ukrainian, Polish and German.

#### Scenario: Picking a tile
- **WHEN** "teddy" is said for tiles named Gift box and Teddy bear
- **THEN** Teddy bear is picked

#### Scenario: Going to a step not reached
- **WHEN** "go to done" is said and that step is not reached
- **THEN** the step bar stays where it is and the request is declined
