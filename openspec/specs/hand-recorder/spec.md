# hand-recorder Specification

## Purpose

Provides a private local hand-recording library and standard settings through an embedded plugin, with compact unavailable-capability controls in the existing panel header and console.

## Requirements

### Requirement: Embedded recorder ownership

The recorder SHALL be a core-owned embedded plugin owning library UI, codecs and bounded storage writing/recovery. It SHALL reach core only through published plugin contracts. Core SHALL supply neutral hosting, not recorder-specific codecs or library services. This storage slice SHALL NOT enable production capture controls, native observation or playback backends.

#### Scenario: Plugin not selected or disabled
- **WHEN** the recorder plugin is unavailable or disabled
- **THEN** its contributions are absent, acquisition continues unchanged and existing recordings remain untouched

#### Scenario: Foundation installed without source integration
- **WHEN** the multi-track storage foundation is present but no production capture lifecycle is delivered
- **THEN** Record remains unavailable and storage helpers alone cannot start acquisition or inject input

### Requirement: Honest staged recording controls

The plugin SHALL show a round disabled grey Record icon immediately after Pause while raw capture is unavailable. It SHALL NOT infer support from run flags, start a provider, issue capture commands or fabricate Recording/Saving/current-max progress. Native publication observation and capture behavior SHALL belong to separate changes.

#### Scenario: Existing live target without capture support
- **WHEN** a managed app or Hands session runs but no compatible recording backend is delivered
- **THEN** Record remains unavailable with guidance and no recording or synthetic source starts

### Requirement: Standard duration configuration

The recorder SHALL expose Max clip duration (seconds) through normal plugin Settings, default 120 with integer bounds 5–600 and step 1. Configuration SHALL use existing revision-safe persistence and busy rules, not a custom settings page or hand preset field. A fractional effective value SHALL report guidance rather than become a usable limit.

#### Scenario: Explicit settings save
- **WHEN** the person saves a valid duration with the current configuration revision
- **THEN** subsequent reads return that value and stale saves cannot overwrite a newer revision

#### Scenario: Invalid effective duration
- **WHEN** the recorder receives a fractional effective duration
- **THEN** it refuses that value with integer-range guidance rather than silently clamping it

### Requirement: Readable raw format validation

The plugin SHALL retain readable v2 hand JSON validation and add typed v3 container validation. Hand data SHALL preserve panel-metre provider-published coordinates, source/session/epoch, original clocks, native signals/confidences and capabilities without playback-setting authority. Observation sequence SHALL remain distinct from frame sequence. Storage support alone SHALL NOT claim production capture exists.

#### Scenario: Precision and empty publications
- **WHEN** validation and serialization process native fields, repeated poses or zero-hand publications
- **THEN** finite numeric values including signed zero and original evidence round-trip without invented gestures or discarded observations

#### Scenario: Invalid raw document
- **WHEN** a document contains unsupported provenance, malformed/nonfinite frame values or out-of-order observations
- **THEN** validation refuses it rather than relabelling it as valid raw data

#### Scenario: Multiple input kinds
- **WHEN** a v3 clip carries separate hand, mouse and keyboard tracks
- **THEN** the hand payload retains its v2 codec and all tracks share the validated active timeline without changing old v2 files

### Requirement: Resolved-home bounded library

The library SHALL use only the server-resolved integration home's recordings directory. Raw UUID JSON SHALL remain immutable while separate metadata owns name and In/Out. Inventory SHALL read bounded metadata, not all raw clips, and SHALL NOT create, promote, migrate or delete files merely through discovery. Project and model-runtime roots SHALL NOT relocate the library.

#### Scenario: Separate project and runtime roots
- **WHEN** the panel uses an isolated integration home and different project or model-runtime directories
- **THEN** library operations affect only the integration home's recordings child without copy-back

#### Scenario: Passive discovery
- **WHEN** the person opens Recordings or Settings before any explicit mutation
- **THEN** no recording directory, config file, device or take is created by that discovery

#### Scenario: Partial files present
- **WHEN** incomplete or deleting artifacts exist in recording storage
- **THEN** discovery does not claim them as completed recordings or silently delete/promote them

### Requirement: Contained revisioned library operations

Library read/rename/range/delete operations SHALL require authenticated same-origin access, UUID-only identities, contained ordinary paths, single-linked regular files, bounded input and metadata revisions. Stale or invalid operations SHALL leave recordings and unrelated data unchanged. A file actively in use SHALL be protected against mutation until its operation ends.

#### Scenario: Malformed path, linked file or stale revision
- **WHEN** an operation supplies an arbitrary path, linked storage, invalid ID or stale revision
- **THEN** it is refused without modifying recordings or unrelated data

#### Scenario: Independent clients edit one item
- **WHEN** another client changes metadata after the first client's read
- **THEN** the first client's stale edit conflicts instead of silently overwriting the newer value

### Requirement: Flat single-selection Recordings console

Recordings SHALL be a tab beside Jobs, Logs and Debug in the existing console with a status-bar opener. Its empty state SHALL be exactly No recordings yet. Each flat row SHALL contain only an inline-editable name and time range. Selection SHALL be singular, with no row disclosure, details, status chips or per-row action cluster.

#### Scenario: Modified or keyboard selection
- **WHEN** the person selects another recording with modifiers or the keyboard
- **THEN** only that item is selected and becomes the single transport target

#### Scenario: Empty library
- **WHEN** no saved recordings exist
- **THEN** the drawer body shows only the standard centered plain No recordings yet. note, with no transport strip

### Requirement: Existing inline rename behavior

Recording names SHALL use the actual shared Apps name editor: selected text, internal apply/cancel controls, Enter/apply commit, Escape cancel and focus-leaving commit. Names SHALL be trimmed and limited to 100 characters; blank input SHALL keep the existing name. Rename SHALL preserve raw identity and unrelated metadata.

#### Scenario: Cancel or blank rename
- **WHEN** the person cancels with Escape or submits a blank name
- **THEN** the existing display name and raw clip remain unchanged

#### Scenario: Rename loses focus
- **WHEN** a nonempty changed name leaves the editor by ordinary focus movement
- **THEN** the revision-safe name change commits once, while clicking cancel cancels instead

### Requirement: Named selected-recording deletion

The toolbar Delete action SHALL have tooltip Delete and an accessible name identifying the selected recording, remain disabled when empty, and target only the selected recording after standard confirmation with title Delete recording?, its name as muted description and Cancel / Delete. Cancel SHALL preserve it. Confirmation SHALL recheck identity/revision and refuse an actively used file; other recordings SHALL remain unchanged.

#### Scenario: Confirm one deletion
- **WHEN** the person confirms Delete for a selected recording
- **THEN** only that recording and its metadata are removed and its selection clears

#### Scenario: Selection or revision changes
- **WHEN** selection changes or metadata becomes stale while confirmation is open
- **THEN** the operation cannot delete a newly selected recording or silently overwrite newer state

### Requirement: One fixed range transport

Only a nonempty library SHALL have one transport fixed below its toolbar with unavailable Play/Stop, position, In/Out and time. Play/Stop SHALL have visible accessible labels and no native/custom tooltips in any state. Ordered range edits SHALL persist non-destructively within duration. Only the list SHALL scroll. Capture feedback remains a separate change.

#### Scenario: Range changes
- **WHEN** the person adjusts In or Out to a valid ordered range
- **THEN** it persists without rewriting raw samples

#### Scenario: Long list scrolls
- **WHEN** list content exceeds the resized drawer height
- **THEN** toolbar and transport remain visible while only the body scrolls

### Requirement: Honest staged playback availability

Play and Stop SHALL remain unavailable in this delivery without tooltip or substitute visible explanation. Hands playback and managed-app playback SHALL be separate changes. No separate player, viewport changes, layer chooser, automatic hardware acquisition or recorded-profile application SHALL stand in for missing current-target recorded input.

#### Scenario: Selected saved item
- **WHEN** a clip is selected but no recorded-input adapter exists
- **THEN** range editing works but Play cannot claim to feed a target or show Playing

### Requirement: Local privacy and retained compatibility

Motion recordings SHALL remain local user data, never automatically uploaded, copied into packages/source exports or placed in product sources. Existing raw, pose and media readers/files SHALL remain intact without automatic conversion or migration. The retained v1 recorder's frozen-profile replay SHALL not become a new current-target playback implementation.

#### Scenario: Existing legacy library or packaged app
- **WHEN** the plugin is installed or an app is built/exported
- **THEN** existing files stay unchanged and private motion data is not included in output
