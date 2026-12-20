## ADDED Requirements

### Requirement: The app's workflow card is drawn by React components

The control panel SHALL draw the app's workflow card, the Run, Publish and Build tabs with their platform field, Run options, package and publication fields, primary action, Builds list and Live list, from React components that read one plain model the page builds from its state. The card SHALL keep the DOM ids, classes and data attributes it had as HTML strings, and Run, Publish and Build SHALL start with exactly what the page shows.

#### Scenario: Existing markup stays

- **WHEN** the card is drawn for the Run, Publish or Build tab
- **THEN** its tabs, fields, action row and lists carry the ids, classes and data attributes they carried before

#### Scenario: A tab starts with what the page shows

- **WHEN** a person presses Build or Publish
- **THEN** the action uses the field values and platform the page shows at that moment

### Requirement: A redraw keeps what a person is doing in the card

A redraw of the workflow card that does not come from a change of the panel's saved state SHALL update the card where it stands: the focused control keeps focus, and a value typed into a field and not yet saved stays. A redraw that comes from the panel's state SHALL make the form controls again so they show the saved values.

#### Scenario: A background refresh while typing

- **WHEN** a person has typed a package title and a background refresh redraws the card
- **THEN** the field keeps its focus and the typed value

#### Scenario: A redraw from the saved state

- **WHEN** the card is redrawn because the project's saved state changed
- **THEN** the fields show the saved values

### Requirement: Publish and Build lock while an app runs or a rebuild is pending

The workflow card SHALL show the content of Publish and Build disabled and unreachable while an app runs, and SHALL replace it with one notice until a pending component rebuild finishes.

#### Scenario: An app is running

- **WHEN** an app runs and the Publish or Build tab is shown
- **THEN** its content stays visible, its fields and actions cannot be used, and its tooltip says to stop the running app

#### Scenario: A rebuild is pending

- **WHEN** components need a rebuild and the Publish or Build tab is shown
- **THEN** the tab shows one locked notice instead of its fields

### Requirement: The design gallery shows the workflow card's states

The design gallery SHALL show the workflow card in its Run, Build, Publish, locked-by-run, locked-by-rebuild and manifest-error states.

#### Scenario: A gallery state is opened

- **WHEN** a person opens one of the card's gallery states
- **THEN** the real components draw it with sample data
