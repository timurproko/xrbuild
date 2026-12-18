## MODIFIED Requirements

### Requirement: Flat single-selection Recordings console

Recordings SHALL open the existing console from a reorderable status-bar tab beside Jobs, Logs and Debug. Its idle empty state SHALL be exactly No recordings yet. Each flat row SHALL contain an inline-editable name and time range, with a kind summary in the existing detail text when validated metadata supplies it. Selection SHALL be singular, with no row disclosure, extra detail component, status chips, track chooser or per-row action cluster.

#### Scenario: Modified or keyboard selection
- **WHEN** the person selects another recording with modifiers or the keyboard
- **THEN** only that item is selected and becomes the single transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist and no capture/finalization is active
- **THEN** the drawer body shows only the standard centered plain No recordings yet. note, with no transport strip

#### Scenario: Mouse and Hands presence
- **WHEN** a new saved clip has validated Mouse or Hands summary metadata
- **THEN** the existing row detail shows its kinds without adding components or changing selection or transport behavior
