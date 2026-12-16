# Debug module delta

## MODIFIED Requirements

### Requirement: Each app selects a debug preset

When Debug applies, the lower Debug section SHALL be the app's one editor for a set of workspace layouts and its overlay switch. With no layouts selected, the overlay SHALL read Off and be disabled. Deleted layout references SHALL be silently removed from working and named selections. Recreating a name or restoring a deleted built-in SHALL NOT revive its former references. Layouts and topic bindings SHALL remain separately owned.

#### Scenario: Fresh app preferences
- **WHEN** an app has no Debug layouts selected
- **THEN** the layout picker is available if the library has layouts and the Overlay switch is Off and disabled

#### Scenario: No duplicate app Settings controls
- **WHEN** the person opens Debug in lower Settings
- **THEN** it is the only app-settings editor for the app's layout set and its overlay enablement; the console does not keep a competing single-profile editor

#### Scenario: App with its own preset
- **WHEN** the person selects two layouts and starts an app using them
- **THEN** the app's debug presentation follows the admitted layouts and does not replace them with a global default

#### Scenario: App set to None
- **WHEN** the person unselects every layout
- **THEN** the picker reads None and Overlay reads Off and is disabled, without a replacement layout or empty overlay subscription
- **AND** an acknowledged saved edit clears app-local enablement; reloading and selecting a layout keeps it Off until the person turns it On explicitly

#### Scenario: Re-enable Debug
- **WHEN** the person turns Overlay Off while at least one layout remains selected
- **THEN** the layout choices remain selected and the Overlay switch stays enabled for a subsequent explicit On

#### Scenario: Matching profile lists
- **WHEN** the app's picker and the Debug library are opened
- **THEN** the picker offers the existing named layouts in library order with no extra default layout

#### Scenario: Stable compact profile control
- **WHEN** selected layouts have different name lengths or several are selected
- **THEN** the compact picker remains aligned, exposes the checked options and constrains its popup to the viewport

#### Scenario: Switch input modality
- **WHEN** the person browses the multi-select and switch with a pointer or keyboard
- **THEN** both work and keyboard focus is visible without adding a persistent pointer focus ring

#### Scenario: Selected preset was deleted
- **WHEN** a selected layout is deleted in Debug
- **THEN** it silently disappears from every selection; other layout IDs remain and the last deletion leaves Overlay Off and disabled
- **AND** before a new layout may be selected or a later operation admitted, app-local enablement for an emptied saved selection is Off; an earlier admitted snapshot is unchanged

#### Scenario: Recreate before the next refresh
- **GIVEN** working and named selections reference a layout that is deleted while the app is not open in Apps
- **WHEN** a layout using the same name or internal ID is recreated, including a deleted built-in restored by Debug Reset, before the next read
- **THEN** neither selection resolves the replacement without an explicit new selection
- **AND** if the last working layout was removed, saved Overlay remains Off through reload and the next admission; previously admitted snapshots are unchanged

#### Scenario: Debug unavailable
- **WHEN** Debug is unavailable or unsupported for the active Run platform
- **THEN** the lower Debug tab and group are absent without hiding independent run warnings

#### Scenario: App stopped or another workflow tab selected
- **WHEN** an app with supported Debug stops or the workflow changes between Run, Publish and Build
- **THEN** its lower Debug settings remain available subject to the same run locks and applicability rules

#### Scenario: Uncluttered header
- **WHEN** the app's Debug section is shown
- **THEN** the layout picker and Overlay switch have accessible names and no second preset menu is added to the Settings header

#### Scenario: Widget headings
- **WHEN** widgets are shown on the app page, Debug page or hosted overlay
- **THEN** widget titles do not repeat source-group subtitles, and the Debug library retains source grouping

#### Scenario: Change profile while running
- **WHEN** an authorized session accepts a live Debug change
- **THEN** only that run changes, the saved layout and overlay values remain separate, and Stop discards the override

#### Scenario: Another app is running
- **WHEN** the person selects an app other than the running app
- **THEN** the picker shows the selected app's saved choices and does not display or edit the other app's live state
