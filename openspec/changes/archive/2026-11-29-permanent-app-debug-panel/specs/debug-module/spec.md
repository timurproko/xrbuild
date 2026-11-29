## MODIFIED Requirements

### Requirement: Debug page composes a board of cards

The primary menu SHALL offer Debug when the debug plugin is enabled. The page SHALL show a board of cards for the active preset and a library of available cards grouped by source. A person SHALL be able to add, remove and reorder cards.

#### Scenario: Add and remove
- **WHEN** a person ticks a card in the library and later removes it from the board
- **THEN** the card appears at the end of the board, then disappears, and the library reflects both states

#### Scenario: Reorder
- **WHEN** a person drags a card onto another card
- **THEN** it takes that position and the order persists after reload

#### Scenario: No app running
- **WHEN** no app is running
- **THEN** the board keeps its cards with empty values and remains editable

#### Scenario: Unavailable source
- **WHEN** a preset lists a topic that nothing publishes
- **THEN** its card stays in place marked unavailable and the library shows the reason

#### Scenario: Plugin disabled
- **WHEN** the debug plugin is absent or disabled
- **THEN** the menu has no Debug entry and the selected app's entire Debug block is hidden without an unavailable selector or explanation

### Requirement: Each app selects a debug preset

An app's personal run settings SHALL offer the global default, any preset, or None through a dropdown on the right of its Debug card header, not in Develop controls. When Debug is available, the selected app's Debug card SHALL remain visible across workflow tabs and run states. Unavailable Debug and unsupported apps SHALL hide the entire Debug block without an unavailable selector or explanation. Choices SHALL retain existing per-app persistence and launch/package semantics.

#### Scenario: App with its own preset
- **WHEN** an app selects Cameras and is started
- **THEN** its Debug card shows the Cameras preset's cards with live values

#### Scenario: App set to None
- **WHEN** an app selects None
- **THEN** its Debug card and header dropdown remain visible with an off explanation, and nothing watches debug topics for it

#### Scenario: Selected preset was deleted
- **WHEN** an app's selected preset no longer exists
- **THEN** the app uses the global default and its setting shows that fallback

#### Scenario: Debug unavailable
- **WHEN** Debug cannot load for the selected app, including before required setup or rebuild, or the app is unsupported
- **THEN** the entire Debug block is hidden, without hiding independent run warnings or errors

#### Scenario: App stopped or another workflow tab selected
- **WHEN** Debug is available and the app is stopped or the person switches between Develop, Publish, Build and Settings
- **THEN** its Debug card and dropdown remain available and preset cards show their no-data states

#### Scenario: Uncluttered header
- **WHEN** the app's Debug card is shown
- **THEN** its header offers the dropdown with an accessible name but no visible Profile label or Open Debug link

#### Scenario: Widget headings
- **WHEN** debug widgets are rendered on the app page, Debug page or hosted overlay
- **THEN** each widget header shows its title without the repeated source-group subtitle, and the Debug library retains source grouping

#### Scenario: Change profile while running
- **WHEN** a person selects another profile in the Debug header while the selected app runs
- **THEN** its page immediately shows that profile and saves the choice for future launches and packages without changing the running overlay snapshot

#### Scenario: Another app is running
- **WHEN** a person selects an app other than the running app
- **THEN** the Debug header and cards belong to the selected app and do not display the other app's live data
