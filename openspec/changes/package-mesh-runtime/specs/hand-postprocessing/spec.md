## MODIFIED Requirements

### Requirement: Mesh selection per hand preset

Each hand preset SHALL carry its own mesh selection, on/off state and schema-versioned per-plugin settings, validated like the global selection; Default's SHALL be the global Hands profile's. A managed desktop run SHALL use the mesh selection of the preset it started with. A Desktop or Station package SHALL include the preset's mesh runtime. Browser previews and published web builds stay skeleton-only whatever the preset selects.

#### Scenario: Two presets with different layers
- **WHEN** one preset selects a mesh plugin and another selects None
- **THEN** editing either on the Hands page leaves the other's selection and settings unchanged

#### Scenario: Run with a preset's layer
- **WHEN** a managed desktop app starts with a preset that selects an available mesh plugin
- **THEN** that plugin and that preset's settings are used for the run

#### Scenario: Package with a mesh preset
- **WHEN** an app whose preset selects a mesh plugin is packaged for Desktop or Station
- **THEN** the package contains that layer's CPU runtime, service code and notices and runs the mesh without the author's workspace

#### Scenario: Publish with a mesh preset
- **WHEN** an app whose preset selects a mesh plugin is published as a web build
- **THEN** the operation proceeds without mesh processing or mesh runtime files
