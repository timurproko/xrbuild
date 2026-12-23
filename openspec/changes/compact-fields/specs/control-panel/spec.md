## MODIFIED Requirements

### Requirement: The Perspective switch says what on means

Desktop and Browser Runtime SHALL label the switch Camera and show one current mode immediately to its right: Perspective when on, Orthographic when off. The accessible name SHALL be Camera; the checked state, mode text and tooltip SHALL agree. Saved intent SHALL remain positive Perspective and authorized live edits SHALL be temporary. There SHALL be no 2D/3D Run summary chips.

#### Scenario: On is perspective
- **WHEN** General shows an app using perspective projection
- **THEN** Camera is checked, uses the same switch styling as Fullscreen and shows Perspective after the switch

#### Scenario: Switches align with the dropdowns
- **WHEN** General has room for two columns
- **THEN** Fullscreen and Camera share the first column under Display, a half each on one row, and Input's column has no switch
- **AND** when General narrows to one column Fullscreen and Camera stay on one row while Camera's mode text fits, then Camera wraps under Fullscreen, never clipping the mode text

#### Scenario: Camera projection help
- **WHEN** the person hovers over the Camera label or switch before or during a run, including on a 3D display
- **THEN** the tooltip explains in one sentence that On uses perspective and Off uses orthographic (flat) projection

#### Scenario: Off stores the flat run
- **WHEN** the person turns Camera off at idle and reloads the panel
- **THEN** Orthographic appears immediately on switching off and remains beside the unchecked switch after reload
- **AND** the saved portable value is `perspective: false`, not a saved `flat` field or a summary chip

#### Scenario: A preset changes the projection
- **WHEN** a Run preset or Reset to defaults changes the projection from orthographic to perspective
- **THEN** the switch turns on and Perspective replaces Orthographic without a reload

#### Scenario: Temporary projection change
- **WHEN** the person changes Camera during an authorized run
- **THEN** the switch and its mode text change together for that run only and Stop restores both saved indications, with no change to saved intent, preset matching or the next package

### Requirement: Render has an Adaptive FPS section

For a Desktop app, Render SHALL show an Adaptive FPS section after its dropdowns: the Sync render with tracking switch, then steppers sharing the column beside it as compact fields, a third each, for Render, fps (20 to 60, default 30), Tracking, fps (20 to 60, default 45) and Rate step, fps (5 to 15, default 15), in that order, each moving by 5. They SHALL be saved with the Desktop Run settings, reach the host config and a package, and be disabled while the switch is off.

#### Scenario: Saved for the next run
- **WHEN** a person sets Render, fps to 45 for an idle desktop app and runs it
- **THEN** it is saved as `general.frameGovernorMinFps` beside `general.frameGovernorTargetHz` and `general.frameGovernorStepFps`, and the run's host config carries `frameGovernorMinFps: 45` in its `plugins.desktop` block

#### Scenario: Switch off
- **WHEN** Sync render with tracking is off
- **THEN** the three steppers are disabled and their tooltip says to turn it on

#### Scenario: Values the steppers cannot hold
- **WHEN** a save, Run preset or live update carries a 47 fps render target, a 65 Hz tracking target, a 7 fps or 20 fps rate step, or a value that is not a number
- **THEN** the panel refuses it and keeps the existing values

#### Scenario: Packaged app
- **WHEN** a desktop app with saved stepper values is built with another display
- **THEN** the packaged host config keeps all three values at its top level

#### Scenario: Labels on one line
- **WHEN** Render shows the Adaptive FPS row in a 1000 px wide window
- **THEN** each stepper label, Render, fps; Tracking, fps; and Rate step, fps, fits on one line

## ADDED Requirements

### Requirement: Switches and number steppers share a settings column

The panel SHALL lay out switches and number steppers (compact fields) two or three to one column of a settings grid, in equal cells, on every card that has them. Each run of consecutive compact fields SHALL fill as few columns as hold three each, filled evenly. A lone compact field and every dropdown, slider or text field SHALL keep a column of their own, and fields SHALL keep their order.

#### Scenario: Debug
- **WHEN** the person opens Runtime > Debug
- **THEN** Overlay and Close button share the column beside Presets, a half each on one row

#### Scenario: An app's Sound section
- **WHEN** an app's Sound section has Master volume, Sound effects and Ambient sound
- **THEN** Sound effects and Ambient sound share the column beside Master volume, a half each on one row

#### Scenario: Adaptive FPS
- **WHEN** Render shows the Adaptive FPS section
- **THEN** Render, Tracking and Rate step share the column beside Sync render with tracking, a third each on one row

#### Scenario: Four switches in a row
- **WHEN** a section has four consecutive switches
- **THEN** they fill two columns as two pairs, never three and one alone

#### Scenario: A lone switch
- **WHEN** a switch has a dropdown or another wide field on each side
- **THEN** it keeps a column of its own

### Requirement: A narrow column wraps its compact fields

A column too narrow for its compact fields SHALL wrap the last onto the next line, as wide as the others, instead of clipping it.

#### Scenario: Three steppers in a narrow column
- **WHEN** the column holding the three Adaptive FPS steppers is too narrow for three
- **THEN** Render and Tracking stay on one row and Rate step wraps under Render, as wide, with no stepper past the column's edge
