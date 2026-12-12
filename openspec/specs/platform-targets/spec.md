# platform-targets Specification

## Purpose

Defines how platform packagers consume verified read-only built and optional source trees through the shared delivery pipeline, keeping package content independent of author and plugin source folders.

## Requirements

### Requirement: Platform packagers are pipeline targets

Every platform packager SHALL implement the target contract, receive only verified read-only staged trees and write only to its output folder.

#### Scenario: Station package
- **WHEN** the person builds a station package
- **THEN** its content comes only from the verified staged tree

### Requirement: Staged source tree for targets

A target SHALL be able to request the staged source tree as a second read-only input, built by the same stages as the source export.

#### Scenario: Headset app with embedded source
- **WHEN** the person builds a headset package for an app
- **THEN** the package embeds the same app source that a source export of that app contains

### Requirement: Embed option per platform

Every package platform SHALL offer an Embed setting, checked by default. When checked, the package SHALL contain the built app and run it locally. When unchecked, the package SHALL open the app's published address, and Build SHALL be refused before a job starts while the app has no published address.

#### Scenario: Default package

- **WHEN** an app is packaged for any platform without changing Embed
- **THEN** the package contains the built app and runs without network access

#### Scenario: Unembedded package of an unpublished app

- **WHEN** Embed is unchecked and the app has no published address
- **THEN** Build is disabled and its tooltip says to publish the app first or check Embedded, with no error shown

### Requirement: Hosted hand targets expose reconstructable output

A hosted Hand target SHALL provide a reviewed format adapter that reconstructs its actual final installed namespace for closure reconciliation before publication. Expected paths and SHA-256 SHALL derive from verified inputs, not a target-supplied success receipt. Targets without supported reconstruction SHALL refuse with actionable migration guidance before producing a purportedly complete Hand package.

#### Scenario: Portable folder ZIP
- **WHEN** a Desktop Hand target creates its final ZIP
- **THEN** readback of that ZIP accounts for every expected installed path and file hash before versioned publication

#### Scenario: Hashed container names
- **WHEN** a target stores payloads under hashed container names or a format-native weaker digest
- **THEN** its adapter reconstructs the destination path map and independently checks the installed bytes with closure SHA-256

#### Scenario: Ambiguous container metadata
- **WHEN** a container has conflicting path records, duplicate destinations, unsafe paths or an unreadable member
- **THEN** the target fails with a bounded diagnostic and leaves earlier published output intact

#### Scenario: Legacy Hand target lacks an adapter
- **WHEN** a previous-contract hosted Hand target cannot reconstruct its final hand payload
- **THEN** Build refuses with target-update guidance instead of treating staged bytes or a warning as final package acceptance

#### Scenario: Existing unrelated target
- **WHEN** a non-Hand compatibility target or a web-only target uses its existing supported delivery path
- **THEN** this hosted Hand contract does not impose native payloads or remove its existing integrity checks

### Requirement: Headset input settings

An app SHALL carry a headset setting for Hands and Controllers, both on when unset, shown as checkboxes in the headset Build tab. Headset packages and publications of headset apps SHALL stamp both values into the page for the runtime. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no headset setting is built
- **THEN** the Build tab shows Hands and Controllers checked and the page declares both inputs on

#### Scenario: Controllers turned off
- **WHEN** the author unchecks Controllers for a headset app
- **THEN** the app's headset setting stores controllers off and the next headset build declares controllers off

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no headset input declaration

### Requirement: Headset hand ray setting

An app SHALL carry a headset Hand ray setting, off unless set to `true`, shown as a checkbox in the headset Build tab
and disabled while Hands is off. Headset packages and publications SHALL stamp it with the declared hands and
controllers inputs; it SHALL be on in the runtime only with hands on. Host targets SHALL NOT read or stamp it.

#### Scenario: Default headset build
- **WHEN** a headset app with no Hand ray setting is built
- **THEN** the Build tab shows Hand ray unchecked and the page declares the hand ray off

#### Scenario: Hand ray turned on
- **WHEN** the author checks Hand ray for a headset app
- **THEN** the app's headset setting stores `handRay: true` and the next headset build declares the hand ray on

#### Scenario: Hands off
- **WHEN** a headset app stores `handRay: true` and turns Hands off
- **THEN** the Hand ray checkbox is disabled and the runtime does not point with hands

#### Scenario: Invalid value
- **WHEN** an app's `headset.handRay` is not a boolean
- **THEN** manifest validation reports `headset.handRay` and the app is not built

#### Scenario: Host package
- **WHEN** an app with the host target is packaged
- **THEN** its page carries no hand ray declaration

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

### Requirement: Headset run-preset start mode

Headset run settings SHALL accept `headset.startMode` as `immersive` or `framed`, defaulting to `immersive` when absent. Named presets SHALL store it with their Headset values; Custom values SHALL use the manifest's existing Headset settings. Build SHALL freeze the selected preset's resolved mode with its other run values, without a separate build-level or application-settings policy.

#### Scenario: Existing values without a mode

- **WHEN** an existing Headset input record or preset has no start mode
- **THEN** it remains readable with its input choices unchanged and resolves Immersive without rewriting saved data or refusing Embedded

#### Scenario: Selected preset wins

- **WHEN** a Headset build selects a Framed preset while the app's Custom values say Immersive
- **THEN** the frozen build mode is Framed and agrees with the selected preset's run summary
- **AND** changing Embedded does not change it

#### Scenario: Custom and older clients

- **WHEN** a build uses Custom run values or an older client supplies no Headset override
- **THEN** Custom resolves its supplied mode or the saved manifest mode respectively, with Immersive as the absent default

#### Scenario: Invalid mode

- **WHEN** a manifest or Headset run-preset request supplies a mode outside the two enum values
- **THEN** validation reports its field before build work instead of selecting another presentation

#### Scenario: UI ownership boundary

- **WHEN** the field and summary integration supplied by the Headset run UI is present
- **THEN** it uses the same stored mode and resolved selected preset as the backend
- **AND** no independent App Settings or Build mode value exists

### Requirement: Headset content and shell are independent

Headset packaging SHALL compose a content source chosen only by Embedded with a launch shell chosen only by start mode. Both bundled and published content SHALL support both Immersive and Framed. Bundled content SHALL be available on first launch without publication or network; online content SHALL use the selected canonical published route. Unsupported device behavior SHALL be reported honestly rather than silently changing either axis.

#### Scenario: Embedded and Immersive

- **WHEN** a headset build selects bundled content and Immersive
- **THEN** its APK contains the verified app inventory and starts that content through the immersive-capable browser shell without contacting a published copy

#### Scenario: Embedded and Framed

- **WHEN** a headset build selects bundled content and Framed
- **THEN** its APK contains the same verified app inventory and initially opens it as a windowed app without automatic immersive entry

#### Scenario: Online and Immersive

- **WHEN** a headset build selects published content and Immersive
- **THEN** its APK opens the canonical published route through the immersive-capable browser shell without embedding built-app assets

#### Scenario: Online and Framed

- **WHEN** a headset build selects published content and Framed
- **THEN** its APK opens the same canonical route as a windowed app without automatic immersive entry or embedded built-app assets

#### Scenario: Earlier package and signing identity

- **WHEN** any supported combination is built
- **THEN** the package ID, signing-identity handling, source inventory verification and previous version protection retain their existing behavior

### Requirement: Immersive browser launch contract

An Immersive headset APK SHALL declare the immersive launch category and application mode and route to the compatible browser's immersive WebXR activity. Framed SHALL use the browser's windowed mode. URL auto-entry, headtracking declarations or fullscreen Android themes alone SHALL NOT count as immersive support. A missing compatible browser SHALL produce an explicit unavailable result, not a local-shell or windowed fallback.

#### Scenario: Launch routing follows mode only

- **WHEN** two packages differ only in Embedded
- **THEN** their mode classification and browser activity route are identical, while their content-source selection differs

#### Scenario: Native binary manifest readback

- **WHEN** all four synthetic projects are compiled or linked into APKs with explicitly provisioned native tools
- **THEN** actual binary manifest and referenced-resource readback distinguishes the two shell modes and the two content configurations
- **AND** launch-contract tests separately check the executable browser routing rather than inferring it from a category

#### Scenario: Device capability evidence

- **WHEN** only synthetic APK, protocol and desktop tests have passed
- **THEN** their results are not described as proof of cold-launch immersive rendering, browser trust, activation transfer or service survival on a headset

### Requirement: Bundled content is scoped and lifecycle-owned

A bundled browser-backed package SHALL expose only its inventoried app assets through a device-loopback content source owned by that app. It SHALL not expose source-export assets, arbitrary files, native control endpoints or non-loopback listeners. Content SHALL stay available while the browser uses the app and have explicit bounded cleanup; failure SHALL not substitute online content.

#### Scenario: Local content request

- **WHEN** the owning launch requests a valid inventoried app path
- **THEN** the local source returns its exact bytes with the correct media type and no external content dependency

#### Scenario: Unsafe or unrelated request

- **WHEN** a request traverses paths, uses an invalid launch namespace, names an unlisted file, requests source-export assets or uses a disallowed method
- **THEN** the local source refuses it without reading another file or changing app state

#### Scenario: Fresh local launch origin

- **WHEN** a bundled app starts a new content-service instance
- **THEN** its browser origin has an unpredictable fresh localhost hostname rather than relying on a recycled port as an app identity
- **AND** the app does not promise persistent browser storage or permissions across fresh launches

#### Scenario: Browser takes foreground

- **WHEN** the browser becomes foreground and loads further app assets or resumes the app
- **THEN** the app-owned content source remains available for the active launch and eventually stops under its documented explicit-stop or idle-cleanup policy
