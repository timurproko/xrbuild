## MODIFIED Requirements

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from an outlined-sliders icon at the end of the side panel's tab bar, on the Setup, Transform, Display and Mesh tabs only. A preset SHALL store the skeleton provider and every Transform, Display and Mesh value at once, including the Mesh layer and its settings. Presets SHALL be saved in the selected workspace, and presets saved earlier in a browser SHALL be imported once.

#### Scenario: Where the presets menu shows
- **WHEN** the person switches between the Hands side-panel tabs
- **THEN** the shared outlined-sliders icon shows on Setup, Transform, Display and Mesh, is hidden on Log and retains its Presets accessible label

#### Scenario: Older presets
- **WHEN** the browser holds presets saved before presets moved to the workspace, including older per-tab presets
- **THEN** they are added to the workspace presets once, with a numbered suffix for a name that already exists, and removed from browser storage

#### Scenario: Another browser
- **WHEN** the person opens Hands for the same workspace in another browser
- **THEN** the same presets and the same selected preset appear

### Requirement: Resizable side panel

Hands and Debug SHALL share a 340-pixel default sidebar width independent of initial stacked layout measurements and retain independent saved widths, with the shared 270-pixel compact minimum. Hands tabs SHALL use labels when they fit, then gear, 3D-axes, eye, hand and console icons for Setup, Transform, Display, Mesh and Log. Only when icons cannot fit SHALL tabs overflow into the more menu, retaining the selected tab and accessible names.

#### Scenario: Compact tabs
- **WHEN** the sidebar narrows past the space needed by text labels
- **THEN** all five icons remain available without a more button until even the icons cannot fit

### Requirement: Presets menu contents

The presets menu SHALL list presets in persisted draggable order, with the first serving as the implicit app default and no default suffix or separate default action, with a right-edge check on the selected preset matching standard dropdowns and a compact inline name editor with Apply/Cancel icons that does not expand the menu, then Add preset below a line, then Reset to defaults below another line. A saved preset SHALL offer Rename, Duplicate and Delete on right-click; Default SHALL offer only Duplicate.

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
- **THEN** the first remaining preset becomes the selected preset

## ADDED Requirements

### Requirement: Concise empty Mesh state

The Hands Mesh tab SHALL say exactly "No plugins installed." when no post-processing plugins are installed, without changing saved settings or provider selection.

#### Scenario: No installed mesh plugins
- **WHEN** the Mesh tab opens without installed post-processing plugins
- **THEN** its empty note reads "No plugins installed." and no installation or settings write is implied
