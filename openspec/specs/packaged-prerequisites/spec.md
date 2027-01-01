# packaged-prerequisites Specification

## Purpose

Defines how a plugin declares optional user-supplied data for packaged applications, how its checked tools and shared setup view enter delivery, and how unsupported consumers are refused without changing author setup.

## Requirements

### Requirement: Optional prerequisite declarations are strict data

A checked mesh package policy SHALL optionally declare one versioned user-supplied prerequisite with opaque identity, compatible store schema/version, per-user known-folder child identity, bounded plain text and file filter, optional help link, fixed validator/converter launches, typed operands and finite limits. Unknown fields/versions, executable discovery, expressions and arbitrary filesystem roots SHALL fail. Reading declarations SHALL execute no plugin code.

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

The panel and packaged-dialog adapters SHALL use one authored prerequisite view with existing classes, styles, icons, spacing, log/Copy and keyboard/focus behavior. File-required actions SHALL sit at the right of the file row; other actions SHALL remain bottom-right. Plugins SHALL supply only text, file-filter and optional help-link data, not markup or styles. Packaged completion SHALL hide the entire file row. Other panel authoring behavior SHALL remain unchanged.

#### Scenario: Equivalent adapters
- **WHEN** panel and packaged fixture adapters render equivalent setup states with identical texts and viewport/theme
- **THEN** the dialog structure, computed layout and normal action placement match without a second template or restyled copy

#### Scenario: Packaged file selection and completion
- **WHEN** a packaged adapter requests a file and later reports validated completion
- **THEN** the existing file row first shows supplied text/filter and the selected name, then the entire row is hidden on Done

#### Scenario: Cancel and corner close
- **WHEN** the person presses panel Cancel during a job or uses corner X or Escape
- **THEN** panel Cancel requests owned-operation cancellation while X and Escape notify hide as distinct adapter events
- **AND** the packaged native owner cancels its running conversion on hide without changing panel hide behavior

#### Scenario: Neutral package presentation
- **WHEN** a packaged adapter displays progress, failure, details or recovery
- **THEN** all visible text is neutral, no authoring-menu recovery text is shipped, and no separate licence/notice prompt or banner is created

#### Scenario: Required-file action alignment
- **WHEN** either adapter displays setup requiring a file
- **THEN** Choose file, the selected filename and Install share one row, with Install right-aligned and vertically centred with Choose file
- **AND** a running cancellable panel job shows Cancel in Install's position without changing that cancellation behavior

#### Scenario: Narrow row and long filename
- **WHEN** the file-required dialog displays a very long chosen filename at a narrow supported width in either theme
- **THEN** the filename shrinks and ellipsises before the buttons, the row does not overflow, and buttons retain existing sizes/classes and centred labels

#### Scenario: No file and unaffected presentation
- **WHEN** a setup plan does not require a file
- **THEN** Install and running Cancel retain their existing bottom-right position
- **AND** all other dialog spacing, details-block dimensions, colours and fonts remain unchanged, as do Rebuild, job progress and Desktop setup dialogs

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

Startup checks, lock waits, installation and recovery SHALL remain independent of app and input. Unavailable data SHALL offer at most one optional setup per launch. Closing pending setup or quitting SHALL cancel owned work and suppress current-launch attachment, without permanent opt-out. Visible success SHALL attach only after a fresh compatible check fenced to the current consumer epoch. Closing host-confirmed Done SHALL preserve validated data and same-launch activation.

#### Scenario: Missing invalid or incompatible prerequisite
- **WHEN** a packaged app starts without an available store
- **THEN** the app and skeleton input start immediately while checking and optional setup proceed independently

#### Scenario: Cancel and retry next start
- **WHEN** owned installation is cancelled before a valid store is published
- **THEN** this launch remains skeleton-only and the next unprovisioned launch asks again

#### Scenario: Corner X or Escape during work
- **WHEN** the person hides a running packaged dialog using X or Escape
- **THEN** it closes promptly, the native owner cancels and drains its conversion safely, and no completion can attach mesh for that launch

#### Scenario: Hidden work completes
- **WHEN** dismissal races a completed checked publication
- **THEN** the valid published store is retained for silent freshly checked reuse on a subsequent compatible app launch, without authorizing current-launch attachment

#### Scenario: Visible completion and stale callbacks
- **WHEN** a visible install completes or an old operation reports after stop, dismissal or consumer replacement
- **THEN** only a fresh compatible snapshot for the current unsuppressed epoch can enable the optional feature, and stale callbacks cannot restart it

#### Scenario: Closing host-confirmed Done
- **WHEN** the host has freshly validated completed installation and the person closes Done
- **THEN** the installed data is kept, the app and selected input continue, and the feature can activate in that launch only after the consumer acknowledges the exact checked snapshot
- **AND** an already acknowledged feature continues without restarting the app

#### Scenario: Renderer cannot assert completion authority
- **WHEN** the renderer claims Done without the host's own validated completion
- **THEN** that claim does not avoid pending-work cancellation and current-launch suppression or authorize feature activation

#### Scenario: Ordinary authoring and app-content modes
- **WHEN** the declaration is absent, the authoring panel runs, or Embed selects different app content
- **THEN** ordinary authoring and non-prerequisite behavior remain unchanged, and Embed does not select a different prerequisite store or dialog

#### Scenario: Owning app quits or native dialog closes
- **WHEN** the app quits or its native setup window closes during a check, lock wait, conversion or publication
- **THEN** the owner revokes capabilities, terminates its owned process tree within a finite allowance and leaves only recognized recoverable state without blocking application interaction

#### Scenario: Visible installation activates the feature
- **WHEN** installation finishes in the visible dialog and the current consumer acknowledges the exact freshly validated published snapshot
- **THEN** the optional feature activates without restarting the app and Done hides the entire file row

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

### Requirement: Shared declared-help presentation uses validated panel opening

The shared view SHALL render at most one declared file-label help link and delegate activation through a no-target adapter operation. The panel SHALL resolve the owner's current checked declaration and open only its HTTPS destination in the system browser, without dialog navigation or embedded popups. Packaged adapters SHALL consume the native help contract delivered separately by PR 124; this change SHALL NOT grant renderer-controlled native URL authority.

#### Scenario: Declared or absent link
- **WHEN** either adapter renders a required-file setup with a valid optional help link or without one
- **THEN** the plugin-provided label is followed by a shared-view separator dot and exactly one link with the declared plain-text caption only when declared, and other label, status and details text remains non-clickable

#### Scenario: Invalid help data
- **WHEN** either JS declaration parser receives a caption outside 1–40 plain-text characters, markup, extra link fields, multiple links, a malformed/relative URL, credentials, controls, whitespace, backslashes, a URL over 2048 characters, or a javascript, file, data or HTTP scheme
- **THEN** parsing refuses the declaration before rendering or opening anything rather than silently dropping the invalid link

#### Scenario: Shared activation and panel target resolution
- **WHEN** the person activates the declared help link by pointer or keyboard in either shared adapter
- **THEN** the shared view invokes only the adapter's no-target help operation and preserves the original dialog URL and job/file state
- **AND** the panel resolves the validated declared HTTPS destination and opens only the system browser, while packaged enforcement uses the separately supplied native bridge

#### Scenario: Forged panel target or untrusted caller
- **WHEN** app content, a foreign origin or a forged panel request supplies URL fields or lacks a valid owner-bound help declaration
- **THEN** panel opening is refused without navigation or an embedded popup; no generic renderer-controlled open-URL capability is added

#### Scenario: Integrated native compatibility
- **WHEN** the shared packaged bundle is tested after PR 124 is merged with a declaration containing valid helpLink data
- **THEN** the real native Store and Dialog consumers accept the declaration and the actual shared packaged view reaches file selection and validated installation
- **AND** native fixed-target opening and caller restrictions are verified through the native owner's real CEF fixture rather than a browser-only mock

### Requirement: Design previews the actual prerequisite view without operations

The Design gallery SHALL show the actual shared prerequisite view in first-start, file-chosen, installing, done and failed states in both themes. Fixtures SHALL perform no real install, upload or download. Only explicit declared help SHALL open externally through the validated developer-only panel path; case frames SHALL make no API connections. Approved public fixture data and local overrides SHALL remain outside product/package metadata and SHALL never supply markup or executable code.

#### Scenario: Scenario selection and local content
- **WHEN** the person selects the prerequisite case and one of its five states, with optional bounded local preview data
- **THEN** the actual shared dialog renders the selected state, retains the local content across state selection, and Done hides the entire file row

#### Scenario: Consistent unclipped Design dialog hosts
- **WHEN** either prerequisite setup or dependency dialog scenarios are shown in either theme at a normal 1280 by 800 or tall 1850 by 2000 viewport
- **THEN** both groups share the full available-height host, centred whole dialogs and visible action rows without clipping or inner scrolling
- **AND** the Design page uses its normal background without dimming or a second visible dialog, while product and packaged modal styles and backdrops remain unchanged

#### Scenario: Safe simulated interactions
- **WHEN** the person uses Choose file, Install, Copy or dismissal in the Design case
- **THEN** only fixture state or local clipboard changes occur, with no installation, upload or native conversion

#### Scenario: Explicit development help
- **WHEN** the person activates the approved default fixture's help link in a developer-mode Design gallery
- **THEN** the trusted serving gallery uses the same owner-bound panel opener for the validated fixed declaration URL, without a renderer URL operand or navigation
- **AND** alternate local preview data grants no external-opening target, ordinary launches refuse the fixture owner, and automated checks inject the opener

### Requirement: Non-cancellable adapters retain disabled Install while running

The shared view SHALL use adapter cancellation capability. Cancellable panel jobs SHALL retain their Cancel action. Packaged first-run setup and its Design fixture SHALL keep Install visible but disabled while running, show no Cancel, and move focus to corner X. Failures SHALL re-enable retry controls; packaged Done SHALL hide the entire file row. X and Escape SHALL notify hide without calling adapter Cancel; the native owner SHALL cancel packaged work safely.

#### Scenario: Running first-run conversion
- **WHEN** a non-cancellable packaged or Design adapter starts an installation
- **THEN** Choose file and Install are disabled, the filename and Install stay in their row positions, Cancel is hidden, and X receives focus

#### Scenario: Dismissal of owned work
- **WHEN** the person closes a running non-cancellable view with X or Escape
- **THEN** the view calls hide with its running state, does not call cancel, and does not claim to stop or publish the host-owned conversion
- **AND** the packaged native owner handles that notification by safely cancelling its work independently of the removed view

### Requirement: Failed setup retains the standard error-circle while retry is available

Failed jobs, refused conversion and plan/operation errors SHALL show the existing red error-circle. A retry flag SHALL NOT reset failure to idle. Retryable failure SHALL re-enable Choose file and Install. Choosing a file SHALL reset the icon to idle; starting another attempt SHALL show the spinner. Copy or other non-attempt actions SHALL preserve failure. Titles and messages SHALL remain unchanged.

#### Scenario: Retryable failure in both adapters
- **WHEN** either real adapter reports a failed install with retry allowed
- **THEN** the view retains failed status and the visible standard error-circle while its retry controls are enabled

#### Scenario: New attempt and plan error
- **WHEN** a failed view receives a newly chosen file or starts another install
- **THEN** it returns to idle or running respectively
- **AND** an unreadable plan shows the same failed icon rather than idle

### Requirement: File-label captions reuse existing dialog typography and surrounding rhythm

The file label, separator and help link SHALL use the Desktop setup error-line font size, weight and line height, without adopting its error colour. Their surrounding gaps SHALL equal the gaps above and below that reference line. The shared stack and typography rules SHALL provide these metrics without new one-off values or changes to Desktop setup or unrelated field labels.

#### Scenario: Caption reference equality
- **WHEN** the prerequisite file section and Desktop setup blocked state are rendered at the same viewport and theme
- **THEN** the two surrounding gaps and caption font metrics match, the label and link share one baseline, and only the help link uses link colour and underline

#### Scenario: Standard log presentation
- **WHEN** the prerequisite and standard job-progress logs are rendered in Design
- **THEN** both use the same log class, computed font and text properties and enrolled font faces, and the fixture details sentences occupy consecutive lines

### Requirement: Help omission and completion retain compatibility

Omitting optional help data SHALL preserve the existing focus targets and spacing. Packaged completion SHALL hide the entire file row including its separator and link.

#### Scenario: Optional link compatibility
- **WHEN** an existing plugin omits the help link or packaged setup completes
- **THEN** omission adds no separator, new focus target or spacing, and packaged Done hides the separator and link together with the entire file row

### Requirement: Packaged first-run covers the full app client with a plain opaque backdrop

While first-run setup is open, its native surface SHALL cover the owning app's entire client area with the existing standard page background token, opaquely. It SHALL track resize and maximise and keep the unchanged approved card centred. No app content SHALL be visible around or through it. The app and selected provider SHALL continue underneath and reappear on close. First-run SHALL NOT start a synthetic source or scene.

#### Scenario: Several sizes and later resize
- **WHEN** the person opens setup, resizes the app or maximises/restores its window
- **THEN** the native setup surface matches the complete client rectangle edge to edge, outside-card pixels match the standard plain background in either theme, and the card remains centred

#### Scenario: App animation beneath setup
- **WHEN** the selected app updates its own content while setup is open
- **THEN** none is visible behind or around the card, app/skeleton counters continue advancing and closing setup reveals the app without a pause, provider switch or restart

### Requirement: Production prerequisite admission binds reviewed producer and installed closure

A capable package SHALL bind a reviewed native producer or exact enrolled artifact set, actual host/supervisor hashes, protocol revision and exact shared resource hashes. Metadata alone SHALL NOT grant support. Supported Desktop and station-style targets SHALL preserve and reconstruct every tool, resource and configuration member at checked host-relative destinations before publication. Unsupported paths SHALL refuse with actionable guidance.

#### Scenario: Real Desktop package
- **WHEN** an opting-in plugin is built with a reviewed native runtime and supported Desktop target
- **THEN** the emitted package contains its declared converter, operands, shared resources and unchanged prerequisite configuration and passes final installed-path/hash readback

#### Scenario: Station-style target
- **WHEN** a station-style built-tree target supports the prerequisite version and final-container reconstruction contract
- **THEN** it preserves the same local closure and shared dialog without a separate setup workflow

#### Scenario: Forged stale or unsupported support
- **WHEN** a host has only internally consistent unapproved metadata, changed producer/output/resource bytes, or the target cannot reconstruct the required closure
- **THEN** delivery refuses clearly before publication and preserves prior output

#### Scenario: Embed controls app content only
- **WHEN** the same selected prerequisite is built with Embed on and off
- **THEN** local hand tools and prerequisite resources retain identical checked bytes and store identity
- **AND** web-published execution is admitted only by the independently supported authenticated application-content boundary

#### Scenario: User data is not a build input
- **WHEN** the build machine has an archive, provisioned store, receipt or data digest
- **THEN** none is read into or serialized into the portable closure, producer provenance or build report

### Requirement: Emitted artifacts exercise the actual nonblocking first-run consumer

Supported release paths SHALL have end-to-end coverage through real built and extracted neutral artifacts, not staging-only folders or claimed capabilities. Coverage SHALL establish actual dialog ownership, contained installation, exact-store activation and recovery while app/skeleton interaction continues. Presentation SHALL retain the approved shared layout with no visible build-tool name or additional licence/notice message.

#### Scenario: First and subsequent starts
- **WHEN** a real extracted neutral package first starts with a missing store, installs valid local data and later restarts
- **THEN** first start offers the common dialog without blocking skeleton input, a freshly acknowledged snapshot enables the feature, and restart independently validates and reuses the store silently

#### Scenario: Different packaged app
- **WHEN** a second built app identity starts for the same runtime user and compatible store
- **THEN** it independently validates and reuses the store without choosing or importing the file again

#### Scenario: Tamper and repair
- **WHEN** stored bytes are changed after a successful install
- **THEN** a subsequent check rejects them, skeleton input remains available, and reinstall can publish and acknowledge a valid repaired generation

#### Scenario: Close quit and recovery
- **WHEN** X, Escape, OS window close, app quit or process death interrupts an actual package install
- **THEN** no owned converter survives termination and the next app start recovers checked journal state or safely offers reinstall

#### Scenario: Picker and external help
- **WHEN** the real trusted dialog chooses a file or activates declared help in an isolated native fixture
- **THEN** the picker uses declared-only descriptive filters and Downloads with Documents fallback, and an injected opener receives only the immutable declared HTTPS URL without host navigation

#### Scenario: Data-only regressions never enter the working desktop
- **WHEN** first-run GUI regressions receive test input frames and mesh buffers
- **THEN** their app page is plain standard background with no hand drawing, renderer, scene or canvas
- **AND** app, dialog and picker windows remain on a private inactive desktop without working-desktop taskbar or focus interaction, and their owned process tree is reaped on success and failure

#### Scenario: Frozen presentation and panel compatibility
- **WHEN** native/package regressions exercise initial, running, failed and Done states alongside a long-running panel install
- **THEN** packaged Install remains disabled in place without Cancel, panel Cancel still cancels its job, Done hides the row, and approved layout/style metrics remain unchanged

### Requirement: Setup resources are checked by their content

The setup resources SHALL carry no branding exception and no byte pin. The build SHALL refuse a setup file that names the build tool, reaches an outside address, or, in the bundle, loads code, makes a network call or uses the panel's request transport, and SHALL refuse a bundle input outside the setup's own folders. Plugins SHALL NOT grant any relief, and author paths, secrets, unsafe entries and integrity failures SHALL remain blocking.

#### Scenario: Shipped resource names the build tool
- **WHEN** a setup resource holds a joined or short build-tool name
- **THEN** the build refuses it and the package gate refuses the same name in the shipped file

#### Scenario: Shipped resource reaches outside
- **WHEN** a setup resource holds an outside address, a stylesheet fetch, a network or code-loading call or the panel's `/api/` transport
- **THEN** the build refuses it

#### Scenario: Bundle reads an unrelated module
- **WHEN** the setup bundle imports a module outside the setup's own folders
- **THEN** the build refuses it

#### Scenario: Copied or altered resource
- **WHEN** a plugin copies a resource or reuses its proof for another destination or changed bytes
- **THEN** the proof is refused and the normal blocking gates apply
