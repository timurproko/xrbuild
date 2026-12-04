# Spec Delta

## ADDED Requirements

### Requirement: Native prerequisite tools execute with enforced capability bounds

The native consumer SHALL execute only verified declared tools through private operation-bound IPC and host-owned capabilities. It SHALL enforce declared input, memory, writable-byte, duration and transcript ceilings, deny ambient user-file and network access, and own the entire process tree. Unsupported containment SHALL disable the optional feature without blocking the application.

#### Scenario: Inventoried converter
- **WHEN** the person installs using a file token issued to the current trusted dialog
- **THEN** only the fixed verified converter receives read-only input and store snapshots plus a bounded candidate-output capability, never write access to the live store

#### Scenario: Resource exhaustion or protocol abuse
- **WHEN** a tool exceeds any ceiling, forges a capability, emits malformed or duplicate results, hangs, exits early or attempts an unauthorized write or connection
- **THEN** the operation fails closed, the owned process tree is stopped and no unchecked candidate becomes available

#### Scenario: Cancel or host exit
- **WHEN** Cancel is requested or the owning application exits during a native operation
- **THEN** the host terminates its owned process tree, revokes capabilities and cleans or durably records only its owned scratch for automatic recovery

### Requirement: Available stores are exact compatible immutable snapshots

The native consumer SHALL resolve only the runtime user's declared LocalAppData child and validate exact regular-file membership, safe ancestors, single-link ownership, counts, sizes and hashes alongside plugin domain/schema compatibility. Availability SHALL refer to the immutable bytes actually checked. Consumers SHALL use those snapshots or independently revalidate the exact snapshots consumed, never a remembered success flag.

#### Scenario: Compatible complete store
- **WHEN** every declared file and its domain/schema evidence matches the same bounded immutable snapshot
- **THEN** the store is available without a dialog and only those checked bytes can authorize the optional consumer

#### Scenario: Tampered or unsafe store
- **WHEN** bytes, schema or compatibility change, or the store contains unexpected entries, case collisions, incomplete files, reparse ancestors, symbolic links or hardlinks
- **THEN** the store is not available and skeleton interaction continues without consuming unchecked bytes

#### Scenario: User folder unavailable
- **WHEN** the runtime user's known folder is unavailable or inaccessible
- **THEN** the optional operation reports a bounded failure without falling back to an author workspace, installation folder, environment-selected root or different user's store

### Requirement: Shared-store publication is serialized and crash recoverable

All compatible applications for one runtime user SHALL serialize recovery and publication by canonical store identity and recheck after acquiring the lock. Only fully checked candidates SHALL be published. Recovery metadata SHALL stay outside the exact store. Interrupted renames SHALL automatically recover a complete valid new generation or a valid old generation, and invalid retired data SHALL NOT prevent repair.

#### Scenario: Second compatible application
- **WHEN** another app starts with the same compatible store identity after successful provisioning
- **THEN** it independently checks and reuses the shared store without asking for the file again

#### Scenario: Two simultaneous installers
- **WHEN** two apps start or install concurrently against one store
- **THEN** only one publication transaction proceeds, the waiter rechecks before converting, and neither app blocks its skeleton startup or corrupts the store

#### Scenario: Crash between renames
- **WHEN** a process dies after retiring the old store but before promoting a completed checked new generation
- **THEN** the next owner automatically validates and promotes the completed new generation, even if the retired generation is invalid

#### Scenario: Incomplete candidate or corrupt retired store
- **WHEN** recovery finds no complete valid new generation
- **THEN** it restores a checked valid previous generation when possible or permits fresh provisioning without requiring manual deletion of recognized invalid transaction data

#### Scenario: Abandoned complete-size operation capsule
- **WHEN** recovery finds recognized operation scratch containing the maximum admitted runtime file count, its parent directories and profile metadata
- **THEN** Check and Install retry recover automatically before validating live/next, without relaxing exact-store counts or link/ownership protections

#### Scenario: Unknown files or conflicting claims
- **WHEN** a transaction location contains unowned data or another declaration claims the same store incompatibly
- **THEN** the operation refuses safely without removing unknown files or damaging another application's valid store

### Requirement: Native setup transport belongs only to the shared trusted dialog

The native consumer SHALL host the existing shared setup renderer and unchanged styles in a trusted local dialog with current theme/fonts. Only its owning main frame SHALL receive local choose/install/cancel/hide authority. File tokens SHALL be dialog-bound, revocable and path-free. Visible progress, errors and details SHALL remain neutral and bounded, with no extra licence or notice message.

#### Scenario: Local file selection
- **WHEN** Choose file is pressed in the current trusted dialog
- **THEN** the native picker returns only an opaque token, basename and bounded size without uploading bytes or exposing a filesystem path to app content

#### Scenario: Declared file types and user-folder defaults
- **WHEN** the person opens or reopens the native picker
- **THEN** its descriptive filter includes only declared accepted types, such as ZIP archive (*.zip), and it starts in Downloads or falls back to Documents, never installation/scratch/cwd or a remembered selection folder

#### Scenario: User folders unavailable
- **WHEN** both Downloads and Documents are unavailable to the runtime user
- **THEN** choosing refuses safely rather than opening an installation or scratch directory

#### Scenario: Cancelled or refused replacement
- **WHEN** a valid archive was selected and a later picker is cancelled or its replacement is refused
- **THEN** the unchanged displayed selection and native token/byte snapshot remain aligned and Install can still consume the prior selection

#### Scenario: Foreign frame or application content
- **WHEN** app content, a foreign frame, a navigated dialog or a stale dialog session attempts a setup operation
- **THEN** the host rejects it and grants no picker, file, store, process or scratch authority

#### Scenario: Same unchanged view
- **WHEN** the native dialog shows initial, running, failed or completed setup
- **THEN** it uses the shared existing layout, icons, Copy and Install/Cancel/X behavior, and completion hides the whole file row without changing the panel's authoring dialog

### Requirement: Prerequisite lifecycle never blocks application or skeleton startup

Startup checks, lock waits, installation and recovery SHALL run independently of app and skeleton input. An unavailable store SHALL offer at most one optional setup dialog per launch. Cancel SHALL stop work; X/Escape SHALL hide without cancelling and suppress attachment for that launch. Dismissal SHALL NOT be a permanent opt-out. Visible success SHALL attach only after a fresh compatible check fenced to the current consumer epoch.

#### Scenario: Missing invalid or incompatible prerequisite
- **WHEN** a packaged app starts without an available store
- **THEN** the app and skeleton input start immediately while checking and optional setup proceed independently

#### Scenario: Cancel and retry next start
- **WHEN** the person cancels installation before a valid store is published
- **THEN** this launch remains skeleton-only and the next unprovisioned launch asks again

#### Scenario: Corner X or Escape during work
- **WHEN** the person hides a running dialog using X or Escape
- **THEN** it closes promptly, bounded hidden work remains host-owned and no completion can attach mesh for that launch

#### Scenario: Hidden work completes
- **WHEN** a hidden installation successfully publishes a compatible store
- **THEN** a subsequent compatible app launch rechecks and reuses it without a prompt

#### Scenario: Visible completion and stale callbacks
- **WHEN** a visible install completes or an old operation reports after stop, dismissal or consumer replacement
- **THEN** only a fresh compatible snapshot for the current unsuppressed epoch can enable the optional feature, and stale callbacks cannot restart it

#### Scenario: Ordinary authoring and app-content modes
- **WHEN** the declaration is absent, the authoring panel runs, or Embed selects different app content
- **THEN** ordinary authoring and non-prerequisite behavior remain unchanged, and Embed does not select a different prerequisite store or dialog
