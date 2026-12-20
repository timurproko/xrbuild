## MODIFIED Requirements

### Requirement: The Perspective switch says what on means

Desktop and Browser Runtime SHALL label the switch Camera and show one current mode immediately to its right: Perspective when on, Orthographic when off. The accessible name SHALL be Camera; the checked state, mode text and tooltip SHALL agree. Saved intent SHALL remain positive Perspective and authorized live edits SHALL be temporary. There SHALL be no 2D/3D Run summary chips.

#### Scenario: On is perspective
- **WHEN** General shows an app using perspective projection
- **THEN** Camera is checked, uses the same switch styling as Fullscreen and shows Perspective after the switch

#### Scenario: Switches align with the dropdowns
- **WHEN** General has room for two columns
- **THEN** Fullscreen sits under Display in the first column and Camera sits under Input in the second column on the same row
- **AND** when the grid narrows to one column Camera follows Fullscreen without clipping the mode text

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

## ADDED Requirements

### Requirement: First tabs identify their cards

When Runtime or Application is folded, its first tab SHALL be named Runtime or Application, respectively. When either card is expanded, its first section SHALL have no General subheading.

#### Scenario: Folded Runtime
- **WHEN** the Runtime card is folded
- **THEN** its General section tab is named Runtime

#### Scenario: Folded Application
- **WHEN** the Application card is folded
- **THEN** its General section tab is named Application

#### Scenario: Expanded first sections
- **WHEN** either card is expanded
- **THEN** its first section has no General subheading
