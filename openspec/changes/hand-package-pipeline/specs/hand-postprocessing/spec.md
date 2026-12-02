## MODIFIED Requirements

### Requirement: Mesh selection per hand preset

Each hand preset SHALL carry its own mesh selection, on/off state and schema-versioned per-plugin settings, validated like the global selection; Default's SHALL be the global Hands profile's. Managed desktop runs SHALL use their starting preset. Hosted packages SHALL freeze that preset's declared verified CPU mesh closure independently of Embed. Browser previews and published web builds SHALL remain skeleton-only for mesh.

#### Scenario: Two presets with different layers
- **WHEN** one preset selects a mesh plugin and another selects None
- **THEN** editing either on the Hands page leaves the other's selection and settings unchanged

#### Scenario: Run with a preset's layer
- **WHEN** a managed desktop app starts with a preset that selects an available mesh plugin
- **THEN** that plugin and that preset's settings are used for the run

#### Scenario: Package with a mesh preset
- **WHEN** an app whose preset selects an enabled mesh plugin is packaged as a Desktop or station app with either Embed value
- **THEN** the pipeline resolves its complete declared runtime, service and notice closure for supported CPU execution without changing preset settings
- **AND** unavailable distributed prerequisites block Build instead of silently omitting payloads; optional first-run user-supplied data is a separate later contract

#### Scenario: Publish with a mesh preset
- **WHEN** an app whose preset selects a mesh plugin is published as a web build
- **THEN** the operation proceeds without mesh processing or mesh runtime files and does not erase the saved selection

#### Scenario: No Hand or mesh off
- **WHEN** the app does not use Hand or the resolved preset selects None or disables mesh
- **THEN** no mesh runtime or mesh supervisor is resolved for delivery

### Requirement: Excluded contexts remain skeleton-only

Browser previews, published web builds and unmanaged launches without verified portable metadata SHALL NOT use the optional sidecar. Hosted packages SHALL carry the selected CPU mesh runtime/supervisor and provider prerequisites with relative paths regardless of Embed. Embed SHALL choose app content only. Credentials and author paths SHALL NOT enter output. Mesh SHALL NOT block excluded operations or erase choices; Hands SHALL disclose the limitation in one line.

#### Scenario: Publication with a saved mesh selection
- **WHEN** a Hand app is previewed or published as a web build with a mesh plugin selected globally
- **THEN** the existing operation proceeds without mesh processing or mesh runtime credentials

#### Scenario: Package with a saved mesh selection
- **WHEN** a Hand app is packaged with a supported CPU mesh selected, with either Embed value
- **THEN** the pipeline requires its declared runtime and supervisor so the verified package can run without the author's workspace

#### Scenario: Embed off with an enabled mesh
- **WHEN** a Hand app requests a package with Embed off and a supported CPU mesh
- **THEN** its selected tracker and mesh closure is included exactly as for Embed on, alongside the canonical published app URL, without a mesh-specific refusal

#### Scenario: Embed off without mesh
- **WHEN** a package requests Embed off with mesh None or disabled
- **THEN** the existing published-address precondition remains and output does not claim an offline app guarantee

### Requirement: Correction distribution remains explicitly deferred

This live integration SHALL NOT serialize corrected frames, change raw recordings or activate correction implicitly in replay. Correction snapshots SHALL remain unsupported. Hand packaging/native export with enabled correction SHALL proceed without correction and report that omission through an isolated policy. Output SHALL NOT contain live correction descriptors, author paths or credentials or claim correction active.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed
- **THEN** raw samples retain their existing format and replay stays correction-off rather than adopting the live preset

#### Scenario: Build with a live correction selected
- **WHEN** a Hand app is packaged or natively exported with an enabled correction selected
- **THEN** Build proceeds without correction and its report explicitly names the omitted correction and states that the packaged app runs without it, without disabling Build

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

#### Scenario: Correction and Embed are independent of CPU support
- **WHEN** a supported CPU preset has correction enabled or the package selects Embed off
- **THEN** neither condition creates a preset refusal or disabled-Build tooltip; correction omission is reported and the ordinary publication precondition remains

#### Scenario: Support pending or changed
- **WHEN** package support is unknown, its read fails, or the preset/settings change
- **THEN** Build stays disabled until the current support answer permits it and its tooltip explains the current reason

#### Scenario: Run and Publish
- **WHEN** a non-CPU preset is used for Run or Publish
- **THEN** existing action/readiness behavior remains unchanged by packageability checks
