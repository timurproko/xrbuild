# Controller mapping settings delta

## ADDED Requirements

### Requirement: Controller presets use the Settings header menu

For an app with controller mapping settings, the panel SHALL place one icon-only controller presets control in the Settings card header immediately before its collapse chevron. That menu SHALL be the only schema selector. The content SHALL contain no Schema dropdown, Duplicate button or built-in read-only instructional text. Preset context menus SHALL offer Duplicate, with built-ins protected from rename and deletion.

#### Scenario: Choose a schema from the header
- **WHEN** the person opens controller settings and chooses Trigger only from the header presets icon
- **THEN** the app's saved schema becomes Trigger only and both controller drawings reflect its bindings
- **AND** no separate schema selector or Duplicate button appears in the content

#### Scenario: Duplicate through the context menu
- **WHEN** the person opens a built-in schema's context menu in the header presets menu and chooses Duplicate
- **THEN** an editable copy is created and available for selection from that menu
- **AND** the built-in remains unchanged and cannot be renamed or deleted
- **AND** the content does not show the built-in read-only instructional text

#### Scenario: Collapsed settings retain access to presets
- **WHEN** the Settings card is collapsed and the person opens its controller presets icon
- **THEN** the preset menu is available without expanding the settings content
- **AND** operating the presets control does not toggle the collapse state

#### Scenario: Running app locks schema changes
- **WHEN** the selected app is running and has controller mapping settings
- **THEN** the header controller presets control and binding edits are disabled

#### Scenario: Host app has no controller presets control
- **WHEN** the selected app has no controller mapping settings
- **THEN** the Settings card does not show a controller presets icon
