## ADDED Requirements

### Requirement: Resolve prerequisites from actual app use

Build SHALL freeze actual input methods, effective provider, resolved hand preset/profile, mesh and correction choices/settings, Embed mode and target capabilities once. It SHALL resolve selected transitive prerequisites from bounded versioned plugin declarations before staging, without modifying saved presets, installing dependencies or substituting another provider.

#### Scenario: Full selected hand closure
- **WHEN** an embedded Hand app selects an enabled mesh and correction Off
- **THEN** resolution includes its concrete provider, required models/configuration/libraries, selected mesh generations, supervisor and all required notices through declared dependency edges

#### Scenario: No Hand input
- **WHEN** an app uses no Hand input but its unused preset selects a mesh
- **THEN** no hand provider, hand model, correction, mesh runtime or mesh supervisor prerequisite is included or prepared

#### Scenario: Mesh None or disabled
- **WHEN** a Hand app selects mesh None or disables its mesh
- **THEN** its selected skeleton provider and prerequisites remain, but no mesh runtime, mesh model, mesh service, GPU overlay or mesh supervisor is included

#### Scenario: Invalid dependency graph
- **WHEN** selected declarations contain cycles, conflicting owners, invalid settings, unsupported versions or excessive bounds
- **THEN** Build fails with the selected prerequisite and reason before target execution

#### Scenario: Snapshot changes during staging
- **WHEN** source declarations, pinned inputs or runtime contents change after resolution
- **THEN** Build refuses the changed snapshot and leaves published output unchanged rather than rereading a newer preset

### Requirement: Every selected prerequisite is checked

Each selected prerequisite SHALL be present, prepared, integrity-verified, explicitly approved for redistribution and portable for the requested context before target execution. Required notices and external destination requirements SHALL be declared independently. Missing or unsupported requirements SHALL produce a named actionable failure, not a successful incomplete package.

#### Scenario: Missing provider model
- **WHEN** a selected provider's declared model or configuration is missing even though its DLL exists
- **THEN** Build names the provider, prerequisite, dependent feature and recovery action and does not enter the target

#### Scenario: Missing notice or redistribution approval
- **WHEN** a selected runtime lacks a required notice or explicit redistribution approval
- **THEN** Build refuses that runtime with the failed condition rather than treating a verified receipt as legal permission

#### Scenario: External driver or calibration
- **WHEN** a provider declares destination driver, accelerator or calibration requirements that cannot be bundled
- **THEN** Build reports them as external destination prerequisites with checks and guidance rather than claiming that files alone establish destination readiness

### Requirement: Package the authored execution mode

A generic plugin-declared policy SHALL map validated preset settings to package runtime generations, dependency edges and contained launch descriptors. CPU selection SHALL include CPU only; GPU selection SHALL include its verified GPU generation and compatible CPU base. Build SHALL preserve the authored mode and saved preset, never project GPU to CPU or silently drop a missing GPU requirement.

#### Scenario: CPU with installed GPU overlay
- **WHEN** a preset requests CPU and an optional GPU generation is installed
- **THEN** only the CPU generation and its prerequisites enter the mesh closure and the optional GPU generation is excluded with a reason

#### Scenario: CPU without GPU installation
- **WHEN** a preset requests CPU and no GPU generation is installed
- **THEN** GPU absence does not block a valid CPU package

#### Scenario: GPU with compatible generations
- **WHEN** a preset requests GPU and its declared GPU and CPU base generations pass all checks
- **THEN** both verified closures and their notices are staged, the portable settings still request GPU and the saved preset remains byte-identical

#### Scenario: Missing GPU or base
- **WHEN** GPU is requested but either required generation is missing, stale, unapproved or not bound to the compatible base
- **THEN** Build names that prerequisite and fails instead of producing a CPU-only package

#### Scenario: Mode policy is not implemented by a consumer
- **WHEN** a selected target or host lacks the declared execution-policy capability
- **THEN** Build refuses with migration guidance rather than writing a manifest that the consumer could silently ignore

### Requirement: Freeze target capability and fallback policy

Portable mode metadata SHALL declare target GPU/driver requirements and an ordered plugin-owned fallback policy using only packaged verified launches and validated settings. Requested mode and fallback eligibility SHALL remain distinct. The declaration SHALL NOT authorize ambient tool discovery, destination installation or use of unverified bytes.

#### Scenario: GPU destination requirements
- **WHEN** a GPU package is resolved
- **THEN** its portable descriptor names required GPU features/architecture, driver compatibility checks and CPU-base fallback without embedding author machine paths or core integration-specific rules

#### Scenario: Invalid fallback
- **WHEN** fallback refers to an unstaged generation, ambient executable, undeclared setting or unbounded retry
- **THEN** Build fails before target execution

### Requirement: Verified runtime operational names

Only exact files backed by resolver-verified prepared-generation provenance and explicit redistribution approval SHALL bypass operational filename bans on required sources, headers, libraries, tests, builds or runtime configuration. Provenance SHALL bind receipt identity, generation, declaration, membership, hashes and destination mapping; ordinary source or dependency entries SHALL keep the full name gate.

#### Scenario: Required runtime header and library
- **WHEN** a selected prepared runtime includes checked required header, library or test-folder files with approved notice coverage
- **THEN** their operational names do not prevent staging and their hashes remain verified through target delivery

#### Scenario: Runtime string without proof
- **WHEN** a legacy declaration resolves runtime files from a source root without a complete checked receipt
- **THEN** a runtime source label or destination prefix grants no filename exception

#### Scenario: Proof laundering
- **WHEN** a plugin source boot or ordinary dependency claims the prepared generation's privileges, or verified bytes change during copying
- **THEN** Build refuses rather than admitting it through runtime provenance

### Requirement: Runtime exceptions never bypass safety

Runtime filename exceptions SHALL NOT admit credentials, keys, dot-files, author receipts, unsafe or reserved paths, links, duplicate destinations, author-machine paths or non-app build-tool markers. Source and destination containment, exact membership and hashes SHALL remain blocking. No plugin flag or receipt SHALL waive content leak checks.

#### Scenario: Sensitive runtime names
- **WHEN** a runtime selects a dot-prefixed file/directory, credential, private key, certificate or keystore name
- **THEN** Build refuses the selected file even when its receipt and redistribution flag are otherwise valid

#### Scenario: Unsafe or changed runtime
- **WHEN** a selected source or destination traverses containment, uses a reserved name, link or case-insensitive collision, or contains an author path or prohibited marker
- **THEN** Build names the file and reason and leaves output unchanged

#### Scenario: Author runtime receipt
- **WHEN** a prepared generation is resolved for packaging
- **THEN** its author receipt is used only for verification and is excluded from portable payload and metadata

#### Scenario: App-source compatibility
- **WHEN** an existing source export includes a valid hidden local dependency entry outside native runtime payloads
- **THEN** this scoped runtime safety rule does not remove that already supported app-source behavior

### Requirement: Explain closure decisions and measured sizes

Build SHALL report included, excluded, blocked and external prerequisites with reasons, authored mode, generation/digest, file count and measured included bytes. It SHALL expose deduplicated totals and distinguish unknown excluded inventory sizes from zero shipped bytes. CPU-only and GPU-plus-base costs SHALL be identified without leaking author paths, receipts or credentials.

#### Scenario: GPU package summary
- **WHEN** a GPU closure is resolved
- **THEN** job output identifies GPU and CPU-base contributions, required notices, total measured staged bytes and excluded unrelated runtimes, without claiming estimates as final archive measurements

#### Scenario: Unselected runtime
- **WHEN** a prerequisite is excluded because its feature or execution mode is not used
- **THEN** output explains the exclusion and zero shipped bytes without scanning unrelated installations or inventing an inventory size

#### Scenario: Delivery phase measurements
- **WHEN** staging and a target complete their respective phases
- **THEN** reporting distinguishes measured logical staged bytes from actual archive/installed bytes and measured peak disk footprint where available, and labels unavailable measurements honestly

#### Scenario: Portable summary
- **WHEN** the verified closure is handed to a target
- **THEN** its neutral summary contains only safe identities, authored policy and inventory digests/counts/sizes, never author-home receipt data or live secrets
