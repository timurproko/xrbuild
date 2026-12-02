## ADDED Requirements

### Requirement: Resolve prerequisites from actual app use

Build SHALL freeze actual input methods, effective provider, resolved hand preset/profile, mesh/correction choices/settings, Embed and target context once. It SHALL resolve selected transitive prerequisites from bounded versioned plugin declarations before staging, without modifying presets, installing dependencies or substituting providers.

#### Scenario: Full selected CPU hand closure
- **WHEN** a hosted Hand app selects a supported CPU mesh with either Embed value
- **THEN** resolution includes its provider, required models/config/calibration/libraries, distributable CPU mesh runtime, supervisor and notices through declared edges

#### Scenario: Correction omission is explicit
- **WHEN** a Hand package or native export has enabled correction
- **THEN** Build proceeds without correction and reports its identity and omission, without an active correction claim or altered preset

#### Scenario: No Hand input
- **WHEN** an app uses no Hand input but its unused preset selects a mesh
- **THEN** no hand provider/model/correction/mesh/supervisor is included or prepared

#### Scenario: Mesh None or disabled
- **WHEN** a Hand app selects None or disables mesh
- **THEN** skeleton provider prerequisites remain but no mesh runtime/models/service/supervisor enters the closure

#### Scenario: Invalid dependency graph
- **WHEN** declarations contain cycles, conflicting/unknown owners, unsupported versions or excessive bounds
- **THEN** Build fails naming the prerequisite and reason before target entry

#### Scenario: Multiple providers share one catalog owner
- **WHEN** selected providers share a consistent plugin owner but have independent effective settings
- **THEN** its graph resolves once using the union of complete matching setting snapshots, preserving provider configurations and staging destinations without merging settings

#### Scenario: Inconsistent owner records
- **WHEN** repeated owner records disagree on source/dependency/bin/user roots or repeated consumer settings
- **THEN** Build refuses the conflict even without a delivery graph

#### Scenario: Snapshot changes
- **WHEN** declarations, pins, payload membership or bytes change after resolution
- **THEN** Build refuses the snapshot without adopting newer preset/settings or changing published output

### Requirement: Every selected distributed prerequisite is checked

Each selected distributed prerequisite SHALL be present, prepared, integrity-verified, explicitly approved for its declared distribution and portable before target entry. Notices and external destination requirements SHALL be independent declarations. Missing or unsupported requirements SHALL produce actionable named failures, not successful incomplete packages.

#### Scenario: Missing provider prerequisite
- **WHEN** a selected provider model/config/calibration/library is missing although its DLL exists
- **THEN** Build names owner, prerequisite, dependent feature and recovery and does not enter the target

#### Scenario: Notice or approval missing
- **WHEN** a selected runtime lacks a required notice or distribution approval
- **THEN** Build refuses instead of treating a verified receipt as legal permission

#### Scenario: External physical requirement
- **WHEN** a provider declares destination camera/driver/accelerator requirements
- **THEN** Build reports their checks/guidance as external, not as certified by the build machine

### Requirement: CPU-only mesh packageability is plugin-declared

A versioned generic plugin policy SHALL attest fixed CPU execution or identify schema-valid execution-setting values that run on CPU. Build SHALL refuse unsupported values or missing policy without changing settings. Only the declared CPU runtime SHALL be resolved; no additional execution generation, settings projection, target execution-mode probe or execution fallback SHALL be introduced.

#### Scenario: Supported CPU value
- **WHEN** a preset's validated setting matches its plugin's declared CPU packageability values
- **THEN** only the CPU runtime and its prerequisites are resolved and preset bytes/revision remain unchanged

#### Scenario: Non-CPU setting
- **WHEN** a preset's mesh setting is not among declared CPU values
- **THEN** Build refuses with the shared message explaining CPU is required and asking to change the preset's mesh to CPU or choose another preset

#### Scenario: Unknown mode policy
- **WHEN** a selected mesh lacks valid CPU package support
- **THEN** Build refuses with plugin-update/other-preset guidance rather than guessing from installed files

#### Scenario: Package launch mapping
- **WHEN** a plugin declares a portable package launch
- **THEN** program/cwd/arguments must be contained and refer only to inventoried paths, without ambient executables or author paths

#### Scenario: Explicit launch operands
- **WHEN** package arguments reference files or directories, positionally or through flag values
- **THEN** explicit typed operands must match the shipped inventory relative to packaged cwd, while literal switches/scalars remain separate

#### Scenario: Launch escape or non-member
- **WHEN** explicit or implicit package arguments contain Windows/POSIX traversal, rooted/UNC/drive-relative paths, or file/directory operands absent from the shipped inventory
- **THEN** Build refuses before staging or target entry even if the author's runtime contains the referenced file

### Requirement: Verified runtime operational names

Only exact files backed by resolver-verified prepared-generation provenance and explicit distribution approval SHALL bypass required operational source/header/library/test/build/config filename bans. Proof SHALL bind receipt, owner/generation, declaration, membership, hashes and destination mapping; ordinary source/dependency entries SHALL keep full restrictions.

#### Scenario: Runtime operational files
- **WHEN** checked required runtime headers/libraries/config/test folders have approved notice coverage
- **THEN** operational names do not block staging and hashes remain checked through delivery

#### Scenario: Runtime label without proof
- **WHEN** legacy runtime resolution points at source without a complete checked receipt
- **THEN** a runtime label or destination prefix grants no exception

#### Scenario: Proof laundering
- **WHEN** source/dependency files claim a runtime proof or verified bytes change during copying
- **THEN** Build refuses instead of carrying the privilege onto replacement bytes

### Requirement: Runtime exceptions never bypass safety

Runtime exceptions SHALL NOT admit dot-files/directories, credentials, keys/certificates/keystores, author receipts, unsafe/reserved paths, links, duplicate destinations, author paths or non-app markers. Both containment directions, exact membership and hashes SHALL remain blocking. No plugin flag or receipt SHALL waive content leak checks.

#### Scenario: Sensitive runtime names
- **WHEN** a selected runtime file has a dot/credential/key/certificate/keystore name
- **THEN** Build refuses despite a valid receipt and approval

#### Scenario: Unsafe or changed runtime
- **WHEN** a source/destination traverses containment, uses links/reserved names/collisions or contains an author path/marker
- **THEN** Build names the file/reason and preserves output

#### Scenario: Author receipt
- **WHEN** a prepared runtime is packaged
- **THEN** the author receipt is verification input only and never portable payload

#### Scenario: Existing hidden app-source payload
- **WHEN** an app-source dependency has a supported hidden entry outside native runtime payloads
- **THEN** scoped runtime rules do not remove existing source-export support

### Requirement: Explain decisions and measured sizes

Build SHALL report included/excluded/blocked/external prerequisite reasons, generation/digest, counts and measured included bytes with deduplicated totals. Unvisited excluded inventory sizes SHALL be unknown, not invented; shipped bytes SHALL be zero. Portable summaries SHALL omit author paths, receipts and secrets and distinguish measured stage/archive/install/peak values from unavailable measurements.

#### Scenario: CPU closure summary
- **WHEN** a supported hand closure resolves
- **THEN** output identifies provider/CPU runtime/notices contributions and excludes unrelated runtimes with reasons

#### Scenario: Excluded storage
- **WHEN** a feature is not used
- **THEN** output explains zero shipped bytes without scanning unrelated installations or inventing inventory size

#### Scenario: Phase measurements
- **WHEN** stage or target phases finish
- **THEN** reporting labels actually measured logical/archive bytes and timings separately from unavailable install/peak measurements
