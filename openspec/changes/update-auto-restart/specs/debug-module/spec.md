## MODIFIED Requirements

### Requirement: Built-in presets include the performance cards

The built-in presets SHALL be Performance (frame, renderer, session and machine, with its overlay at the bottom at opacity 0.35, which is also the default overlay), Cameras (the camera widget plus a second camera widget in IR mode) and System (the system card at full width, keeping the preset id everything so saved selections remain valid). Presets a person has edited SHALL NOT change.

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults after this change
- **THEN** Performance lists frame, renderer, session and machine, Cameras lists an RGB and an IR camera, and System shows the system card at full width

#### Scenario: Edited preset
- **WHEN** a person edited Performance before this change
- **THEN** its cards stay as edited and the other cards are offered in the library

## ADDED Requirements

### Requirement: Library widget tiles

Each widget in the Widgets library SHALL be an outlined tile at rest, like the panel's add actions, highlighting on hover and focus, so it reads as something to drag onto the board.

#### Scenario: Idle library
- **WHEN** the Debug page shows its Widgets library
- **THEN** every widget appears as an outlined tile with its grip and name
