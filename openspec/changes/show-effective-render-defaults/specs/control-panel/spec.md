# Control panel delta

## MODIFIED Requirements

### Requirement: Workspace Run presets

The panel SHALL keep Run presets in a workspace store, with management only in the top Run card's preset menu. A preset SHALL restore the supported Run, Mouse, Hands, Debug, Render and UI Kit settings without changing App settings. Custom SHALL indicate no applicable matching preset. Deleting a preset SHALL keep current settings, including when deleting the last preset. Build SHALL use the chosen preset's applicable delivery settings.

#### Scenario: Edit a preset value
- **WHEN** the person changes an included setting so the current settings match no saved preset for that platform
- **THEN** the menu and summary show Custom, and the saved preset remains unchanged until explicitly saved

#### Scenario: Delete the preset in use
- **WHEN** the person deletes the preset the app uses
- **THEN** the app keeps its values and shows another matching preset or Custom if none matches

#### Scenario: Build from a preset
- **WHEN** the person builds a package
- **THEN** the package carries the applicable saved settings shown for Build without switching the independent Build platform or carrying Dev server into the package

#### Scenario: Save and restore supported settings
- **GIVEN** a Run preset captures different settings on Run, Mouse, Hands, Debug, Render and UI Kit, including the Run platform and Dev server choice where supported
- **WHEN** it is applied to an app with compatible settings and a different App-tab value
- **THEN** those six groups restore the captured settings and the App-tab value stays unchanged
- **AND** the app still matches the preset after reload, without requiring the preset to have been the last one clicked

#### Scenario: An older preset leaves uncaptured settings alone
- **GIVEN** a saved preset does not contain a field now offered in Settings
- **WHEN** the user applies that preset
- **THEN** the target app keeps its current value for the field and the field does not count against matching the preset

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

### Requirement: Settings Run shows a complete read-only summary

The lower Settings RUN section SHALL show the active Run preset or Custom and the applicable Run values as a read-only table with one labelled value per row. Long values SHALL wrap without ellipses or overflow chips. That section SHALL NOT duplicate Run preset selection or management.

#### Scenario: Read Run selections without opening a menu
- **GIVEN** a Run configuration with a display, several inputs and explicit switch values
- **WHEN** the person opens the lower Settings RUN tab
- **THEN** the table shows Preset, Platform, Display, Input, and each applicable switch with its full value, including On and Off, without a preset dropdown

#### Scenario: Read a long display or input name
- **WHEN** the Settings card is too narrow for a value on one line
- **THEN** its full label and value remain readable, with the value wrapping in its row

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
