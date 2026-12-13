# Platform-targets delta

## MODIFIED Requirements

### Requirement: Automatic local headset signing identity

An explicit headset Build SHALL create a unique local-development identity for the selected package ID when absent, using only the already provisioned toolchain. Normal launches SHALL use selected-workspace signing; authorized isolated dev launches SHALL use the separate referenced dev store. Build SHALL continue without manual files or prompts. Read-only status and tool installation SHALL NOT create identities. No store/release signing workflow SHALL be introduced.

#### Scenario: First local build
- **WHEN** tools are ready, the selected app's signing directory does not exist and the launch is not an isolated dev launch
- **THEN** Build creates its private identity in the selected workspace and continues using that identity
- **AND** the existing build dialog log contains one creation line naming the package ID and one location/backup line, without a new dialog, button, toast or user step

#### Scenario: First isolated development build
- **WHEN** an authorized isolated dev launch has no existing dev identity binding and its required tools are ready
- **THEN** explicit Build creates a private identity in the original XR Build home's keys/dev store and uses its checked reference without copying secrets into the sandbox or reading real signing material
- **AND** dev status logs contain only sanitized creation or reuse status, not identity paths, passwords, aliases or stored metadata

#### Scenario: Read-only readiness before first build
- **WHEN** prerequisites are checked for an app with no identity directory
- **THEN** no signing files or locks are created and the signing row simply shows ready without requiring Setup solely for signing

#### Scenario: Identity becomes ready
- **WHEN** the checklist is checked after automatic creation
- **THEN** the signing row simply shows ready; normal creation/location notes remain only in the build log and isolated-dev notes remain sanitized status only

#### Scenario: Tools are not ready
- **WHEN** the app lacks a signing identity and its required toolchain is missing
- **THEN** Setup still reports the missing tools and no signing identity is generated or tool implicitly downloaded

### Requirement: Signing material stays outside delivery and snapshots

Signing storage, temporary generations and passwords SHALL NOT enter version control, packaged apps, source exports, delivery snapshots or automatically copied development workspaces. Copying SHALL omit signing storage before reading contents. Isolated dev continuity SHALL use a separate private store by reference, not a retained full backup. Guidance SHALL explain private backup and explicit reset costs without mixing real and dev signing.

#### Scenario: Development snapshot
- **WHEN** a workspace containing signing storage is copied or refreshed for isolated development
- **THEN** real and dev permanent and temporary signing storage is skipped without generic copy code reading its files, and supported old dev identity bytes are committed through the narrow migration before their redundant snapshot copies are removed

#### Scenario: Delivery leak attempt
- **WHEN** package or source inputs attempt to include a signing file, secret file or signing generation
- **THEN** delivery excludes private non-input storage or refuses an explicitly selected sensitive input before publishing an artifact

#### Scenario: Backup guidance
- **WHEN** the person reads local headset signing guidance
- **THEN** it identifies both normal identity files and their selected-workspace directory, recommends a private encrypted backup outside snapshots and Git, and explains that losing the key requires uninstalling the old app before installing a newly signed build
- **AND** it distinguishes local-development identities from separately managed store/release credentials and policies

#### Scenario: Disposable dev storage and explicit identity reset
- **WHEN** the person follows isolated-dev cleanup guidance
- **THEN** it explains that ordinary sandbox or backup deletion keeps the small keys/dev identity store, while a separately requested identity reset requires uninstalling headset apps signed with the removed key before a new identity's build installs
