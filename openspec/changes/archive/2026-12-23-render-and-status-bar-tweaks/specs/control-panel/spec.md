## MODIFIED Requirements

### Requirement: Apps choose Upscale down to 25% in Render

The Render section of the Runtime card SHALL show an Upscaler section after its other fields and before Adaptive FPS, holding Resolution (Upscale: Off, 75%, 67%, 50%, 40%, 33%, 25% of each eye's output, default Off) and Type (Upscaler: Linear, default Linear) for non-Headset apps, as per-app choices that are not part of the Low, Medium and High presets. Type SHALL be disabled while Resolution is Off.

#### Scenario: The Upscaler section

- **WHEN** Render is shown for a desktop app
- **THEN** Quality, Ambient Occlusion, Anti-aliasing, Render scale and Eye width come first, then a section headed Upscaler with a divider line above it, as Adaptive FPS has, holding Resolution and Type, then Adaptive FPS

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

### Requirement: Apps choose Eye width in Render

Render SHALL show Eye width (Full or Panel) after Render scale for non-Headset apps, listing only those two values and no Default. It SHALL be saved with the app's other Render choices, accepted in Run presets, carried into packaged apps as `app-eye-width`, applied live during a run and stored as an override only while it differs from the value its Quality preset or app gives. The Low, Medium and High presets SHALL set it (Panel, Panel and Full).

#### Scenario: Eye width is saved like the other Render choices

- **WHEN** a person picks Panel while no app runs
- **THEN** the app's Render values hold `eyeWidth: panel`, and picking Full again stores nothing

#### Scenario: Eye width lists no Default

- **GIVEN** Panel is chosen, while no app runs or during a run
- **WHEN** a person opens Eye width
- **THEN** it lists Full and Panel only

#### Scenario: Returning to the preset's value

- **GIVEN** the Low preset is applied and Eye width Full is chosen over its Panel, while no app runs
- **WHEN** a person picks Panel
- **THEN** nothing is saved for Eye width and it follows Low again

#### Scenario: Eye width applies live

- **GIVEN** a running app
- **WHEN** a person picks Panel
- **THEN** that run draws at Panel, nothing is saved, and picking Full returns the run to the app's own value

#### Scenario: A display that squeezes keeps both choices

- **GIVEN** a run that reports a page eye of 3840 pixels shown at 1920, or no run at all
- **WHEN** a person opens Eye width
- **THEN** it offers Full and Panel

#### Scenario: A display that does not squeeze shows one value

- **GIVEN** a run that reports a page eye as wide as the shown eye
- **WHEN** Render is shown
- **THEN** Eye width shows Full and cannot be changed

#### Scenario: Reports and edits are checked

- **WHEN** a run reports an eye width with a missing, zero or extra field, or an edit names a mode other than Full or Panel
- **THEN** the panel refuses it

### Requirement: The status bar's Rebuild follows finished rebuilds live

The status bar SHALL re-evaluate whether Rebuild is needed when a Rebuild, Rebuild all, app Rebuild or Update job ends,
and hide or show its Rebuild label at once, without a page reload, from a freshly read list of apps out of date. While
such a job runs, the bar SHALL show `Rebuilding...` or `Updating...` with a spinner in the item's place, as it shows
`Reloading...` for a restart, never a greyed Rebuild or an Update offered beside it.

#### Scenario: An app Rebuild clears the label

- **WHEN** Rebuild shows because an app is out of date and that app's Rebuild finishes
- **THEN** the status bar hides Rebuild without a reload

#### Scenario: Rebuild hides while a rebuild runs

- **WHEN** a Rebuild or Rebuild all is queued or running, or an app Rebuild while Rebuild is needed
- **THEN** the status bar shows `Rebuilding...` with a spinner where Rebuild was, instead of Rebuild, until it ends, and then
  Rebuild only if the fresh read still needs it, with no flash of the old state

#### Scenario: An Update shows Updating...

- **GIVEN** the status bar shows Rebuild
- **WHEN** an Update is queued or running, including the step that finishes workspace plugins after one
- **THEN** the bar shows `Updating...` with a spinner where Rebuild was, not a greyed Rebuild, and Rebuild returns when the
  Update ends if it is still needed

#### Scenario: Update gives way to Updating...

- **GIVEN** the status bar shows Update because the remote has new commits
- **WHEN** an Update is queued or running
- **THEN** the bar shows `Updating...` with a spinner where Update was, instead of Update, and Update returns when the job
  ends only if the panel's latest remote check still finds new commits
