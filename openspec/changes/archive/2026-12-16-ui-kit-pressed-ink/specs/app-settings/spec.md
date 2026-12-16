# App settings delta

## ADDED Requirements

### Requirement: Bounded number settings can opt into a slider

A number declaration SHALL accept optional `control: "slider"` and an optional plain-text `unit` suffix. The App section SHALL show the standard accessible slider with an adjacent formatted value when requested and the bounds define a usable range. The default control SHALL remain the number input; missing bounds SHALL NOT opt a field into a slider or bypass manifest validation. Values SHALL remain numbers.

#### Scenario: Volume slider with a unit
- **WHEN** an app declares a 0–100 number setting with step 1, default 60, `control: "slider"` and `unit: "%"`
- **THEN** the panel exposes a slider named by the setting's label, shows `60%` beside it, and reports the unit as part of its accessible current value
- **AND** pointer and keyboard changes update the readout immediately, remain within bounds, and move in declared steps

#### Scenario: Legacy or fixed number setting
- **WHEN** a valid number declaration omits `control` or has no adjustable span
- **THEN** the panel uses the existing number input

#### Scenario: Idle save and managed live edit
- **WHEN** the person adjusts a slider while idle or during an authorized managed run
- **THEN** the committed idle value saves as a number, while a running app receives temporary updates through the existing run-scoped path and Stop restores the saved value

#### Scenario: Read-only app
- **WHEN** a read-only app declares an App slider
- **THEN** its slider and readout display the effective value without allowing edits
