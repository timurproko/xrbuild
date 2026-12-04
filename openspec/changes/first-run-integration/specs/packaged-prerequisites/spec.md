## MODIFIED Requirements

### Requirement: Panel and packaged adapters use one existing setup view

The panel and packaged-dialog adapters SHALL use the same authored view and existing classes, styles, icons, spacing, log/Copy and keyboard/focus behavior, including the shared required-file action row. Plugins SHALL supply validated text/filter/help data only. Packaged completion SHALL hide the entire file row. Packaged installation SHALL retain disabled Install without Cancel; panel authoring behavior SHALL remain unchanged.

#### Scenario: Equivalent adapters
- **WHEN** panel and packaged fixture adapters render equivalent setup states with identical texts and viewport/theme
- **THEN** structure and computed layout match the shared view, except for the packaged-only absence of Cancel and disabled running Install

#### Scenario: Packaged file selection and completion
- **WHEN** a packaged adapter requests a file and later reports validated completion
- **THEN** the existing file row first shows supplied text/filter and the selected name, then the entire row is hidden on Done

#### Scenario: Cancel and corner close
- **WHEN** the person installs through the panel or closes packaged setup with corner X or Escape
- **THEN** the panel retains its existing Cancel behavior, while packaged setup offers no Cancel and closing requests owned-operation cancellation without stopping the app

#### Scenario: Neutral package presentation
- **WHEN** a packaged adapter displays progress, failure, details or recovery
- **THEN** all visible text is neutral, no authoring-menu recovery text or build-tool name is shown, and no separate licence/notice prompt or banner is created

### Requirement: Native setup transport belongs only to the shared trusted dialog

The native consumer SHALL host the shared setup renderer and unchanged styles with current theme/fonts. Only its owning main frame SHALL receive local choose/install/hide and declared-help authority. File tokens SHALL be dialog-bound, revocable and path-free. Visible progress, errors and details SHALL remain neutral and bounded, with no extra licence or notice message. Closing packaged setup SHALL safely cancel owned work.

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
- **THEN** the host rejects it and grants no picker, file, store, process, scratch or browser-opening authority

#### Scenario: Same unchanged view
- **WHEN** the native dialog shows initial, running, failed or completed setup
- **THEN** it uses the shared existing layout, icons and Copy, with packaged Install disabled during work, no Cancel, responsive X/Escape and the whole file row hidden on completion, without changing panel authoring

### Requirement: Prerequisite lifecycle never blocks application or skeleton startup

Startup checks, lock waits, installation and recovery SHALL run independently of app and skeleton input. An unavailable store SHALL offer at most one optional setup dialog per launch. Packaged X/Escape and app exit SHALL cancel owned work and suppress stale attachment. Dismissal SHALL NOT be a permanent opt-out. Visible success SHALL attach only after a fresh compatible check fenced to the current consumer epoch.

#### Scenario: Missing invalid or incompatible prerequisite
- **WHEN** a packaged app starts without an available store
- **THEN** the app and skeleton input start immediately while checking and optional setup proceed independently

#### Scenario: Cancel and retry next start
- **WHEN** a packaged install is cancelled by closing setup before a valid store is published
- **THEN** this launch remains skeleton-only, no process tree survives cancellation, and the next unprovisioned launch asks again

#### Scenario: Corner X or Escape during work
- **WHEN** the person closes a running dialog using X or Escape
- **THEN** it closes promptly, the host safely cancels and cleans or journals owned work, the app continues and no late completion can attach mesh for that launch

#### Scenario: Hidden work completes
- **WHEN** a checked publication wins a race with setup dismissal
- **THEN** it cannot attach mesh to the dismissed launch, and a subsequent compatible app launch rechecks and reuses the valid store without a prompt

#### Scenario: Visible completion and stale callbacks
- **WHEN** a visible install completes or an old operation reports after stop, dismissal or consumer replacement
- **THEN** only a fresh compatible snapshot for the current unsuppressed epoch can enable the optional feature, and stale callbacks cannot restart it

#### Scenario: Ordinary authoring and app-content modes
- **WHEN** the declaration is absent, the authoring panel runs, or Embed selects different app content
- **THEN** ordinary authoring and non-prerequisite behavior remain unchanged, and Embed does not select a different prerequisite store or dialog

#### Scenario: Quit during conversion
- **WHEN** the owning packaged app quits or crashes while installing
- **THEN** its owned converter tree ends and the next launch recovers the journaled store without manual deletion or damage to a previously valid generation

## ADDED Requirements

### Requirement: Reviewed packaged consumers admit the complete local prerequisite closure

Reviewed Desktop, Desktop-native export and station-style consumers SHALL admit a declared prerequisite only with verified native capability and complete tool/resource/configuration closure. Final installed paths and hashes SHALL reconcile before publication. Embed SHALL select app content only; the hand module and prerequisite remain local. Unsupported or unverifiable paths SHALL retain explicit refusal.

#### Scenario: Real Desktop package in either app-content mode
- **WHEN** a neutral plugin with a checked converter is built through the real Desktop package path with Embed on or off
- **THEN** the relocated package preserves the declared local prerequisite and converter, opens the same trusted setup when missing and activates only after compatible validation

#### Scenario: Desktop-native source export
- **WHEN** a supported native source export includes a declared prerequisite
- **THEN** its extracted native launcher preserves the complete declaration, tools and shared resources at reconciled host-relative paths and can run first-run setup without the author workspace

#### Scenario: Station-style target
- **WHEN** an enrolled station-style target relocates the checked native closure beneath its installed host root
- **THEN** final-container readback reconciles every required byte/path and the host uses the same dialog, picker and per-user store as Desktop in both app-content modes

#### Scenario: Forged or stale capability
- **WHEN** a host sidecar is missing, forged, stale or not bound to a reviewed native artifact set, or a target drops or remaps a required member incorrectly
- **THEN** delivery refuses before publication rather than granting support through a plugin flag, matching metadata alone or a fixture bypass

#### Scenario: Cross-app reuse and tampered store
- **WHEN** another compatible packaged app starts after successful provisioning, or after stored bytes were tampered with
- **THEN** a fresh valid check reuses the store silently, while tampering offers reinstallation without blocking the app and no success bit skips validation

#### Scenario: User data never becomes package input
- **WHEN** the author has provisioned local data and builds any supported consumer
- **THEN** neither the archive, original/converted data, selection, provisioning result nor user-data digests are read into portable artifacts or reports

### Requirement: Optional help opens only the immutable host-declared HTTPS destination

The native parser SHALL accept optional helpLink only with the same strict text and HTTPS validation as the shared declaration parser. The trusted dialog SHALL request help without a target operand. The host SHALL open only its immutable validated declared URL in the default system browser. Absent help, malformed operands, foreign frames and stale sessions SHALL grant no opening authority. Existing navigation and popup restrictions SHALL remain intact.

#### Scenario: Declared link
- **WHEN** the current trusted dialog activates an optional valid help link
- **THEN** an injected opener receives exactly the immutable host-declared HTTPS URL, and production opens it externally rather than navigating the host window or creating a host popup

#### Scenario: Strict native and shared validation parity
- **WHEN** help metadata exceeds the shared bounds or contains unknown keys, markup/control caption text, a relative or non-HTTPS URL, credentials, whitespace, backslashes, controls or malformed escapes
- **THEN** both parsers reject it and no browser operation is invoked

#### Scenario: Missing link or forged renderer target
- **WHEN** help is absent or a renderer sends a URL, a non-null target operand or a request from a foreign/stale frame
- **THEN** the operation opens nothing, cannot replace the declaration and cannot bypass ordinary navigation or popup restrictions
