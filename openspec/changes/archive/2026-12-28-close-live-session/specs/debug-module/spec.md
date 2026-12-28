## MODIFIED Requirements

### Requirement: Debug presets are stored in the workspace

Presets SHALL be stored in the selected workspace, not the browser. The menu SHALL select, add, rename, duplicate, delete and reorder presets and reset built-in defaults. A board edit SHALL save into the active preset. Menu position SHALL NOT choose the default preset or change the composition order of apps that use several layouts.

#### Scenario: Preset survives another browser
- **WHEN** a person edits or reorders a preset and opens the panel in another browser
- **THEN** the same presets, menu order and card order are shown

#### Scenario: Reset to defaults
- **WHEN** a person resets to defaults
- **THEN** Performance, Cameras and System return to their built-in cards and user-created presets remain

#### Scenario: Interrupted save
- **WHEN** a save is interrupted
- **THEN** the previous preset file remains readable

#### Scenario: Reorder a preset before the default
- **WHEN** a person moves a built-in or user-created row before the default using drag or the keyboard
- **THEN** menu order is saved while the default selection and the composition of multi-layout apps stay unchanged
