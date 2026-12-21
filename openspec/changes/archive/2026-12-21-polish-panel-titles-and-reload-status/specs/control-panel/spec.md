## MODIFIED Requirements

### Requirement: Collapsed Settings shows sections as tabs

The lower settings card in Run, Publish and Build SHALL show one applicable section at a time when collapsed. Tabs SHALL default to RUNTIME, MOUSE, HANDS, DEBUG and RENDER where applicable. Expanded, the visible sections SHALL stack in tab order: the first tab labels the card, and each later tab labels its section. Only the chevron SHALL toggle collapse. A separate Application card SHALL follow in either view, without an Application tab or divider in the settings card.

#### Scenario: Reorder tabs
- **WHEN** the person reorders a visible Runtime tab and reloads
- **THEN** browser-local order is restored in both views and Application remains below Runtime outside the drag sources and drop targets
- **AND** a temporarily hidden tab retains its saved place when it becomes applicable again

#### Scenario: Expand with Hands first
- **WHEN** the person moves Hands above Runtime and expands the settings card
- **THEN** the card title is Hands, with no duplicate Hands heading above its fields, and Runtime has its own heading above its fields
- **AND** the Hands adjustment control remains available

#### Scenario: Expand after the leading section becomes unavailable
- **WHEN** the leading saved section is hidden and the person expands the settings card
- **THEN** the card title uses the first visible section's tab label, and later sections each keep their own heading

#### Scenario: Publish after a Headset build
- **WHEN** the person switches from Build to Publish or Run
- **THEN** Runtime and Application remain present and use the active Run platform regardless of the Build card's package target

#### Scenario: Keyboard and focus
- **WHEN** a person navigates compact Runtime and opens the Run preset menu by keyboard
- **THEN** Left and Right navigate visible tabs, Home and End reach the first and last visible tabs, and the preset menu supports Arrow keys, Enter and Escape with visible focus and focus returned to its trigger on dismissal
- **AND** the expanded Application controls remain in the page's ordinary focus order outside Runtime's tablist

#### Scenario: Reload with an obsolete selection
- **WHEN** compact Runtime opens with App or a former library or controller tab remembered
- **THEN** the first visible Runtime tab is selected and remembered instead, and Application remains visible below it

### Requirement: Short maintenance labels

Inline maintenance items SHALL read Rebuild and Update, each in its own colour while needed, with the full reason available on hover. Manual Restart SHALL appear only under More when needed. Progress dialog logs SHALL keep one fixed height while output streams in.

#### Scenario: Rebuild required

- **WHEN** the host must be rebuilt
- **THEN** the status bar's Rebuild shows in its colour and its hover text names why

### Requirement: Capitalised status captions

Rebuild and Update in the status bar, the manual Restart action in More and every run status SHALL use capitalised captions.

#### Scenario: Outdated panel
- **WHEN** the panel's server code changed after it started
- **THEN** More offers Restart, and no Restart badge appears in the status bar

### Requirement: Maintenance status bar

Maintenance SHALL prioritise Restart, then Rebuild, then Update. Restart SHALL appear only in More; the bar SHALL show at most one inline chip, Rebuild or Update. Pending unswapped browser assets SHALL count as Restart needed. A failed Update SHALL NOT change priority; an active Update SHALL block Restart and Rebuild. Blocked actions SHALL be disabled with a reason. Inline chips SHALL keep distinct colours and hover reasons. Maintenance actions SHALL NOT appear in the header or its menu.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** no maintenance action shows, and the bar keeps its height and console items

#### Scenario: Update available
- **WHEN** new commits are available but no restart or rebuild is needed
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the latest Update failed and higher-priority work is needed
- **THEN** only the highest-priority action is offered, without a second inline chip beside Update

#### Scenario: Rebuild needed
- **WHEN** host sources changed, no restart is needed and Update is available
- **THEN** only Rebuild shows, with its reason on hover, and clicking it starts Rebuild

#### Scenario: A failed Rebuild can be recovered by Update
- **WHEN** the latest maintenance attempt was a failed Rebuild, Restart is not needed, and an available Update can run
- **THEN** Update is the only chip so it can pull the fix and rebuild; when Update is blocked, Rebuild keeps priority

#### Scenario: Jobs history is cleared during recovery
- **WHEN** the person clears finished Jobs after a failed Rebuild and Update is still the available recovery
- **THEN** the cleared jobs disappear from history but the only maintenance chip is still Update, including after a page reload in the same panel session
- **AND** an older jobs snapshot cannot restore a cleared job or change the visible chip, while a later maintenance attempt supersedes the earlier one for priority

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** More offers Restart without an inline badge, and choosing it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap
- **THEN** More offers Restart with Panel files changed as its reason until a fresh document loads

#### Scenario: Rebuild and browser assets both pending
- **WHEN** components need a rebuild and a browser-asset change needs a restart
- **THEN** More offers Restart without an inline badge, and Rebuild shows inline once Restart is satisfied if still needed

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed, or Update is active while Restart or Rebuild is needed
- **THEN** the action is disabled with the blocking reason in its menu or hover text

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Rebuild while host sources changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without reloading the page once its replacement loads. Changed page files SHALL swap the page once idle, preserving its view and using the quiet-restart label without restarting the server. A failed stylesheet swap SHALL retain the existing Restart fallback. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had and More offers Restart

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the page swaps automatically with the reload label, without restarting the server or showing an inline Restart badge

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the page waits while the job is starting and swaps after interaction is idle

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** an open dialog delays the swap, and typed input remains intact after it

#### Scenario: Change detection stays shared
- **WHEN** a panel browser asset changes in developer mode
- **THEN** existing stream listeners still receive the asset-change signal, which the reload client uses for stylesheet replacement or an idle page swap

#### Scenario: Stylesheet not loaded on this page
- **WHEN** a changed stylesheet has no matching loaded link or import
- **THEN** More offers Restart rather than silently dropping the change

#### Scenario: Pending files survive status refreshes
- **WHEN** server freshness polling or an Apps state push reports no server restart needed after a stylesheet cannot be swapped
- **THEN** the current document's stylesheet Restart flag remains set

#### Scenario: Explicit Restart loads fresh assets
- **WHEN** a server-code change requires Restart while browser page assets are also pending
- **THEN** the explicit Restart still restarts the server and loads the fresh assets

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified

### Requirement: Development subprocesses do not open consoles

On Windows, development startup and in-place Restart SHALL spawn serving children hidden without a new visible console, while preserving inherited output streams. Preparation and native-build subprocesses SHALL use hidden process paths too. Adopting launcher implementation changes MAY require a clean wrapper relaunch; ordinary Restart SHALL keep its existing child-only lifecycle and snapshot lease.

#### Scenario: Hidden development start
- **WHEN** a development wrapper starts its serving process on Windows
- **THEN** no new visible Node, Windows Terminal, OpenConsole or conhost window appears and output continues to its terminal or log

#### Scenario: Replacement server after Restart
- **WHEN** the person chooses Restart from More in that development panel
- **THEN** the replacement server uses the same hidden spawn options, the browser loads fresh files and no console window appears

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left before the maintenance action. It SHALL open a menu containing Rebuild all and, only when needed, Restart. An unavailable action SHALL be disabled with its reason. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** More stays in place; Restart is offered inside it or the highest-priority needed Rebuild or Update label appears after it

### Requirement: Restarts are quiet

No panel restart path (manual Restart from More, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away, one status-bar label reading `Reloading...` SHALL appear beside More, and the page SHALL stay visible, scrollable and readable. A restart that would stop a running app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready and the label clears without an inline Restart badge
- **AND** the label uses the console labels’ text size, with a square spinner sized to one em

### Requirement: Restart and Quit protect publication jobs

Restart and Quit SHALL refuse while a publication job is queued or running, including after reading the request body and when confirmation is present. A refusal SHALL leave the job and panel running. After accepting Restart or Quit, the panel SHALL refuse new publication jobs until shutdown.

#### Scenario: Confirmed shutdown during publication
- **WHEN** a publication job is queued or running and the person requests Restart or Quit with confirmation
- **THEN** the panel asks them to wait for publication to finish and neither shuts down nor cancels the job

#### Scenario: A publication starts while the request body is being read
- **WHEN** a publication becomes active between the start of reading a Restart or Quit request and its admission decision
- **THEN** the panel refuses that shutdown and leaves the publication active

#### Scenario: Publication arrives after shutdown is accepted
- **WHEN** a publication reaches job admission after the panel has accepted Restart or Quit
- **THEN** the panel refuses the new publication without starting a job

#### Scenario: Status-bar Restart while publishing
- **WHEN** the panel offers Restart in More during an active publication
- **THEN** the control remains visible but unavailable with a publication-specific reason
- **AND** when the last active publication ends, normal Restart and Quit behavior resumes

### Requirement: Apps choose their rendering in Settings

The Settings card SHALL show Anti-aliasing, Render scale, Quality (Low, Medium, High, or Custom state) and Ambient Occlusion (Off, Half, Full) in Render for non-headset apps. It SHALL preserve unset legacy defaults and explicit choices until changed, and carry the selected settings to runs, packages and publications. The Anti-aliasing menu SHALL list Off first and Auto second, followed by MSAA 2x, MSAA 4x, MSAA 8x, FXAA and SMAA in that order. Run-scoped changes SHALL be temporary.

#### Scenario: A choice reaches the next run

- **GIVEN** the user chose FXAA and 150% for an app
- **WHEN** the app runs in a browser or on the desktop, or is packaged
- **THEN** the run or package uses FXAA at render scale 1.5

#### Scenario: Defaults are not stored

- **GIVEN** the app has no explicit quality preset or ambient occlusion override and its own Anti-aliasing is Auto and its Render scale is 100%
- **WHEN** the user returns Anti-aliasing and Render scale to those inherited values
- **THEN** the manifest keeps no user rendering override
- **AND** a later change to the app's settings appears without a panel edit

#### Scenario: Quality and ambient occlusion round trip

- **WHEN** the user saves High and explicitly selects Off in an idle app's Render settings
- **THEN** reloading the panel shows Custom and Off, and the next run, package or publication carries High's profile and the Off override without treating Off as unset

#### Scenario: An explicit scale can override the preset

- **WHEN** the user chooses 100% in a preset with a different scale
- **THEN** the manifest persists the explicit scale and the setting stays at 100% after reload

#### Scenario: Live edits do not persist

- **GIVEN** an authorized run has saved rendering choices
- **WHEN** the user changes Quality or Ambient Occlusion during the run, then stops it
- **THEN** the running view receives the temporary change, the manifest and published or packaged output remain unchanged, and the next run uses the saved choices

#### Scenario: Invalid fields are rejected

- **WHEN** an idle save or live update submits an unknown quality or ambient occlusion value
- **THEN** the panel reports the invalid field and keeps the existing choices

#### Scenario: Off and Auto lead the Anti-aliasing list

- **WHEN** a person opens Anti-aliasing in Render
- **THEN** Off and Auto are the first two options without changing the current selection
- **AND** Ambient Occlusion still offers Off, Half and Full

### Requirement: Render shows effective values and complete quality presets

The panel SHALL show known effective Ambient Occlusion, Anti-aliasing and Render scale as ordinary selected values, without inheritance wrappers. When any field is unknown, it SHALL select its display default: Off for Ambient Occlusion and Anti-aliasing, and 100% for Render scale. Display defaults SHALL NOT be saved or counted as evidence that a quality preset matches. Quality SHALL show the preset matching all three values or a non-actionable Custom state. Selecting a named preset SHALL apply all three preset values together. Reset to defaults in the Settings header's Run preset menu SHALL restore app rendering as part of the portable reset. Render SHALL NOT offer a separate Reset rendering action.

#### Scenario: An app's effective settings match a preset

- **GIVEN** the app declares or reports Half, MSAA 2x and 100% and the user has not overridden them
- **WHEN** the Render tab opens
- **THEN** it shows Medium, Half, MSAA 2x and 100% without storing a preset or per-field choice

#### Scenario: Inheriting and changing a preset

- **GIVEN** Medium is applied and Ambient Occlusion and Render scale are inherited from it
- **WHEN** the user chooses High
- **THEN** the three fields show High's values without creating per-field overrides

#### Scenario: A custom combination returns to a preset

- **GIVEN** Medium is applied
- **WHEN** the user changes any of its three values to a value that does not match any preset combination
- **THEN** Quality shows Custom, which cannot apply a setting
- **AND** choosing Medium again clears the differing field override and restores the entire Medium combination

#### Scenario: Known settings do not match a preset

- **WHEN** the effective combination does not match a named preset
- **THEN** Quality shows Custom and the three known values remain selected normally

#### Scenario: Information is unavailable

- **GIVEN** a selected app has no reliable information for an unset field
- **WHEN** the Render tab opens
- **THEN** that field shows its display default, Quality shows Custom, and known fields are still displayed
- **AND** when there is no selected app the panel shows no stale Render values

#### Scenario: Reset restores the app's settings

- **GIVEN** the stopped app has a selected Quality preset, individual rendering overrides and another portable Run choice
- **WHEN** the user chooses Run presets → Reset to defaults in the Settings header
- **THEN** the current app's active platform loses the Quality selection and field overrides along with its other portable choices, and Render follows the app again without saving copies of its values
- **AND** named presets, other platforms' portable choices and the app's authored settings remain unchanged

#### Scenario: Reset removes the last Debug layout

- **GIVEN** Desktop has a selected Debug layout and the app's Debug Overlay is on
- **WHEN** Reset to defaults removes the last selected Debug layout
- **THEN** the panel also saves the app-local Debug Overlay setting as off
- **AND** selecting a layout again does not turn Overlay back on

#### Scenario: A single field can still follow its source

- **WHEN** the user chooses Clear override for one overridden rendering field
- **THEN** that field follows its Quality preset or the app again without clearing other choices

#### Scenario: No separate reset during a run

- **WHEN** the user makes temporary Render edits while the app runs
- **THEN** Run presets stays locked and there is no action to clear all rendering choices at once
- **AND** Stop discards temporary edits and restores the saved settings rather than resetting them to defaults

### Requirement: First tabs identify their cards

When Runtime or Application is folded, its first tab SHALL be named Runtime or App, respectively. The expanded Application card SHALL also be titled App. When either card is expanded, its first section SHALL have no General subheading.

#### Scenario: Folded Runtime
- **WHEN** the Runtime card is folded
- **THEN** its General section tab is named Runtime

#### Scenario: Folded Application
- **WHEN** the Application card is folded
- **THEN** its General section tab is named App

#### Scenario: Expanded first sections
- **WHEN** either card is expanded
- **THEN** its first section has no General subheading, and the Application card heading reads App

## ADDED Requirements

### Requirement: Build Embedded aligns with Run Dev server

When Build offers Embedded, its toggle SHALL align to the right edge of the Platform row, like Run’s Dev server, without changing how the toggle works.

#### Scenario: An app offers Embedded on Build
- **WHEN** a person opens Build and there is room on the Platform row
- **THEN** the platform choices stay on the left and Embedded sits on the right, at the same edge as Dev server on Run.
