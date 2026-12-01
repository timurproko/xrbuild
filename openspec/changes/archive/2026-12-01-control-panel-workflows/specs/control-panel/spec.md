# Spec Delta

## MODIFIED Requirements

### Requirement: Cancel a running rebuild

Update and host Rebuild SHALL offer Cancel and stop only their owned process trees and later steps. Cancellation SHALL end as cancelled, not failed, after owned cleanup finishes. It SHALL preserve retry state without rolling back completed disk changes or restarting the panel. Unsupported job kinds SHALL refuse this cancellation action.

#### Scenario: Cancelling a rebuild
- **WHEN** the person presses Cancel while the host rebuilds
- **THEN** its process tree stops, no further build step starts, and the job ends as cancelled after cleanup
- **AND** the dialog retains its last header and Cancel label while cleanup drains, then closes; a later Rebuild can retry unfinished work

### Requirement: Per-app hand preset choice

Every app SHALL show Settings with a Hands Preset choice above component settings. It SHALL list named Hands presets in persisted order without a separate Default entry, stay locked during a run, and save explicit choices by stable id in the workspace manifest or embedded app's personal run settings. Missing, deleted or legacy default references SHALL resolve without rewriting saved settings.

#### Scenario: App without a choice
- **WHEN** an app has never had a hand preset chosen
- **THEN** its control shows and operations use the first named preset visible in Hands, or the editable base profile when none exist
- **AND** opening settings or resolving the profile does not create or rewrite app settings

#### Scenario: Choosing a preset
- **WHEN** the person actually chooses a different listed preset
- **THEN** its stable id is saved with the app's settings and displayed after reload

#### Scenario: App without component settings
- **WHEN** an app exposes no component settings
- **THEN** its Settings tab still contains the Hands Preset choice

#### Scenario: Chosen preset no longer exists
- **WHEN** an app refers to a deleted preset
- **THEN** it uses the first named Hands preset, or the base profile if none exist, without invalidating or rewriting the saved reference

#### Scenario: Embedded app
- **WHEN** the person chooses a preset for a read-only embedded app
- **THEN** only that app's personal run settings change and product sources remain untouched

#### Scenario: Matching Hands order
- **WHEN** Hands has named presets in a persisted order, regardless of the hidden base entry's position
- **THEN** the app dropdown lists exactly those named presets with the same names and order and no separate Default entry

#### Scenario: Legacy or missing reference
- **WHEN** an app has no saved choice, the legacy default id or a deleted reference
- **THEN** it displays and resolves the first visible named preset without migrating or rewriting its manifest or personal settings

#### Scenario: No named presets
- **WHEN** no named presets exist
- **THEN** the dropdown has no selectable entries and shows a disabled No presets placeholder, while operations retain the existing editable base-profile fallback

#### Scenario: Live tuning after legacy resolution
- **WHEN** an app starts through a legacy or unset reference
- **THEN** Hands controls the resolved launch profile and its disabled icon-only preset control identifies the concrete preset and app through its accessible name, not visible name text

### Requirement: App preset applies at start to run, publish and package

Starting, publishing or packaging SHALL resolve the app's hand preset once to its skeleton provider and Transform and Display values. Managed desktop runs SHALL also use its Mesh configuration. Missing or legacy choices SHALL use the first named Hands preset, or the base profile when none exist, without a notice or settings rewrite. Built outputs SHALL retain their embedded snapshot under existing target processing capabilities, regardless of later preset edits.

#### Scenario: Direct run
- **WHEN** an app with a chosen preset starts from Apps
- **THEN** it uses that preset's skeleton provider and values rather than the idle editor's selection

#### Scenario: Package for a station platform
- **WHEN** an app with a chosen preset is packaged for a platform plugin
- **THEN** the package freezes its skeleton provider and Transform and Display values for use without the panel

#### Scenario: Preset edited after packaging
- **WHEN** the preset changes or is deleted after packaging
- **THEN** that package retains its build-time snapshot

#### Scenario: Packaged app opened from a packaged Launcher
- **WHEN** a packaged app opens from a packaged Launcher
- **THEN** it uses its own package's embedded preset snapshot

#### Scenario: Publish
- **WHEN** an app with a chosen preset is published
- **THEN** the published app carries that preset's Transform and Display values, without enabling mesh processing in web builds

#### Scenario: Missing preset at start
- **WHEN** the chosen preset is absent when an operation starts
- **THEN** the first named Hands preset, or the base profile if none exist, is resolved without a message, toast, log line or settings rewrite

## ADDED Requirements

### Requirement: Shortcut conflict dialog matches maintenance progress

The shortcut's occupied-port dialog SHALL use the maintenance spinner, title and subtitle, a borderless themed log and an accessible inset copy icon. Keep it running and primary Stop and switch SHALL share one right-aligned row. Visible Core and Startup log path lines SHALL be omitted without changing consent or copied diagnostics.

#### Scenario: Another program holds the port
- **WHEN** startup asks permission to stop another port holder
- **THEN** the dialog uses shared log/copy treatment and keeps both actions on one row, including a narrow viewport

### Requirement: Port switching omits the setup continuation hint

After Stop and switch is chosen, startup SHALL omit the setup-continuation hint throughout the confirmed switch, including after reload.

#### Scenario: Confirmed switch is in progress
- **WHEN** startup is stopping the confirmed holder or starting the selected panel
- **THEN** no hint claims setup keeps running after the tab closes, including after reloading the progress page

### Requirement: Maintenance cancellation stops owned work safely

Updating and Rebuilding SHALL show Cancel opposite Autoclose from dialog open, disabled until cancellation is available. Clicking it SHALL disable it without changing its label or the current header. Repeated actions SHALL share the pending operation. Cancel SHALL stop owned work and later phases, retain safe retry and end as cancelled only after cleanup; unrelated processes and panel activation SHALL remain untouched.

#### Scenario: Cancel during fast-forward
- **WHEN** Cancel is chosen during Update's Pull step
- **THEN** the owned Git process tree stops, no later repository or build step starts, and interrupted checkout retains its recovery journal, index and user data for retry

#### Scenario: Cancel during a build or dependency setup
- **WHEN** Cancel is chosen during a rebuild or package-manager command
- **THEN** that command and descendants stop, owned cleanup completes and unfinished work remains retryable before the dialog closes with a cancelled result

#### Scenario: Prerequisite check is still pending
- **WHEN** a maintenance dialog opens before job admission
- **THEN** Cancel is visible and disabled in its final position and enables without a layout shift when cancellation becomes available

#### Scenario: Repeated action during preflight
- **WHEN** the same maintenance action is invoked during its pending prerequisite check and later cancelled
- **THEN** only one check and one job occur, no placeholder or follow-up phase reopens, and Jobs cards and filters classify it as cancelled rather than failed

#### Scenario: Owned cleanup is still pending
- **WHEN** cancellation is requested but owned cleanup has not finished
- **THEN** Cancel stays disabled and labelled Cancel, the last title/subtitle remain unchanged and closure waits for the cancelled result

#### Scenario: Cancellation cannot be requested
- **WHEN** the server rejects or cannot receive a Cancel request
- **THEN** the dialog reports the error and remains open with another cancellation attempt available rather than falsely reporting cancellation

### Requirement: Isolated development workspace launch

An explicit development command SHALL run this core with an independent copy of workspace plugins, settings, built native assets, declared installed hand-processing runtimes and projects. It SHALL preserve source files, Git state and existing panels, refuse Update in snapshot mode, and keep development settings and generated state local without automatic write-back.

#### Scenario: Existing workspace with installed integrations
- **WHEN** an isolated development panel is launched using an existing workspace
- **THEN** copied plugin/project entries and compatible installed assets are discoverable, and settings writes affect only the snapshot

#### Scenario: Unsafe destination or links
- **WHEN** the destination overlaps its source or preparation encounters outside/cyclic filesystem links
- **THEN** preparation refuses without changing the source or replacing an existing snapshot

#### Scenario: Another panel is running
- **WHEN** the selected port is occupied
- **THEN** the development command refuses without stopping, switching or opening that panel

#### Scenario: Update requested
- **WHEN** Update is requested from a snapshot panel
- **THEN** it refuses before fetching, pulling or rebuilding either repository and directs the developer to explicit snapshot refresh

### Requirement: Development snapshot freshness and reuse

Ordinary development launches SHALL reuse snapshot files and settings without recopying assets and warn when source plugins differ. Explicit refresh SHALL prepare current source content and retain the prior snapshot as a reported backup. Preparation and running launches SHALL exclude concurrent refresh, including through an in-panel restart.

#### Scenario: Relaunch unchanged snapshot
- **WHEN** a prepared snapshot launches without refresh
- **THEN** settings and asset files remain unchanged and no workspace or runtime payload is recopied

#### Scenario: Source plugin changes
- **WHEN** source plugin files are added, removed or changed
- **THEN** the command warns that the snapshot is stale and names the refresh flag without replacing development edits

#### Scenario: Explicit refresh
- **WHEN** explicit refresh is requested while the snapshot is idle
- **THEN** current source content is prepared, the old snapshot remains at a reported backup path and the refreshed copy starts

#### Scenario: Restart keeps the snapshot
- **WHEN** the development panel restarts in place
- **THEN** the launcher retains the snapshot lease and restarts the child with the same copied workspace and isolated home, without refreshing assets or settings

### Requirement: Browser preview runtime notices

Browser app previews SHALL present runtime status through shared dismissible bottom-right toasts instead of a full-width status bar. Preview notice styling SHALL remain isolated from app styling. Replacement and clearing SHALL remain correct while notice assets load. Standalone runtimes SHALL retain an independent fallback without depending on panel assets.

#### Scenario: Browser preview has no WebXR hand support
- **WHEN** a preview reports unsupported browser hand input
- **THEN** a bottom-right Hand unavailable toast shows explanatory text and a dismiss action without adding a full-width bar

#### Scenario: Runtime notice lifecycle
- **WHEN** another status arrives, XR entry succeeds or the runtime disposes
- **THEN** the previous notice is replaced or cleared, including during lazy asset loading and after dismissal

#### Scenario: Preview styling and fallback
- **WHEN** direct or wrapped previews display a notice, or standalone apps have no preview host
- **THEN** previews retain the app's layout/styles and shared themed notice bounds, while standalone apps retain readable independent notice behavior

#### Scenario: Separate development origin
- **WHEN** a managed browser preview loads its app from a separate loopback dev-server origin
- **THEN** early runtime notices use the same dismissible shared toast through the owning wrapper without requiring panel assets in the app
- **AND** replacement, clear and page exit retire the owned notice, while wrong frame, origin, route, token or session messages cannot display or clear it

### Requirement: Plugin Settings requires visible controls

Plugins SHALL omit Settings when no renderable controls exist, including shortcut-only Debug metadata. Visible runtime, panel and configuration controls SHALL retain their settings and save behavior.

#### Scenario: Debug has no visible settings
- **WHEN** Debug contains only hidden shortcut metadata
- **THEN** no empty Settings card, heading or divider appears

### Requirement: Debug chart identity

Debug SHALL use the chosen Part Alternation Mark emoji, U+303D with U+FE0F, only in the Plugins list and header through the shared Hands glyph/font/tint path at 23px and 38px. It SHALL NOT substitute a custom chart SVG. Debug navigation SHALL remain aligned plain text without an icon.

#### Scenario: Debug appears across panel surfaces
- **WHEN** Debug appears in Plugins and its navigation entry is opened
- **THEN** list/header icons show the chosen tinted zigzag while navigation remains aligned icon-free text
