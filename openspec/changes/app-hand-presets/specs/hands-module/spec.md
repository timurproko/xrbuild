## MODIFIED Requirements

### Requirement: Unified hands presets menu

Hands SHALL offer one presets menu from a sliders icon at the end of the side panel's tab bar, on the Setup, Transform, Display and Mesh tabs only. A preset SHALL store the skeleton provider and every Transform, Display and Mesh value at once, including the Mesh layer and its settings. Presets SHALL be saved in the selected workspace, and presets saved earlier in a browser SHALL be imported once.

#### Scenario: Where the presets menu shows
- **WHEN** the person switches between the Hands side-panel tabs
- **THEN** the presets icon shows on Setup, Transform, Display and Mesh and is hidden on Log

#### Scenario: Older presets
- **WHEN** the browser holds presets saved before presets moved to the workspace, including older per-tab presets
- **THEN** they are added to the workspace presets once, with a numbered suffix for a name that already exists, and removed from browser storage

#### Scenario: Another browser
- **WHEN** the person opens Hands for the same workspace in another browser
- **THEN** the same presets and the same selected preset appear

### Requirement: Presets menu contents

The presets menu SHALL list Default first and then the saved presets, with a check on the selected preset, then Add preset below a line, then Reset to defaults below another line. A saved preset SHALL offer Rename, Duplicate and Delete on right-click; Default SHALL offer only Duplicate.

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

### Requirement: Grouped adjustment controls and explicit Apply

Hands SHALL provide the Transform and Display tabs in the side panel. Presets and Reset to defaults SHALL live in the shared presets menu in the tab bar rather than in each tab. Finished edits, slider drags and resets SHALL save automatically into the selected preset, without Apply.

#### Scenario: Reset one group
- **WHEN** the user chooses Reset to defaults in the presets menu
- **THEN** geometry returns to defaults (offset zero, size one) and saves immediately; selected source and provider calibration remain unchanged

#### Scenario: Appearance reset
- **WHEN** the user chooses Reset to defaults in the presets menu
- **THEN** default standard drawing saves immediately together with geometry, while the source remains unchanged

#### Scenario: Drag without Apply
- **WHEN** the user drags a slider or previews a color
- **THEN** values apply while dragging, with at most one save in flight that always ends on the latest value, without Apply

#### Scenario: Committed field and switch
- **WHEN** the person commits a number field or toggles a switch
- **THEN** that finished change saves and delivers once, retaining validation and exact untouched linear colors

#### Scenario: Choosing a preset
- **WHEN** the person chooses a preset and then changes a value
- **THEN** the change is saved into that preset, which stays checked, and no other preset changes

#### Scenario: Selection changes during a save
- **WHEN** another preset is selected while a save is in flight
- **THEN** that save completes against the preset it started with

## ADDED Requirements

### Requirement: Permanent Default preset

Hands SHALL always have a preset named Default that holds the workspace's existing global skeleton provider, Transform, Display and Mesh values. Default SHALL be editable and SHALL NOT be renamed or deleted. Introducing presets SHALL NOT rewrite or move those existing values.

#### Scenario: Existing workspace
- **WHEN** a workspace with saved Hands values is opened after this change
- **THEN** Default is selected and shows exactly those values, and no file is rewritten by opening the page

#### Scenario: Default cannot be removed
- **WHEN** a rename or delete is requested for Default
- **THEN** it is refused and Default is unchanged

### Requirement: Revision-safe workspace preset store

Named presets SHALL be stored in the selected workspace with a stable identifier per preset, bounded size, validated values and revision-checked atomic saves. An invalid store SHALL be reported and SHALL NOT be reset or overwritten automatically. Each preset SHALL hold its own skeleton provider choice; a preset without one SHALL follow the existing initial-default rule. Provider calibration SHALL NOT be part of a preset.

#### Scenario: Rename keeps references
- **WHEN** a preset that apps use is renamed
- **THEN** those apps still resolve to it

#### Scenario: Two presets with different providers
- **WHEN** the person chooses another skeleton provider on Setup while a preset is selected
- **THEN** only that preset's provider changes and calibration of either provider is untouched

#### Scenario: Stale save
- **WHEN** a preset change is sent with a revision older than the stored one
- **THEN** it is refused as a conflict without overwriting the newer data

#### Scenario: Invalid store
- **WHEN** the preset store cannot be parsed or validated
- **THEN** Hands reports it, Default remains usable, and the file is left as it is

### Requirement: Preset edits reach only runs started with that preset

A running app SHALL keep the preset values it loaded at start. A saved edit to a preset SHALL be delivered live only to a run that started with that same preset. Deleting or renaming a preset SHALL NOT change a running app.

#### Scenario: Editing the running app's preset
- **WHEN** an app runs with a preset and the person edits that preset on the Hands page
- **THEN** the change is saved and delivered to the running app

#### Scenario: Editing another preset
- **WHEN** an app runs with one preset and the person edits a different preset
- **THEN** the change is saved without any delivery to the running app, and status does not claim live application

#### Scenario: Deleting the running app's preset
- **WHEN** the preset a running app started with is deleted
- **THEN** the app keeps running with the values it loaded and later preset edits do not reach it
