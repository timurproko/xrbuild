# Spec Delta

## ADDED Requirements

### Requirement: Automatic local headset signing identity

An explicit headset Build SHALL create a unique local-development signing identity for the selected package ID when its signing directory is absent, using only the already provisioned toolchain. It SHALL continue that build without prompts or manual files. Read-only status checks and tool installation SHALL NOT create identities. No store/release signing workflow SHALL be introduced.

#### Scenario: First local build
- **WHEN** tools are ready and the selected app's signing directory does not exist
- **THEN** Build creates its private identity in the selected workspace and continues using that identity
- **AND** the existing build dialog log contains one creation line naming the package ID and one location/backup line, without a new dialog, button, toast or user step

#### Scenario: Read-only readiness before first build
- **WHEN** prerequisites are checked for an app with no identity directory
- **THEN** no signing files or locks are created and the signing row simply shows ready without requiring Setup solely for signing

#### Scenario: Identity becomes ready
- **WHEN** the checklist is checked after automatic creation
- **THEN** the signing row simply shows ready; creation/location notes remain only in the build log

#### Scenario: Tools are not ready
- **WHEN** the app lacks a signing identity and its required toolchain is missing
- **THEN** Setup still reports the missing tools and no signing identity is generated or tool implicitly downloaded

### Requirement: Existing headset identities are never replaced

A complete usable identity SHALL be reused unchanged. Any existing partial, invalid, mismatched, linked, shared or unsafely owned identity SHALL refuse Build before content staging with actionable preservation guidance. Automatic generation SHALL NOT repair, replace, adopt or delete existing identity material, including an empty pre-existing package directory.

#### Scenario: Complete existing identity
- **WHEN** a complete identity has a matching keystore, private-key alias and password
- **THEN** repeated Builds reuse the original bytes and signing certificate without regenerating the identity

#### Scenario: Partial or invalid identity
- **WHEN** either required file is missing, malformed, empty, mismatched, shared, linked or unsafe, or only an empty package directory exists
- **THEN** Build stops before content staging with the safe preservation diagnostic inherited from signing preflight and leaves every existing file unchanged

#### Scenario: Concurrent first builds
- **WHEN** two builds attempt to create the same absent app identity
- **THEN** only one identity is published and the other build reuses the complete published identity or reports that creation is busy without overwriting anything

#### Scenario: Unknown previous installations
- **WHEN** a new identity is created after the person has lost all local identity files
- **THEN** guidance states that an already installed app signed with another identity cannot be updated with this identity

### Requirement: Atomic private signing lifecycle

New identities SHALL use a cryptographically strong random password and current-user-only storage permissions. Generation SHALL publish only a validated complete pair atomically. Cancellation, failure or interruption SHALL leave no usable half-identity at the final path; uncertain leftovers SHALL be explicitly reported and SHALL NOT trigger silent replacement. Passwords SHALL NOT enter logs, errors, command lines or child process arguments.

#### Scenario: Secret transport
- **WHEN** identity generation, identity validation or package signing invokes an external tool
- **THEN** passwords pass only through a private input channel, never process arguments or logs, including failed-tool output

#### Scenario: Restricted storage
- **WHEN** a new identity or its temporary generation is created
- **THEN** only the current user has ordinary access to its directory and files, and failure to enforce permissions stops generation before writing secrets

#### Scenario: Failed or interrupted generation
- **WHEN** generation fails, is cancelled or is interrupted before atomic publication
- **THEN** the final identity path remains absent and owned temporary material is cleaned or clearly reported as interrupted, without deleting foreign or uncertain state

#### Scenario: Failure after publication
- **WHEN** identity creation succeeds but the subsequent package build fails
- **THEN** the complete identity is retained and a retry uses the same identity

### Requirement: Signing material stays outside delivery and snapshots

Signing storage, temporary generations and passwords SHALL NOT enter version control, packaged apps, source exports, delivery snapshots or automatically copied development workspaces. Copying SHALL omit signing storage before reading its contents. Documentation SHALL tell the person to back up both identity files privately and explain the consequences of losing them and the separate needs of store/release signing.

#### Scenario: Development snapshot
- **WHEN** a workspace containing signing storage is copied or refreshed for isolated development
- **THEN** permanent and temporary signing storage is skipped without reading or copying its files, and no existing snapshot identity is silently deleted

#### Scenario: Delivery leak attempt
- **WHEN** package or source inputs attempt to include a signing file, secret file or signing generation
- **THEN** delivery excludes private non-input storage or refuses an explicitly selected sensitive input before publishing an artifact

#### Scenario: Backup guidance
- **WHEN** the person reads local headset signing guidance
- **THEN** it identifies both files and their selected-workspace directory, recommends a private encrypted backup outside snapshots and Git, and explains that losing the key requires uninstalling the old app before installing a newly signed build
- **AND** it distinguishes local-development identities from separately managed store/release credentials and policies
