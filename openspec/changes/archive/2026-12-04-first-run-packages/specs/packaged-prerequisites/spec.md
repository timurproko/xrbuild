## MODIFIED Requirements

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

### Requirement: Non-cancellable adapters retain disabled Install while running

The shared view SHALL use adapter cancellation capability. Cancellable panel jobs SHALL retain their Cancel action. Packaged first-run setup and its Design fixture SHALL keep Install visible but disabled while running, show no Cancel, and move focus to corner X. Failures SHALL re-enable retry controls; packaged Done SHALL hide the entire file row. X and Escape SHALL notify hide without calling adapter Cancel; the native owner SHALL cancel packaged work safely.

#### Scenario: Running first-run conversion
- **WHEN** a non-cancellable packaged or Design adapter starts an installation
- **THEN** Choose file and Install are disabled, the filename and Install stay in their row positions, Cancel is hidden, and X receives focus

#### Scenario: Dismissal of owned work
- **WHEN** the person closes a running non-cancellable view with X or Escape
- **THEN** the view calls hide with its running state, does not call cancel, and does not claim to stop or publish the host-owned conversion
- **AND** the packaged native owner handles that notification by safely cancelling its work independently of the removed view

## ADDED Requirements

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
