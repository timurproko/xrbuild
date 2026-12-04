# packaged-prerequisites Specification

## Purpose

Defines how a plugin declares optional user-supplied data for packaged applications, how its checked tools and shared setup view enter delivery, and how unsupported consumers are refused without changing author setup.

## Requirements

### Requirement: Optional prerequisite declarations are strict data

A checked mesh package policy SHALL optionally declare one versioned user-supplied prerequisite with opaque identity, compatible store schema/version, per-user known-folder child identity, bounded plain text and file filter, fixed validator/converter launches, typed operands and finite limits. Unknown fields/versions, executable discovery, expressions and arbitrary filesystem roots SHALL fail. Reading declarations SHALL execute no plugin code.

#### Scenario: Neutral declaration
- **WHEN** a selected CPU mesh declares a valid optional prerequisite using generic contract fields
- **THEN** discovery returns checked metadata without starting tools, selecting files or reading a user store

#### Scenario: Unsafe or excessive declaration
- **WHEN** a declaration contains an unknown field/version, traversal, rooted path, shell expression, executable search or excessive text/resource limit
- **THEN** parsing refuses it with a named bounded reason and does not normalize it into an executable request

#### Scenario: Existing plugin
- **WHEN** a plugin omits the optional declaration
- **THEN** its author setup and existing packageability behavior remain unchanged

### Requirement: Local operations have bounded capability operands

The validator/converter contract SHALL version requests, progress, results and cancellation. Only host-owned selected-file, user-store and scratch capabilities plus inventoried package operands SHALL supply filesystem access. Results SHALL distinguish available, missing, invalid, incompatible, cancelled and failed states. Success SHALL require compatible exact-store validation, not file presence or a persisted success flag.

#### Scenario: Valid operation transcript
- **WHEN** a fixture provides bounded version-one messages for a declared check or install operation
- **THEN** the contract accepts only the matching operation identity and documented state transitions

#### Scenario: Malformed or foreign result
- **WHEN** a tool emits oversized output, unknown fields/versions, foreign operation identity or success without required compatible validation evidence
- **THEN** the contract rejects that result instead of making the optional feature available

#### Scenario: No browser-selected paths
- **WHEN** an app page supplies a raw path, executable, store root or selected-file token not issued to the current host dialog
- **THEN** it cannot form an authorized prerequisite operation

### Requirement: Panel and packaged adapters use one existing setup view

The panel and packaged-dialog adapters SHALL use the same authored prerequisite view, existing classes, styles, icons, spacing, log/Copy, keyboard/focus behavior and bottom-right actions. Plugins SHALL supply text and file-filter data only, not markup or styles. Packaged completion SHALL hide the entire file row. Panel authoring behavior SHALL remain unchanged.

#### Scenario: Equivalent adapters
- **WHEN** panel and packaged fixture adapters render equivalent setup states with identical texts and viewport/theme
- **THEN** the dialog structure, computed layout and normal action placement match without a second template or restyled copy

#### Scenario: Packaged file selection and completion
- **WHEN** a packaged adapter requests a file and later reports validated completion
- **THEN** the existing file row first shows supplied text/filter and the selected name, then the entire row is hidden on Done

#### Scenario: Cancel and corner close
- **WHEN** the person presses Cancel during a job or uses corner X or Escape
- **THEN** Cancel requests owned-operation cancellation while X and Escape only hide the view, and adapter events distinguish those actions

#### Scenario: Neutral package presentation
- **WHEN** a packaged adapter displays progress, failure, details or recovery
- **THEN** all visible text is neutral, no authoring-menu recovery text is shipped, and no separate licence/notice prompt or banner is created

### Requirement: Portable closure contains tools and resources but not provisioned data

Build SHALL freeze prerequisite metadata, checked validator/converter files and shared view/resources with the selected CPU mesh closure. Every referenced program, cwd and package operand SHALL resolve against its shipped inventory. Neither author-store contents, archive choice, original/converted data, data digests, receipts nor provisioning results SHALL enter portable metadata or reports. Embed SHALL not alter this closure.

#### Scenario: Both app-content modes
- **WHEN** the same selected prerequisite is resolved for a hosted package with either Embed value
- **THEN** its tool/resource/configuration closure is identical apart from ordinary app-content launch metadata

#### Scenario: Store canary
- **WHEN** a build machine has a provisioned store and an author-side archive containing sentinel bytes and data digests
- **THEN** staging never reads those sources and neither their bytes nor their metadata appear in the closure or report

#### Scenario: Missing converter or changed resource
- **WHEN** a declared tool is not inventoried or prerequisite resources change after resolution or inside the final artifact
- **THEN** delivery refuses before publication and preserves prior output

#### Scenario: Target drops configuration
- **WHEN** a target loses prerequisite fields or changes installed tool/resource paths despite a verified input tree
- **THEN** final reconciliation fails instead of certifying the target's claim

### Requirement: First-party view identity relief is exact and non-visible

Existing internal view identifiers SHALL be admitted only through audited first-party resource provenance binding exact bytes, destinations and non-visible occurrences. Plugins SHALL NOT grant that authority. User-visible branding, author paths, secrets, unsafe entries and integrity failures SHALL remain blocking. No existing UI class or style SHALL be renamed to evade scanning.

#### Scenario: Unchanged shared resource
- **WHEN** a resolver-proven core view resource contains only its audited internal class or style identifiers
- **THEN** those exact occurrences pass while unrelated content receives ordinary delivery checks

#### Scenario: Copied or altered resource
- **WHEN** a plugin copies a resource, adds visible branding or reuses its proof for another destination or changed bytes
- **THEN** the exception is refused and normal blocking gates apply

### Requirement: Unsupported hosts and targets cannot silently omit first-run support

A package using this declaration SHALL require checked host and target support for its prerequisite protocol and shared-view resources. Unsupported or unverifiable capability versions SHALL refuse delivery with update guidance. Metadata or fixture support SHALL NOT certify a working native first-run consumer, and capability checks SHALL NOT execute an unchecked host.

#### Scenario: Old host
- **WHEN** the selected host lacks the required first-run capability
- **THEN** Build refuses the affected package instead of shipping data-free tools that cannot ask the user

#### Scenario: Unsupported station target
- **WHEN** a target cannot preserve and reconcile the checked prerequisite closure
- **THEN** Build refuses that target with update guidance rather than offering a different dialog or manual place-files workflow

#### Scenario: Ordinary package
- **WHEN** a package has no first-run prerequisite
- **THEN** this capability gate does not impose a new prerequisite or prompt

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

### Requirement: Optional help opens only the immutable host-declared HTTPS destination

The native parser SHALL accept optional helpLink only with bounded plain text and strict HTTPS validation. Host forms refused by the shared URL parser or Windows boundary SHALL be refused conservatively. The trusted dialog SHALL request help without a target operand; the host SHALL open only its immutable declared URL in the default system browser. Absent help and foreign, stale or malformed requests SHALL grant no opening authority. Navigation and popup restrictions SHALL remain intact.

#### Scenario: Declared link
- **WHEN** the current trusted dialog activates an optional valid help link
- **THEN** an injected opener receives exactly the immutable host-declared HTTPS URL, and production opens it externally rather than navigating the host window or creating a host popup

#### Scenario: Strict native and shared validation
- **WHEN** help metadata exceeds the shared bounds or contains unknown keys, markup/control caption text, a relative or non-HTTPS URL, credentials, whitespace, backslashes, controls or malformed escapes
- **THEN** the native parser rejects it and no browser operation is invoked

#### Scenario: Uncommon malformed or unsupported host
- **WHEN** a help URL contains an invalid domain joiner, a leading-zero IPv4 component inside an IPv6 literal or another host form refused at either validation boundary
- **THEN** native parsing refuses it without network lookup, including conservative refusal of JS-accepted forms that Windows cannot admit safely

#### Scenario: Missing link or forged renderer target
- **WHEN** help is absent or a renderer sends a URL, a non-null target operand or a request from a foreign/stale frame
- **THEN** the operation opens nothing, cannot replace the declaration and cannot bypass ordinary navigation or popup restrictions

#### Scenario: Declaration without help remains unchanged
- **WHEN** an existing declaration omits helpLink
- **THEN** parsing returns the same declaration without adding help fields or invoking help-specific system support, and its picker, install, cancel/hide and startup behavior remain unchanged
