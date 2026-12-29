## MODIFIED Requirements

### Requirement: Apps choose Upscale down to 25% in Render

The Render section of the Runtime card SHALL show an Upscaler section after its other fields and before FPS, holding Resolution (Upscale: Off, 75%, 67%, 50%, 40%, 33%, 25% of each eye's output, default Off) and Type (Upscaler: Linear or FSR1, default FSR1) for non-Headset apps, as per-app choices that are not part of the Low, Medium and High presets. Type SHALL be disabled while Resolution is Off.

#### Scenario: The Upscaler section

- **WHEN** Render is shown for a desktop app
- **THEN** Quality, Ambient Occlusion, Anti-aliasing, Render scale and Eye width come first, then a section headed Upscaler with a divider line above it, as FPS has, holding Resolution and Type, then FPS

#### Scenario: Both fields follow the other Render routes

- **WHEN** Resolution or Type is chosen
- **THEN** it is saved as `rendering.upscale` or `rendering.upscaler` in `app.json`, accepted in `renderingDefaults`, validated, carried as `app-upscale` and `app-upscaler`, stamped as `__APP_RENDERING__`, served by `/api/app-rendering` and stored in a Run preset's render group

#### Scenario: Run changes are temporary

- **WHEN** the user changes either field during a run
- **THEN** only that run changes and nothing is saved
- **AND** Resolution still offers Default for its temporary override

#### Scenario: Upscaler types the app cannot run

- **GIVEN** a running app whose baseline report lists the Upscaler types it runs
- **THEN** a type outside that list is disabled in Type, so an app that runs only Linear disables FSR1

#### Scenario: Upscale round trip

- **WHEN** the user saves Resolution 50% for an idle app and runs it
- **THEN** the run's launch carries `app-upscale=50`

#### Scenario: Shares below half

- **WHEN** the user opens Resolution
- **THEN** it offers Off, 75%, 67%, 50%, 40%, 33% and 25% in that order, and 25% saves as `rendering.upscale` `25`

#### Scenario: Upscaler waits for Upscale

- **WHEN** Resolution is Off
- **THEN** Type shows FSR1 disabled

#### Scenario: A run that does not use Upscale shows no label

- **GIVEN** a running app whose baseline report says Upscale is unused or reports nothing
- **THEN** Render shows Resolution and Type without a label about it

#### Scenario: Invalid values are refused

- **WHEN** a save, live update or Run preset carries an Upscale of 60% or an unknown Upscaler
- **THEN** the panel refuses it and keeps the existing choices

#### Scenario: A saved Linear stays Linear

- **GIVEN** an app whose saved `rendering.upscaler` is `linear`
- **WHEN** it runs, or Type is shown for it
- **THEN** it uses and shows Linear, and choosing FSR1 clears the saved value because FSR1 is the default

#### Scenario: Type has two choices

- **WHEN** Type is opened with Upscale on, before or during a run, and either Linear or FSR1 is selected
- **THEN** the menu contains only Linear and FSR1, with no separate Default option

#### Scenario: Legacy Default reads as FSR1

- **GIVEN** a saved Upscaler Type of `default` in an app manifest or Run settings
- **WHEN** the settings are read
- **THEN** they apply and show FSR1 without a separate Default option
