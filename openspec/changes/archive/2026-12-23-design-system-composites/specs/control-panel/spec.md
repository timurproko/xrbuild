## ADDED Requirements

### Requirement: Composites build on the primitives

The panel's dialogs, progress dialogs, setting fields, menus, search field, empty states and name editor SHALL be drawn by the composites in `ui/react/composites/`, which import only their own files, the design-system primitives, React and the shared menu, icon and Autoclose scripts. Composites keep the panel's existing DOM ids, classes and data attributes.

#### Scenario: A composite imports a store
- **WHEN** a file in `ui/react/composites/` imports a store, feature, controller or page module
- **THEN** the composites boundary test fails naming the file, line and target

### Requirement: Progress dialogs share one button order and one Autoclose setting

The Rebuild and Update dialog and the job progress dialog SHALL order their buttons Cancel, Retry, Restart, Close and SHALL keep Autoclose on finish in `panel.progressAutoclose`. A value held only under `panel.rebuildAutoclose` SHALL be copied to `panel.progressAutoclose` once and the old key removed; a value already under `panel.progressAutoclose` is kept.

#### Scenario: A person who turned Autoclose on for Rebuild
- **WHEN** only `panel.rebuildAutoclose` is `1` and a progress dialog opens
- **THEN** Autoclose is on, `panel.progressAutoclose` is `1` and `panel.rebuildAutoclose` is gone

### Requirement: A boolean setting is an On/Off switch

A declared boolean setting SHALL draw as a switch that names On and Off, in the plugin settings, the Hands post-processing form and the App and library cards.

#### Scenario: Open a plugin boolean setting
- **WHEN** a plugin declares a boolean setting
- **THEN** the Plugins and Settings pages draw a switch with On and Off, not a bare checkbox

### Requirement: One name editor

The Apps sidebar and `mountNameEditor()` SHALL draw the same name editor, with Apply before Cancel, and `mountNameEditor()` SHALL keep its options and return `{ input, apply, cancel, dispose }`.

#### Scenario: A preset menu renames a preset
- **WHEN** a preset menu mounts a name editor
- **THEN** it draws the shared editor and commits or cancels through its callbacks

### Requirement: The design gallery shows every composite state

The Design gallery SHALL include a Composites case with dialog shells, status headers, each progress dialog state, each setting field kind on both surfaces, menus, the popover, search, empty states and the name editor.

#### Scenario: Open the composites
- **WHEN** the person opens the Composites case in `/design`
- **THEN** each state is drawn by the composites
