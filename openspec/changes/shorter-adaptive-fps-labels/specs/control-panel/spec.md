## MODIFIED Requirements

### Requirement: Settings sections come from a registry

The app's lower Runtime card SHALL be drawn from a registry of sections, each with a stable key, a title, a rule for when the active Run platform shows it and a component. Tabs, saved drag order, attention dots, collapse and panels SHALL follow the registry, and the Application card SHALL follow the Runtime card as a card of its own. A Run declaration switch placed in `render` SHALL show in the Render section, and with General's switches where the active platform shows no Render section.

#### Scenario: Existing markup stays

- **WHEN** a section is drawn by the registry
- **THEN** its DOM ids, classes and data attributes are those it had before

#### Scenario: A section is registered

- **WHEN** a section is registered and its rule shows it for the active platform
- **THEN** its tab and its panel appear, in the saved order

#### Scenario: Tab order and selection are kept

- **WHEN** a person drags a tab or selects one and the card is drawn again
- **THEN** the saved order and the remembered tab still apply

#### Scenario: A section needs attention

- **WHEN** a section reports that it needs attention
- **THEN** its tab shows the attention dot without a redraw of the others

#### Scenario: A switch placed in Render

- **WHEN** the active platform is Desktop
- **THEN** Render shows Sync render with tracking in its Adaptive FPS section after its dropdowns, beside Render, fps; Tracking, fps; and Rate step, fps, and General does not show them

### Requirement: Live Sync render with tracking for a desktop run

The panel SHALL let a person switch Sync render with tracking and change its steppers in a matching running desktop app using the Runtime controls. The panel SHALL reflect host confirmation, leave saved values and presets unchanged and discard live state at Stop. This SHALL NOT change the performance badge thresholds.

#### Scenario: Compare in the same scene
- **WHEN** a person turns Sync render with tracking off and back on during a desktop run
- **THEN** the same running host confirms the applied state and page limit without a relaunch or settings save

#### Scenario: A run cannot accept a change
- **WHEN** the host is incompatible, the selected run has ended or the command fails
- **THEN** the panel does not claim a successful change or transfer the request to a different run or saved settings

#### Scenario: Stop after an override
- **WHEN** the app stops with a live override different from its launch setting
- **THEN** the switch shows the saved value again and a new run uses that value

#### Scenario: Steppers during a run
- **WHEN** a person sets Render, fps to 45 during a desktop run whose host reports all three stepper values
- **THEN** the same running host confirms 45 fps with the current tracking target and rate step without a relaunch or settings save

#### Scenario: A host without stepper values
- **WHEN** the running host does not report every stepper value
- **THEN** the steppers are disabled with a tooltip saying to stop the app to change them

### Requirement: Render has an Adaptive FPS section

For a Desktop app, Render SHALL show an Adaptive FPS section after its dropdowns: the Sync render with tracking switch, then steppers in one row for Render, fps (20 to 60, default 30), Tracking, fps (20 to 60, default 45) and Rate step, fps (5 to 15, default 15), in that order, each moving by 5. They SHALL be saved with the Desktop Run settings, reach the host config and a package, and be disabled while the switch is off.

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
