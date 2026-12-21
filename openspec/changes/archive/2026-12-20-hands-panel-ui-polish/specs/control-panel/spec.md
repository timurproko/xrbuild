## RENAMED Requirements

- FROM: `### Requirement: Running app locks Run presets and hand timeline follows Start`
- TO: `### Requirement: Running app locks Run presets`

## MODIFIED Requirements

### Requirement: First tabs identify their cards

When Runtime or Application is folded, its first tab SHALL be named Runtime or App, respectively. When either card is expanded, its first section SHALL have no General subheading.

#### Scenario: Folded Runtime
- **WHEN** the Runtime card is folded
- **THEN** its General section tab is named Runtime

#### Scenario: Folded Application
- **WHEN** the Application card is folded
- **THEN** its General section tab is named App

#### Scenario: Expanded first sections
- **WHEN** either card is expanded
- **THEN** its first section has no General subheading

### Requirement: Named project sections remain usable when empty

Active SHALL show saved project sections in layout order, with a drop hint for an empty section. New section SHALL reveal the new or matching section. Section headings SHALL retain the standard compact heading style and spacing. Sections and presets SHALL use the same inline rename component. Section rename SHALL keep the heading's typography without shifting the heading or list.

#### Scenario: An empty destination

- **WHEN** a person creates a section and reloads before adding an app
- **THEN** the heading and drop target appear both immediately and after reload, and dropping an app there saves its placement

#### Scenario: Reusing a name

- **WHEN** New section matches an existing name ignoring case, even if all its apps were archived
- **THEN** Active reveals that section without duplication, an error dialog or unarchiving any app

#### Scenario: Editing in place

- **WHEN** a person renames a section
- **THEN** the text stays at its original position, the check or Enter saves, and the cross or Escape cancels
- **AND** the field stays within the list and the rename hint stays hidden while editing
- **AND** the action buttons and icons have the same sizes, gap and right inset as in preset rename

### Requirement: Console Debug shows the running app

The console Debug tab SHALL show the running app's live widgets for the resolved layouts regardless of the app selected in Apps or the in-app overlay's visibility. It SHALL have no single-choice profile chips or other editor for the app's selected layouts; lower Settings owns that selection. The drawer SHALL omit the Hand timeline section and its capture controls; diagnostic capture and download APIs SHALL remain available.

#### Scenario: Nothing running
- **WHEN** no app runs
- **THEN** the tab shows “No debug yet.” and no widgets

#### Scenario: Opt-in hand timeline capture
- **WHEN** a diagnostic client requests a hand timeline for a supported run
- **THEN** the panel can report capture state and serve the completed trace for the owning app without adding a Hand timeline section to Debug

#### Scenario: Another app selected
- **WHEN** an app runs and the person selects a different app on Apps
- **THEN** the console keeps the running app's widgets, independent of the selected app's saved settings

#### Scenario: Choosing a profile
- **WHEN** the person wants to select layout IDs for an app
- **THEN** the app's lower Debug Settings provides a keyboard-accessible multi-select, and the console has no competing profile chips or picker
- **AND** the running widgets follow the admitted layout set and any authorized session-only change, not an unrelated settings edit

### Requirement: Running app locks Run presets

While an app runs, its Run presets button SHALL be disabled with a reason. The post-Save Apply SHALL be skipped only when an edit of the app's values is queued.

#### Scenario: Run presets while running
- **WHEN** the selected app runs
- **THEN** its Run presets button is disabled with a tooltip asking to stop the app, and becomes enabled after Stop

#### Scenario: Hand timeline with an unavailable screen
- **WHEN** a diagnostic client tries to start a timeline capture for an app whose saved screen is unavailable
- **THEN** native Run admission refuses the request before starting capture

#### Scenario: Save preset while a non-value write is queued
- **WHEN** a person saves a preset while only an overlay or library write is queued
- **THEN** the saved preset is applied afterwards and shown as the selection

#### Scenario: Another client edits between Save and Apply
- **WHEN** another client writes the app's values after Save landed and before its Apply
- **THEN** the Apply is refused as stale, no error is shown and the other client's values stay

## ADDED Requirements

### Requirement: Sidebar list section headings start at the cards' edge

In the Apps, Plugins, Settings and Design gallery left-side lists, each section heading's text SHALL start at the left edge of its section's cards, as the Hands sidebar's layer group headings do. The cards' inner spacing and the gaps between headings and cards SHALL stay unchanged. Renaming an Apps section SHALL keep the name's text where the heading drew it.

#### Scenario: Grouped list headings
- **WHEN** Apps, Plugins, Settings or a grouped Design case shows a section heading above its cards
- **THEN** the heading's text starts at the left edge of the first card below it

#### Scenario: Renaming an Apps section
- **WHEN** the user double-clicks an Apps section heading to rename it
- **THEN** the name's text in the field starts where the heading's text was, and the field is not cut off by the list

### Requirement: Runtime keeps its label steady when folding

Runtime SHALL align the stacked heading with the leading Runtime tab without changing the saved tab order. On collapse, the tab row SHALL reveal briefly from left to right without moving its labels. With reduced motion, the tab row SHALL appear immediately.

#### Scenario: Collapse Runtime with the default tab order

- **WHEN** the person collapses the expanded Runtime card
- **THEN** the Runtime label stays visible in the same position while the other tabs reveal from left to right

#### Scenario: Collapse Runtime with reduced motion

- **WHEN** the person collapses Runtime with reduced motion enabled
- **THEN** the tabs appear at once

### Requirement: Publish selects the first available publisher

When an app has no saved publisher, Publish SHALL show the first available publisher without saving a change merely by restoring the tab. A saved publisher SHALL take precedence. Opening Publish explicitly, changing its selection, or publishing MAY save the selected destination through the normal save flow.

#### Scenario: Restoring Publish with multiple publishers
- **WHEN** the person restores Publish with available publishers and no saved choice
- **THEN** the first option is selected in the menu without writing settings
- **AND** selecting another publisher explicitly saves it and the saved publisher is selected on reload

### Requirement: Display distinguishes loading from unavailability

The Display dropdown SHALL show a disabled Refreshing state while the currently selected app's saved choice or display inventory is loading. It SHALL preserve a genuinely unavailable saved choice once loading finishes.

#### Scenario: Display inventory refresh
- **WHEN** the person refreshes the display inventory for an app with a saved display
- **THEN** Display is disabled and reads Refreshing until the inventory arrives, then shows the saved choice

### Requirement: Status bar uses the page inset

The status bar SHALL use the page's ordinary edge inset, not the centered workspace width. The drawer's content alignment SHALL remain independent.

#### Scenario: Wide Apps window
- **WHEN** the Apps workspace is narrower than its window
- **THEN** both ends of the status bar still use the same inset as the page header

### Requirement: Active Record has no trailing divider

The active Record button SHALL have no right-hand dividing line beside its Recording status. Other transport button dividers SHALL remain unchanged.

#### Scenario: Recording activates
- **WHEN** recording starts and its caption reads Recording
- **THEN** the Record button has no line between it and the caption
