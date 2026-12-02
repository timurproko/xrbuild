## MODIFIED Requirements

### Requirement: Mesh selection per hand preset

Each hand preset SHALL carry its own mesh selection, on/off state and schema-versioned per-plugin settings, validated like the global selection; Default's SHALL be the global Hands profile's. Managed desktop runs SHALL use their starting preset. Embedded hosted packages SHALL freeze that preset's declared verified mesh closure and supported CPU execution. Browser previews and published web builds SHALL remain skeleton-only for mesh.

#### Scenario: Two presets with different layers
- **WHEN** one preset selects a mesh plugin and another selects None
- **THEN** editing either on the Hands page leaves the other's selection and settings unchanged

#### Scenario: Run with a preset's layer
- **WHEN** a managed desktop app starts with a preset that selects an available mesh plugin
- **THEN** that plugin and that preset's settings are used for the run

#### Scenario: Package with a mesh preset
- **WHEN** an app whose preset selects an enabled mesh plugin is packaged as an embedded Desktop or station app
- **THEN** the pipeline resolves its complete declared runtime, service and notice closure for supported CPU execution without changing preset settings
- **AND** unavailable prerequisites block Build instead of silently producing a skeleton-only package

#### Scenario: Publish with a mesh preset
- **WHEN** an app whose preset selects a mesh plugin is published as a web build
- **THEN** the operation proceeds without mesh processing or mesh runtime files and does not erase the saved selection

#### Scenario: No Hand or mesh off
- **WHEN** the app does not use Hand or the resolved preset selects None or disables mesh
- **THEN** no mesh runtime or mesh supervisor is resolved for delivery

### Requirement: Excluded contexts remain skeleton-only

Browser previews, published web builds and unmanaged launches without verified portable metadata SHALL NOT use the optional mesh sidecar. Embedded hosted packages SHALL include the committed declared mesh selection/runtime/supervisor with package-relative paths. Embed-off Hand builds with enabled mesh SHALL be refused. Credentials and machine-local paths SHALL NOT enter portable output, and excluded operations SHALL NOT erase saved mesh choices.

#### Scenario: Publication with a saved mesh selection
- **WHEN** a Hand app is previewed or published as a web build with a mesh plugin selected globally
- **THEN** the existing operation proceeds without mesh processing or mesh runtime credentials

#### Scenario: Package with a saved mesh selection
- **WHEN** a Hand app is packaged with a mesh layer selected and Embed on
- **THEN** the pipeline requires its declared runtime and supervisor so the verified package can run without the author's workspace

#### Scenario: Embed off with an enabled mesh
- **WHEN** a Hand app requests a package with Embed off and an enabled selected mesh
- **THEN** Build fails before expensive runtime staging with guidance to enable Embed or explicitly select mesh None/off
- **AND** no unused mesh closure or remote-page mesh credential capability is produced

#### Scenario: Embed off without mesh
- **WHEN** a package requests Embed off with mesh None or disabled
- **THEN** the existing published-address precondition remains and output does not claim an offline app guarantee

### Requirement: Correction distribution remains explicitly deferred

This live integration SHALL NOT serialize corrected frames, change raw recording bytes or activate correction implicitly in retained replay. Correction package/export/publication snapshots SHALL remain unsupported until separately delivered. Hand packaging and native export with enabled correction SHALL fail with guidance to choose Off. Portable output SHALL NOT contain live correction descriptors, author paths or credentials or claim correction active.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed
- **THEN** raw samples retain their existing format and replay stays correction-off rather than adopting the live preset

#### Scenario: Build with a live correction selected
- **WHEN** a Hand app is packaged or natively exported with an enabled correction selected
- **THEN** Build names the correction and unsupported portable snapshot and asks for an explicit correction-Off preset instead of silently exporting uncorrected behavior

#### Scenario: Publication with a live correction selected
- **WHEN** a Hand app is published with an enabled live correction selected
- **THEN** web publication retains existing correction-off output without a live module handle or correction claim

#### Scenario: Correction disabled
- **WHEN** a Hand package or native export uses correction Off or a disabled correction choice
- **THEN** ordinary frozen skeleton profile processing remains supported and no correction module or live descriptor is included

## ADDED Requirements

### Requirement: Build-only packageability feedback

Build SHALL disable its action and show the shared pipeline reason in its tooltip for an unbuildable Hand preset. Non-CPU mesh guidance SHALL ask to change the preset's mesh to CPU or choose another preset. The existing Hands preset status pill SHALL remain unchanged, with no new pill/state/label. Run and Publish SHALL NOT consult packageability policy.

#### Scenario: Unsupported mesh mode
- **WHEN** Build displays a preset whose mesh is not set to a declared CPU value
- **THEN** Build is disabled with the same CPU-guidance tooltip as the authoritative pipeline error, while the existing preset pill behaves unchanged

#### Scenario: Provisional refusals
- **WHEN** enabled correction or Embed off with an enabled mesh makes a Hand package unbuildable
- **THEN** only Build's action is disabled with that isolated refusal's own message, with no new status label

#### Scenario: Support pending or changed
- **WHEN** package support is unknown, its read fails, or the preset/Embed choice changes
- **THEN** Build stays disabled until the current support answer permits it and its tooltip explains the current reason

#### Scenario: Run and Publish
- **WHEN** a non-CPU preset is used for Run or Publish
- **THEN** existing action/readiness behavior remains unchanged by packageability checks
