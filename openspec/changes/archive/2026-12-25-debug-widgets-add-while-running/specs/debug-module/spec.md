## MODIFIED Requirements

### Requirement: Debug page composes a board of cards

The primary menu SHALL offer Debug when the debug plugin is enabled. The page SHALL show a board for the active preset and a library grouped by source. A person SHALL be able to add, remove and reorder cards. The Library SHALL omit disabled-plugin topics and empty groups without changing saved presets; re-enabling SHALL restore their palette entries while preserving saved instances.

#### Scenario: Add and remove
- **WHEN** a person adds a card from the Widgets palette and later removes it from the board
- **THEN** the card appears at the end of the board, then disappears, and the library reflects both states

#### Scenario: Reorder
- **WHEN** a person drags a widget by its centered grip or card body toward another widget
- **THEN** a full filled destination slot replaces the target contents without lines, outlines or grid movement, and dropping puts the widget in that slot and persists the order across reloads

#### Scenario: Keyboard reorder and cancelled drag
- **WHEN** a person uses arrow keys on a drag grip or cancels a drag
- **THEN** arrow keys move the widget one position and preserve grip focus, while cancellation removes the marker without saving

#### Scenario: No app running
- **WHEN** no app is running
- **THEN** the board keeps its cards with empty values and remains editable

#### Scenario: Unavailable source
- **WHEN** a preset lists an unpublished topic not owned by a disabled plugin
- **THEN** its card stays in place marked unavailable and its accessible metadata states the reason

#### Scenario: Library plugin disabled
- **WHEN** another plugin is disabled or re-enabled, including while its saved topic is still declared by a running app
- **THEN** its Library entries and empty heading disappear or return after the plugin event or page focus, while saved board entries remain unchanged

#### Scenario: Plugin disabled
- **WHEN** the debug plugin is absent or disabled
- **THEN** the menu has no Debug entry and the selected app's entire Debug block is hidden without an unavailable selector or explanation

#### Scenario: App running
- **WHEN** an app starts or stops while the Debug page is open
- **THEN** the Widgets list keeps the same groups, rows and order, without explanation lines, and while the app runs its rows keep their grip and still add widgets

### Requirement: Library widget tiles

Each widget in the Widgets library SHALL be an outlined tile at rest, like the panel's add actions, highlighting on hover and focus, so it reads as something to drag onto the board. The tiles SHALL look and add widgets the same way while an app runs.

#### Scenario: Idle library
- **WHEN** the Debug page shows its Widgets library
- **THEN** every widget appears as an outlined tile with its grip and name

#### Scenario: Running library
- **WHEN** an app runs while the Debug page shows its Widgets library
- **THEN** every widget appears as an outlined tile with its grip and name, and a click, keyboard activation or drag onto the board adds it at once

#### Scenario: Add while an app runs, then save
- **GIVEN** an app runs with its overlay showing Performance
- **WHEN** a person adds Camera from the Widgets library and saves the board into Performance
- **THEN** the board shows Camera at its end, and the running app shows it with Performance's cards without a restart
