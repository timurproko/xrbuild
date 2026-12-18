# Spec Delta

## MODIFIED Requirements

### Requirement: The Perspective switch says what on means

Desktop and Browser General SHALL label the switch Camera Projection and show one current mode immediately to its right: Perspective when on, Orthographic when off. The accessible name SHALL remain Camera Projection; the checked state, mode text and tooltip SHALL agree. Saved intent SHALL remain positive Perspective and authorized live edits SHALL be temporary. There SHALL be no 2D/3D Run summary chips.

#### Scenario: On is perspective
- **WHEN** General shows an app using perspective projection
- **THEN** Camera Projection is checked, uses the same switch styling as Fullscreen and shows Perspective after the switch

#### Scenario: Switches align with the dropdowns
- **WHEN** General has room for two columns
- **THEN** Fullscreen sits under Display in the first column and Camera Projection sits under Input in the second column on the same row
- **AND** when the grid narrows to one column Camera Projection follows Fullscreen without clipping the mode text

#### Scenario: Camera projection help
- **WHEN** the person hovers over the Camera Projection label or switch before or during a run, including on a 3D display
- **THEN** the tooltip explains in one sentence that On uses perspective and Off uses orthographic (flat) projection

#### Scenario: Off stores the flat run
- **WHEN** the person turns Camera Projection off at idle and reloads the panel
- **THEN** Orthographic appears immediately on switching off and remains beside the unchecked switch after reload
- **AND** the saved portable value is `perspective: false`, not a saved `flat` field or a summary chip

#### Scenario: A preset changes the projection
- **WHEN** a Run preset or Reset to defaults changes the projection from orthographic to perspective
- **THEN** the switch turns on and Perspective replaces Orthographic without a reload

#### Scenario: Temporary projection change
- **WHEN** the person changes Camera Projection during an authorized run
- **THEN** the switch and its mode text change together for that run only and Stop restores both saved indications, with no change to saved intent, preset matching or the next package

### Requirement: Render shows effective values and complete quality presets

The panel SHALL show known effective Ambient Occlusion, Anti-aliasing and Render scale as ordinary selected values, without guess or inheritance wrappers. Quality SHALL show the preset matching all three values or a non-actionable Custom state. Selecting a named preset SHALL apply all three preset values together. Reset to defaults in the Settings header's Run preset menu SHALL restore app rendering as part of the portable reset. Render SHALL NOT offer a separate Reset rendering action.

#### Scenario: An app's effective settings match a preset

- **GIVEN** the app declares or reports Half, MSAA 2x and 100% and the user has not overridden them
- **WHEN** the Render tab opens
- **THEN** it shows Medium, Half, MSAA 2x and 100% without storing a preset or per-field choice

#### Scenario: Inheriting and changing a preset

- **GIVEN** Medium is applied and Ambient Occlusion and Render scale are inherited from it
- **WHEN** the user chooses High
- **THEN** the three fields show High's values without creating per-field overrides

#### Scenario: A custom combination returns to a preset

- **GIVEN** Medium is applied
- **WHEN** the user changes any of its three values to a value that does not match any preset combination
- **THEN** Quality shows Custom, which cannot apply a setting
- **AND** choosing Medium again clears the differing field override and restores the entire Medium combination

#### Scenario: Known settings do not match a preset

- **WHEN** the effective combination does not match a named preset
- **THEN** Quality shows Custom and the three known values remain selected normally

#### Scenario: Information is unavailable

- **GIVEN** a selected app has no reliable information for an unset field
- **WHEN** the Render tab opens
- **THEN** that field shows an unselected state, Quality shows Custom, and known fields are still displayed
- **AND** when there is no selected app the panel shows no stale Render values

#### Scenario: Reset restores the app's settings

- **GIVEN** the stopped app has a selected Quality preset, individual rendering overrides and another portable Run choice
- **WHEN** the user chooses Run presets → Reset to defaults in the Settings header
- **THEN** the current app's active platform loses the Quality selection and field overrides along with its other portable choices, and Render follows the app again without saving copies of its values
- **AND** named presets, other platforms' portable choices and the app's authored settings remain unchanged

#### Scenario: Reset removes the last Debug layout

- **GIVEN** Desktop has a selected Debug layout and the app's Debug Overlay is on
- **WHEN** Reset to defaults removes the last selected Debug layout
- **THEN** the panel also saves the app-local Debug Overlay setting as off
- **AND** selecting a layout again does not turn Overlay back on

#### Scenario: A single field can still follow its source

- **WHEN** the user chooses Clear override for one overridden rendering field
- **THEN** that field follows its Quality preset or the app again without clearing other choices

#### Scenario: No separate reset during a run

- **WHEN** the user makes temporary Render edits while the app runs
- **THEN** Run presets stays locked and there is no action to clear all rendering choices at once
- **AND** Stop discards temporary edits and restores the saved settings rather than resetting them to defaults
