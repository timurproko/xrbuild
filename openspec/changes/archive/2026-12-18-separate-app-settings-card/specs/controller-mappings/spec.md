## MODIFIED Requirements

### Requirement: Controller presets use the Settings header menu

The App card SHALL place the one controller schema selector in its controller subgroup, not beside the Run preset icon. It SHALL be clearly named for controller schemas and preserve existing schema management and locks. Controller actions and mappings SHALL NOT become Run preset data.

#### Scenario: Choose a schema from the header
- **WHEN** the person chooses Trigger only from the Controller schemas control inside App
- **THEN** the app's saved schema becomes Trigger only and both drawings reflect its bindings
- **AND** the Run preset match, the package target and the publication destination are unchanged

#### Scenario: Duplicate through the context menu
- **WHEN** the person opens the Default schema's context menu in App and chooses Duplicate
- **THEN** an editable copy is available from the same controller-specific menu with existing Rename, Duplicate and Delete behavior

#### Scenario: Collapsed settings retain access to presets
- **WHEN** Settings is compact and controllers apply
- **THEN** the schema selector remains accessible within App and opening it neither expands Settings nor switches tabs

#### Scenario: Running app locks schema changes
- **WHEN** the selected app is running and exposes controller mappings
- **THEN** schema selection and binding edits are disabled

#### Scenario: Host app has no controller presets control
- **WHEN** controller mapping settings do not apply to the current Run platform or input
- **THEN** the controller schema selector and mapping controls are absent, while App remains present

### Requirement: Each controller is a Settings section

The App card SHALL group the applicable Left and Right drawings, headings and callouts inside its controller subgroup, sharing one schema choice. There SHALL NOT be separate Left, Right or Controllers Settings tabs or extra dark heading bands.

#### Scenario: Expanded controller sections
- **WHEN** Settings is expanded on a Headset app with Controllers selected
- **THEN** App shows applicable controller sections with one drawing and its callouts per side, without repeating a title in a dark band

#### Scenario: Compact controller tabs
- **WHEN** Settings is compact on a Headset app with Controllers selected
- **THEN** both applicable drawings and the shared schema control are accessible in App below Settings without a separate Right or Left tab
