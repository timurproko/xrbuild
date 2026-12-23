## RENAMED Requirements

- FROM: `### Requirement: Render has an Adaptive FPS section`
- TO: `### Requirement: Render has an FPS section`

## MODIFIED Requirements

### Requirement: Build dialogs show progress in their title

While a package build, source export, package setup, rebuild or prerequisite install runs, its progress dialog SHALL show the step its own output reports after the title: the package pipeline stage as a step of four, or the latest counted install step. Percentages and times SHALL stay in the log. With no step of a known total the title SHALL show no progress, and a finished job SHALL show none. A running package build SHALL be titled Building, like Starting and Updating.

#### Scenario: Package build reaches a pipeline stage
- **WHEN** a running package build logs its verify stage
- **THEN** the dialog title reads Building (3/4)

#### Scenario: Output reports a percentage
- **WHEN** the latest progress line of a running rebuild ends with (35%)
- **THEN** the dialog title shows Rebuilding with no percentage, and the line stays in the log

#### Scenario: A running source export
- **WHEN** a source export runs
- **THEN** its dialog is titled Exporting, with the step its output reports after the title, until the job ends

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
- **THEN** Render shows Sync render with tracking in its FPS section after its dropdowns, beside Render, fps; Tracking, fps; and Rate step, fps, and General does not show them

### Requirement: Render has an FPS section

For a Desktop app, Render SHALL show a section headed FPS after its dropdowns: the Sync render with tracking switch, then steppers sharing the column beside it as compact fields, a third each, for Render, fps (20 to 60, default 30), Tracking, fps (20 to 60, default 45) and Rate step, fps (5 to 15, default 15), in that order, each moving by 5. They SHALL be saved with the Desktop Run settings, reach the host config and a package, and be disabled while the switch is off.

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
- **WHEN** Render shows the FPS row in a 1000 px wide window
- **THEN** each stepper label, Render, fps; Tracking, fps; and Rate step, fps, fits on one line

#### Scenario: The heading
- **WHEN** Render is shown for a desktop app
- **THEN** the section holding Sync render with tracking and its three steppers is headed FPS, and its saved settings keep their names

### Requirement: Apps choose Upscale down to 25% in Render

The Render section of the Runtime card SHALL show an Upscaler section after its other fields and before FPS, holding Resolution (Upscale: Off, 75%, 67%, 50%, 40%, 33%, 25% of each eye's output, default Off) and Type (Upscaler: Linear, default Linear) for non-Headset apps, as per-app choices that are not part of the Low, Medium and High presets. Type SHALL be disabled while Resolution is Off.

#### Scenario: The Upscaler section

- **WHEN** Render is shown for a desktop app
- **THEN** Quality, Ambient Occlusion, Anti-aliasing, Render scale and Eye width come first, then a section headed Upscaler with a divider line above it, as FPS has, holding Resolution and Type, then FPS

#### Scenario: Both fields follow the other Render routes

- **WHEN** Resolution or Type is chosen
- **THEN** it is saved as `rendering.upscale` or `rendering.upscaler` in `app.json`, accepted in `renderingDefaults`, validated, carried as `app-upscale` and `app-upscaler`, stamped as `__APP_RENDERING__`, served by `/api/app-rendering` and stored in a Run preset's render group

#### Scenario: Run changes are temporary

- **WHEN** the user changes either field during a run
- **THEN** only that run changes, Default is offered, and nothing is saved

#### Scenario: Upscaler types the app cannot run

- **GIVEN** a running app whose baseline report lists the Upscaler types it runs
- **THEN** a type outside that list is disabled in Type

#### Scenario: Upscale round trip

- **WHEN** the user saves Resolution 50% for an idle app and runs it
- **THEN** the run's launch carries `app-upscale=50`

#### Scenario: Shares below half

- **WHEN** the user opens Resolution
- **THEN** it offers Off, 75%, 67%, 50%, 40%, 33% and 25% in that order, and 25% saves as `rendering.upscale` `25`

#### Scenario: Upscaler waits for Upscale

- **WHEN** Resolution is Off
- **THEN** Type shows Linear disabled

#### Scenario: A run that does not use Upscale shows no label

- **GIVEN** a running app whose baseline report says Upscale is unused or reports nothing
- **THEN** Render shows Resolution and Type without a label about it

#### Scenario: Invalid values are refused

- **WHEN** a save, live update or Run preset carries an Upscale of 60% or an unknown Upscaler
- **THEN** the panel refuses it and keeps the existing choices

### Requirement: Quality presets are performance tiers
The Quality presets SHALL apply these complete values: Low sets Eye width Panel, Render scale 75%, Anti-aliasing Off and Ambient Occlusion Off; Medium sets Panel, 100%, MSAA 2x and Half; High sets Full, 100%, MSAA 2x and Full. They SHALL leave Upscale, Upscaler and the FPS section alone, as well as the hand tracking settings.

#### Scenario: Selecting a tier
- **WHEN** the user selects Low in Quality
- **THEN** Eye width, Render scale, Anti-aliasing and Ambient Occlusion show Panel, 75%, Off and Off while Upscale stays as it was

### Requirement: Switches and number steppers share a settings column

The panel SHALL lay out switches and number steppers (compact fields) two or three to one column of a settings grid, in equal cells, on every card that has them. Each run of consecutive compact fields SHALL fill as few columns as hold three each, filled evenly. A lone compact field and every dropdown, slider or text field SHALL keep a column of their own, and fields SHALL keep their order.

#### Scenario: Debug
- **WHEN** the person opens Runtime > Debug
- **THEN** Overlay and Close button share the column beside Presets, a half each on one row

#### Scenario: An app's Sound section
- **WHEN** an app's Sound section has Master volume, Sound effects and Ambient sound
- **THEN** Sound effects and Ambient sound share the column beside Master volume, a half each on one row

#### Scenario: Adaptive FPS
- **WHEN** Render shows the FPS section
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
- **WHEN** the column holding the three FPS steppers is too narrow for three
- **THEN** Render and Tracking stay on one row and Rate step wraps under Render, as wide, with no stepper past the column's edge

## ADDED Requirements

### Requirement: The status bar shows Exporting... while a source export runs

While a source export is queued or running, the status bar SHALL show `Exporting...` with a spinner, as it shows
`Rebuilding...` and `Updating...`, whether or not the export's dialog is open, and hide it when the export ends, fails or
is cancelled. It SHALL take no maintenance item's place, and while the export runs it SHALL show instead of the label of a
Rebuild queued behind it.

#### Scenario: The dialog is closed during an export

- **WHEN** a person starts Export ZIP… and closes its progress dialog with its corner X while the job runs
- **THEN** the status bar shows `Exporting...` with a spinner until the job ends, and then no label

#### Scenario: A Rebuild waits behind the export

- **GIVEN** a source export is running
- **WHEN** a Rebuild is queued behind it
- **THEN** the status bar shows `Exporting...`, and `Rebuilding...` once the export ends and the Rebuild runs
