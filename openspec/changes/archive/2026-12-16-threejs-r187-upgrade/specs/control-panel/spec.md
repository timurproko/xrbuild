# Control panel delta

## MODIFIED Requirements

### Requirement: Apps choose their rendering in Settings

The Settings card SHALL show Anti-aliasing, Render scale, Quality (Low, Medium, High) and Ambient Occlusion (Off, Half, Full) in Render for non-headset apps. It SHALL preserve unset legacy defaults and explicit choices that override a preset, and carry the saved choices to runs, packages and publications. Run-scoped changes SHALL be temporary.

#### Scenario: A choice reaches the next run

- **GIVEN** the user chose FXAA and 150% for an app
- **WHEN** the app runs in a browser or on the desktop, or is packaged
- **THEN** the run or package uses FXAA at render scale 1.5

#### Scenario: Defaults are not stored

- **GIVEN** the app has no explicit quality preset or ambient occlusion override
- **WHEN** the user sets Anti-aliasing back to Auto and resets Render scale to the app default (100% for an app without its own scale)
- **THEN** the app's manifest keeps no rendering setting

#### Scenario: Quality and ambient occlusion round trip

- **WHEN** the user saves High and explicitly selects Off in an idle app's Render settings
- **THEN** reloading the panel shows High and Off, and the next run, package or publication carries those choices without treating Off as unset

#### Scenario: An explicit scale can override the preset

- **WHEN** the user chooses 100% in a preset with a different default scale
- **THEN** the manifest persists the explicit scale and the setting stays at 100% after reload

#### Scenario: Live edits do not persist

- **GIVEN** an authorized run has saved rendering choices
- **WHEN** the user changes Quality or Ambient Occlusion during the run, then stops it
- **THEN** the running view receives the temporary change, the manifest and published or packaged output remain unchanged, and the next run uses the saved choices

#### Scenario: Invalid fields are rejected

- **WHEN** an idle save or live update submits an unknown quality or ambient occlusion value
- **THEN** the panel reports the invalid field and keeps the existing choices
