## ADDED Requirements

### Requirement: Plugins can declare conditional runtime fields without requiring a new core

A plugin manifest MAY declare `conditionalSettings` as a top-level list of conditional runtime fields. Current core SHALL validate and save those fields as runtime settings and place them in their ordinary controller's existing section. A legacy core that ignores the list SHALL discover the plugin without exposing or applying those fields.

#### Scenario: An older panel loads a forward-compatible declaration

- **WHEN** a legacy core reads a manifest that keeps its opt-in field only in `conditionalSettings`
- **THEN** the plugin and its ordinary settings remain discoverable without that field

#### Scenario: The current panel hides a saved opt-in without clearing it

- **GIVEN** a conditional runtime field is enabled and its controller has the matching value
- **WHEN** a person chooses a different controller value and then restores the matching value
- **THEN** the panel hides the field while it does not apply and restores it in the controller's original section, with its previously enabled value

#### Scenario: The additive list has an invalid runtime field

- **WHEN** the combined runtime settings exceed their bound, a field has no valid condition on an ordinary runtime setting, its section disagrees with that controller's section, or its key collides with another runtime or panel field
- **THEN** current core refuses the manifest with a declaration diagnostic
