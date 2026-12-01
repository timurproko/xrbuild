# Spec Delta

## MODIFIED Requirements

### Requirement: Separate passive correction declaration

Plugins SHALL support one version-one handCorrection entry identifying a contained built JavaScript module with stable owner-qualified identity, label and settings version. Its bounded data settings SHALL allow only boolean, finite bounded number or select values with valid defaults. Optional filteringPolicy SHALL accept owns-smoothing or pre-filter; omission SHALL retain owns-smoothing compatibility. Provider, mesh execution, stage-order and bypass-policy fields SHALL NOT become correction fields.

#### Scenario: Bounded settings
- **WHEN** a declaration contains at most eight valid settings and supported bounded values
- **THEN** parsing returns validated metadata and value resolution inherits only declared defaults

#### Scenario: Invalid setting or role field
- **WHEN** metadata contains unknown fields, invalid defaults, duplicate keys or program/args/runtime/stage-order fields
- **THEN** correction parsing fails instead of interpreting the entry as a provider or mesh process

#### Scenario: Filtering policy
- **WHEN** a module declares pre-filter or owns-smoothing
- **THEN** discovery exposes that policy and activation checks it against the module's policy without making it a user tuning option

#### Scenario: Earlier declaration
- **WHEN** an existing version-one declaration omits filteringPolicy
- **THEN** it keeps the original owns-smoothing semantics and passive discovery remains nonexecuting

## ADDED Requirements

### Requirement: Independent per-preset correction choice

Each hand preset SHALL store Off by default or one correction identity, enabled state and schema-versioned per-module settings independently of mesh. Revision-safe writes SHALL preserve source, adjustments, unrelated fields and unselected settings. Missing/disabled selections SHALL remain saved without substitution. Reading or saving an idle preset SHALL NOT start a module, provider or installation.

#### Scenario: Existing workspace
- **WHEN** an existing preset has no correction choice
- **THEN** correction is Off and reading the preset does not create or rewrite state

#### Scenario: Layer disabled or replaced
- **WHEN** a correction layer is switched off or another module is chosen
- **THEN** per-module settings survive and mesh/provider choices remain unchanged

#### Scenario: Concurrent edits
- **WHEN** two editors change unrelated fields or the same correction field
- **THEN** unrelated changes are preserved and same-field conflicts require explicit recovery rather than overwriting either intention

### Requirement: Checked live correction activation

Only an explicitly selected, enabled trusted module SHALL activate through a bounded checked content-addressed closure and run-scoped same-origin artifact. Closure hashes SHALL be rechecked before activation; absolute author paths and arbitrary URLs SHALL NOT reach consumers. Import/create SHALL happen outside capture processing. Late preparation and retired descriptors SHALL NOT reactivate a consumer.

#### Scenario: Dependency changes before activation
- **WHEN** a selected module dependency no longer matches the checked closure hash
- **THEN** activation fails visibly to raw input without evaluating unchecked source or substituting another module

#### Scenario: Unselected module
- **WHEN** a module is merely discovered or another module is selected
- **THEN** the unselected module is not imported, created or invoked

#### Scenario: Late import completion
- **WHEN** a module finishes preparation after its run, preset or configuration was retired
- **THEN** it is disposed rather than becoming the active correction

### Requirement: Shared live correction delivery

Hands and compatible managed live apps SHALL use the same validated correction envelope and runtime pipeline. Edits SHALL target only consumers bound to that preset, preserve their acquisition source and apply at a frame boundary. Saved, preparing, applied and failed state SHALL remain distinct through existing configuration/status mechanisms. Older consumers SHALL receive rebuild/relaunch guidance, never false active acknowledgement.

#### Scenario: Hands and managed app use one preset
- **WHEN** both admit equivalent provider captures with the same applied correction configuration, clocks and profile
- **THEN** they produce equivalent corrected input, gestures and final sampled skeletons

#### Scenario: Different preset is edited
- **WHEN** a running app's preset differs from the edited preset
- **THEN** that run is not retargeted and status does not claim delivery to it

#### Scenario: Configuration saved before preparation
- **WHEN** a choice saves while loading is pending or fails
- **THEN** status does not claim it applied and ordinary raw skeleton input remains available

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose the existing capture-only refiner as Experimental refiner with pre-filter policy and allow another module to register without provider-specific ingress code. Off SHALL remain the default. Experimental availability SHALL NOT claim improved physical accuracy, acceptable visual quality or plugin-owned temporal behavior.

#### Scenario: First available module
- **WHEN** the person explicitly selects Experimental refiner in a compatible live consumer
- **THEN** its adapter runs through the same validated ingress as other modules, subject to the same runtime allowance and raw-bypass policy

#### Scenario: Independent corrector registration
- **WHEN** another available module registers with pre-filter policy and fixed capture lengths
- **THEN** it can be selected without rewriting source-specific transport or adding a new control

### Requirement: Correction distribution remains explicitly deferred

This live integration SHALL NOT serialize corrected frames, change raw recording bytes or activate correction implicitly in retained replay. Correction package/export/publication snapshots SHALL remain unsupported until separately delivered. Portable output SHALL NOT contain live correction descriptors, author paths or credentials, and SHALL NOT claim correction active.

#### Scenario: Existing recording or replay
- **WHEN** raw recording continues or an older recording is replayed
- **THEN** raw samples retain their existing format and replay stays correction-off rather than adopting the live preset

#### Scenario: Build with a live correction selected
- **WHEN** an app is packaged, exported or published during this slice
- **THEN** existing output behavior remains unchanged, no live module handle leaks and correction is not advertised as part of that output
