## MODIFIED Requirements

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from a gear icon at the end of the side panel's tab bar, on the Setup, Transform, Display and Mesh tabs only. A preset SHALL store the skeleton provider and every Transform, Display and Mesh value at once, including the Mesh layer and its settings. Presets SHALL be saved in the selected workspace, and presets saved earlier in a browser SHALL be imported once.

#### Scenario: Where the presets menu shows
- **WHEN** the person switches between the Hands side-panel tabs
- **THEN** the shared gear icon shows on Setup, Transform, Display and Mesh, is hidden on Log and retains its Presets accessible label

#### Scenario: Older presets
- **WHEN** the browser holds presets saved before presets moved to the workspace, including older per-tab presets
- **THEN** they are added to the workspace presets once, with a numbered suffix for a name that already exists, and removed from browser storage

#### Scenario: Another browser
- **WHEN** the person opens Hands for the same workspace in another browser
- **THEN** the same presets and the same selected preset appear

### Requirement: Presets menu contents

The presets menu SHALL list Default first and then the saved presets, with a right-edge check on the selected preset matching standard dropdowns, then Add preset below a line, then Reset to defaults below another line. A saved preset SHALL offer Rename, Duplicate and Delete on right-click; Default SHALL offer only Duplicate.

#### Scenario: Saving custom values as a preset
- **WHEN** the person chooses Add preset and confirms a name
- **THEN** a copy of the selected preset is saved under that name and becomes the selected preset

#### Scenario: Applying a preset
- **WHEN** the person chooses another preset
- **THEN** it becomes the selected preset, Setup shows its skeleton provider, Transform, Display and Mesh show its values, and the previously selected preset keeps its own values

#### Scenario: Reset to defaults
- **WHEN** the person chooses Reset to defaults
- **THEN** the selected preset's Transform, Display and selected Mesh layer's settings return to their defaults while its skeleton provider and chosen Mesh layer stay

#### Scenario: Managing a preset
- **WHEN** the person right-clicks a saved preset and chooses Rename, Duplicate or Delete
- **THEN** that preset is renamed, copied under a new unique name or removed, without changing any other preset's values

#### Scenario: Deleting the selected preset
- **WHEN** the person deletes the preset that is selected
- **THEN** Default becomes the selected preset

## ADDED Requirements

### Requirement: Concise empty Mesh state

The Hands Mesh tab SHALL say exactly "No plugins installed." when no post-processing plugins are installed, without changing saved settings or provider selection.

#### Scenario: No installed mesh plugins
- **WHEN** the Mesh tab opens without installed post-processing plugins
- **THEN** its empty note reads "No plugins installed." and no installation or settings write is implied
