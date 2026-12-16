# Control panel delta

## MODIFIED Requirements

### Requirement: Apps choose their rendering in Settings

The Settings card SHALL show Anti-aliasing, Render scale, Quality (Low, Medium, High, or Custom state) and Ambient Occlusion (Off, Half, Full) in Render for non-headset apps. It SHALL preserve unset legacy defaults and explicit choices until changed, and carry the selected settings to runs, packages and publications. Run-scoped changes SHALL be temporary.

#### Scenario: A choice reaches the next run

- **GIVEN** the user chose FXAA and 150% for an app
- **WHEN** the app runs in a browser or on the desktop, or is packaged
- **THEN** the run or package uses FXAA at render scale 1.5

#### Scenario: Defaults are not stored

- **GIVEN** the app has no explicit quality preset or ambient occlusion override and its own Anti-aliasing is Auto and its Render scale is 100%
- **WHEN** the user returns Anti-aliasing and Render scale to those inherited values
- **THEN** the manifest keeps no user rendering override
- **AND** a later change to the app's settings appears without a panel edit

#### Scenario: Quality and ambient occlusion round trip

- **WHEN** the user saves High and explicitly selects Off in an idle app's Render settings
- **THEN** reloading the panel shows Custom and Off, and the next run, package or publication carries High's profile and the Off override without treating Off as unset

#### Scenario: An explicit scale can override the preset

- **WHEN** the user chooses 100% in a preset with a different scale
- **THEN** the manifest persists the explicit scale and the setting stays at 100% after reload

#### Scenario: Live edits do not persist

- **GIVEN** an authorized run has saved rendering choices
- **WHEN** the user changes Quality or Ambient Occlusion during the run, then stops it
- **THEN** the running view receives the temporary change, the manifest and published or packaged output remain unchanged, and the next run uses the saved choices

#### Scenario: Invalid fields are rejected

- **WHEN** an idle save or live update submits an unknown quality or ambient occlusion value
- **THEN** the panel reports the invalid field and keeps the existing choices

## ADDED Requirements

### Requirement: Render shows effective values and complete quality presets

The panel SHALL show known effective Ambient Occlusion, Anti-aliasing and Render scale as ordinary selected values, without guess or inheritance wrappers. Quality SHALL show the preset matching all three values or a non-actionable Custom state. Selecting a named preset SHALL apply all three preset values together. The panel SHALL offer a separate Reset rendering action to follow the app again.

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

- **GIVEN** the user has applied a preset or individual rendering overrides
- **WHEN** the user activates Reset rendering
- **THEN** both preset and per-field overrides are removed from the current save or temporary run scope and the fields follow the app again
