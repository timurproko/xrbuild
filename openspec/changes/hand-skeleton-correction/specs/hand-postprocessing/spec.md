## MODIFIED Requirements

### Requirement: Mesh-only processing never changes input

The mesh plugin SHALL receive copies of the effective final sampled canonical skeleton after optional correction, user adjustment and the active SDK sampling policy. It SHALL return only optional mesh geometry, never replacement joints or gestures. Dispatch, readiness and results SHALL never block or alter skeleton delivery, gestures, pointer or interaction. Mesh None SHALL start no mesh processor and preserve the chosen skeleton pipeline bit-identically.

#### Scenario: Slow or healthy mesh plugin
- **WHEN** the same hand fixtures and correction mode run with mesh None, healthy or delayed mesh processing
- **THEN** skeleton values and gesture/interaction traces are identical

#### Scenario: Corrected mesh target
- **WHEN** correction is active and a legacy mesh processor receives a dispatched pose
- **THEN** it receives the corrected final panel-metre joints through its existing negotiated protocol without gaining permission to change SDK joints

### Requirement: Mesh selection per hand preset

Each hand preset SHALL carry its own mesh selection, on/off state and schema-versioned per-plugin settings, validated like the global selection; Default's SHALL be the global Hands profile's. A managed desktop run SHALL use its launch preset's mesh. Browser previews and published web builds SHALL remain mesh-free; hosted offline Hand packages SHALL freeze checked selected mesh runtime and supervisor. These exclusions SHALL NOT prohibit portable skeleton correction.

#### Scenario: Two presets with different layers
- **WHEN** one preset selects a mesh plugin and another selects None
- **THEN** editing either on the Hands page leaves the other's selection and settings unchanged

#### Scenario: Run with a preset's layer
- **WHEN** a managed desktop app starts with a preset that selects an available mesh plugin
- **THEN** that plugin and that preset's settings are used for the run

#### Scenario: Package with a mesh preset
- **WHEN** a hosted Hand app whose preset selects an available mesh plugin is packaged
- **THEN** the package freezes the checked redistributable layer/runtime and supervisor without author paths or panel dependency

#### Scenario: Publication with a mesh preset
- **WHEN** an app whose preset selects a mesh plugin is previewed or published as a web build
- **THEN** the operation proceeds without mesh processing or mesh runtime files, independently of portable correction selection

## ADDED Requirements

### Requirement: Separate passive correction declaration

Skeleton correction plugins SHALL declare a versioned module entry and bounded settings independently of skeleton providers and mesh sidecars. Discovery SHALL be metadata-only, use stable owner-qualified identities and reject unsafe contained paths or conflicting ownership without execution, installation or state creation. No declaration SHALL imply automatic selection or acquisition.

#### Scenario: Installed correction module
- **WHEN** Hands discovers a plugin declaring correction and mesh entries
- **THEN** each role is independently selectable without importing code, starting a process or acquiring a device

#### Scenario: Invalid owner or path
- **WHEN** a correction entry is disabled, ambiguous, missing, linked, traversing or outside its checked plugin closure
- **THEN** it remains identifiable but unavailable, without substituting another owner/module

### Requirement: Correction selection per preset

Each preset SHALL store None or one correction plugin, an on/off state and schema-versioned retained settings separately from mesh. Absent correction SHALL mean off. Revision-safe atomic saves SHALL preserve unrelated fields and other presets. Compatible runs SHALL acknowledge only their own preset/run/configuration at a frame boundary; unsupported consumers SHALL NOT claim correction applied.

#### Scenario: Quiet finished edit
- **WHEN** the person completes a correction setting or toggles its standard layer switch
- **THEN** the existing finished-edit autosave pattern persists it without an extra Apply, Save, Reload or success message

#### Scenario: Another preset or old acknowledgement
- **WHEN** a preset other than the running preset is edited, or a retired generation acknowledges late
- **THEN** saved preferences remain distinct from active state and the current run is not labelled applied by that acknowledgement

#### Scenario: Missing selected module
- **WHEN** a saved module is unavailable or a consumer lacks correction support
- **THEN** selection/settings remain saved, current raw skeleton processing continues with a compact reason or existing relaunch guidance, and no replacement module starts

### Requirement: Current-capture correction contract

Correction SHALL accept an immutable raw capture with joint scores, evidence and identity/clock tokens and return exactly matching hand identities, counts and 21 finite joints with per-joint provenance. It SHALL preserve wrist, source clocks, scores and native evidence. Invalid, stale or mismatched output SHALL NOT enter input. Inference SHALL NOT create measurement support or make a rejected hand admissible.

#### Scenario: Wrong source result
- **WHEN** returned output changes identity, count, handedness, wrist, generation or source sequence
- **THEN** the entire corrected frame is discarded and the current raw frame follows the failure-bypass policy

#### Scenario: Inferred and held output
- **WHEN** missing evidence is filled with constrained inference or a prior-supported position
- **THEN** every affected joint names its provenance, held support refers to its original capture, and acquisition scores/support/time remain unchanged

### Requirement: Synchronous trusted correction failure policy

Version-one correction SHALL run synchronously without a frame queue. A returned over-budget result, throw or malformed response SHALL latch failed-bypass using current raw input, never an old corrected pose. Retry SHALL require an explicit retry, new configuration or run. The documented allowance SHALL be soft: same-thread hung code cannot be preempted, and the system SHALL NOT claim hard timeout containment.

#### Scenario: Returned overrun
- **WHEN** a callback returns after the core-owned 2 ms processing-and-validation allowance
- **THEN** its result is discarded, the instance is retired, current raw input resumes safely and later frames do not invoke that failed instance

#### Scenario: Synchronous hang
- **WHEN** a trusted module does not return
- **THEN** the contract makes no false claim that an event-loop timer or cancellation signal can interrupt it

#### Scenario: Preparation fails
- **WHEN** a selected module is missing, fails preparation or completes after its preparation generation retired
- **THEN** raw input remains the bypass path and a late completion cannot activate retired correction

### Requirement: Checked portable correction module delivery

Only the selected checked correction module closure and validated configuration SHALL enter run/build snapshots. Paths and imports SHALL be contained and portable, without ambient or remote code loading. Hosted packages and supported browser outputs SHALL freeze redistributable code/version/hash/settings without author paths, credentials or panel dependence. Old consumers SHALL bypass honestly rather than acknowledge unsupported correction.

#### Scenario: Offline corrected app
- **WHEN** a corrected app is packaged and its workspace preset later changes
- **THEN** it uses its checked embedded module/configuration snapshot and never loads code from the author's workspace

#### Scenario: Nonportable or unlicensed closure
- **WHEN** a build promising correction cannot resolve a checked redistributable module dependency closure
- **THEN** the build fails before output without downloading, exporting private source or silently dropping correction

#### Scenario: Supported browser source
- **WHEN** a supported browser joint provider is explicitly selected with a portable correction module
- **THEN** it uses the same correction contract without enabling a native source, mesh sidecar or Hand-disabled input

### Requirement: Correction-independent mesh policy

Correction selection SHALL NOT change a consumer's mesh source-age, residual or carry policy. Correction mode/configuration retirement SHALL clear all geometry associated with that retired pose generation. Correction SHALL NOT relax validity to conceal delay or articulation error; production mesh-policy reconciliation SHALL remain a separately approved behavior change.

#### Scenario: Off and on in one consumer
- **WHEN** correction is toggled with the same mesh plugin in a consumer
- **THEN** that consumer keeps its existing age/residual/carry settings and retires old-mode geometry before admitting new-mode input

#### Scenario: Cross-consumer fixture
- **WHEN** isolated tests compare consumers under common 100 ms age, 10 mm residual and no-carry limits
- **THEN** those explicit fixture limits do not silently replace production consumer defaults
