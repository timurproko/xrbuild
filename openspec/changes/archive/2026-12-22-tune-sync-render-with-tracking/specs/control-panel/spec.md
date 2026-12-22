## RENAMED Requirements

- FROM: `### Requirement: Live Adaptive FPS for a desktop run`
- TO: `### Requirement: Live Sync render with tracking for a desktop run`

## ADDED Requirements

### Requirement: Render has an Adaptive FPS section

For a Desktop app, Render SHALL show an Adaptive FPS section after its dropdowns: the Sync render with tracking switch, then steppers in one row for Tracking target, fps (20 to 60, default 45), Render target, fps (20 to 60, default 30) and Rate step, fps (5 to 15, default 15), each moving by 5. They SHALL be saved with the Desktop Run settings, reach the host config and a package, and be disabled while the switch is off.

#### Scenario: Saved for the next run
- **WHEN** a person sets Render target to 45 fps for an idle desktop app and runs it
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

### Requirement: Apps choose Upscale down to 25% in Render

The Render section of the Runtime card SHALL show Upscale (Off, 75%, 67%, 50%, 40%, 33%, 25% of each eye's output, default Off) and Upscaler (Linear, default Linear) after Render scale for non-Headset apps, as per-app choices that are not part of the Low, Medium and High presets. Upscaler SHALL be disabled while Upscale is Off.

#### Scenario: Both fields follow the other Render routes

- **WHEN** Upscale or Upscaler is chosen
- **THEN** it is saved as `rendering.upscale` or `rendering.upscaler` in `app.json`, accepted in `renderingDefaults`, validated, carried as `app-upscale` and `app-upscaler`, stamped as `__APP_RENDERING__`, served by `/api/app-rendering` and stored in a Run preset's render group

#### Scenario: Run changes are temporary

- **WHEN** the user changes either field during a run
- **THEN** only that run changes, Default is offered, and nothing is saved

#### Scenario: Upscaler types the app cannot run

- **GIVEN** a running app whose baseline report lists the Upscaler types it runs
- **THEN** a type outside that list is disabled

#### Scenario: Upscale round trip

- **WHEN** the user saves Upscale 50% for an idle app and runs it
- **THEN** the run's launch carries `app-upscale=50`

#### Scenario: Shares below half

- **WHEN** the user opens Upscale
- **THEN** it offers Off, 75%, 67%, 50%, 40%, 33% and 25% in that order, and 25% saves as `rendering.upscale` `25`

#### Scenario: Upscaler waits for Upscale

- **WHEN** Upscale is Off
- **THEN** Upscaler shows Linear disabled

#### Scenario: A run that does not use Upscale shows no label

- **GIVEN** a running app whose baseline report says Upscale is unused or reports nothing
- **THEN** Render shows Upscale and Upscaler without a label about it

#### Scenario: Invalid values are refused

- **WHEN** a save, live update or Run preset carries an Upscale of 60% or an unknown Upscaler
- **THEN** the panel refuses it and keeps the existing choices

## REMOVED Requirements

### Requirement: Apps choose Upscale in Render
**Reason**: Upscale gained 40%, 33% and 25%, and Render no longer labels a run that does not use Upscale.
**Migration**: Apps choose Upscale down to 25% in Render replaces it; saved values stay valid.

## MODIFIED Requirements

### Requirement: Switch states

A usable switch SHALL have a white thumb whether off or on; only a disabled switch SHALL fade, uniformly, keeping its white thumb, so the four states off, on, disabled off and disabled on are distinct. A disabled switch SHALL keep the default cursor, as a disabled slider does. A switch drawn by the panel's React settings cards SHALL show the word On or Off on its right, matching its state, unless it has side labels of its own, which it keeps instead.

#### Scenario: Disabled switch
- **WHEN** a switch is disabled
- **THEN** it fades as a whole, its thumb stays white and the pointer keeps the default cursor

#### Scenario: Switch words
- **WHEN** the person turns Fullscreen, Sync render with tracking, Sound effects, Music or the debug Close button off or on
- **THEN** the word on the switch's right reads Off or On to match, before the panel saves

#### Scenario: Switch with side labels
- **WHEN** Camera Projection's switch is drawn
- **THEN** it shows Orthographic and Perspective on its sides and no On or Off word

### Requirement: Render shows effective values and complete quality presets

Render SHALL select known effective values without inheritance wrappers or show display defaults without saving overrides. Quality SHALL show the preset matching all three effective values, or non-actionable Custom. Selecting a preset SHALL apply all three values together. Reset to defaults in the Settings header's Run preset menu SHALL restore app rendering with the other portable choices. Render SHALL NOT offer its own Reset rendering action.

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
- **THEN** the panel uses Off for unknown Ambient Occlusion or Anti-aliasing and 100% for unknown Render scale
- **AND** known fields remain selected, and Quality shows Custom without counting display defaults as effective values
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

- **WHEN** the user chooses Default for one overridden rendering field
- **THEN** that field follows its Quality preset or the app again without clearing other choices

#### Scenario: No separate reset during a run

- **WHEN** the user makes temporary Render edits while the app runs
- **THEN** Run presets stays locked and there is no action to clear all rendering choices at once
- **AND** Stop discards temporary edits and restores the saved settings rather than resetting them to defaults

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
- **THEN** Render shows Sync render with tracking in its Adaptive FPS section after its dropdowns, beside Tracking target, Render target and Rate step, and General does not show them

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
- **WHEN** a person sets Render target to 45 fps during a desktop run whose host reports all three stepper values
- **THEN** the same running host confirms 45 fps with the current tracking target and rate step without a relaunch or settings save

#### Scenario: A host without stepper values
- **WHEN** the running host does not report every stepper value
- **THEN** the steppers are disabled with a tooltip saying to stop the app to change them
