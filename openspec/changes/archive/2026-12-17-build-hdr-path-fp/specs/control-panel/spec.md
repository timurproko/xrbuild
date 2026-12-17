# Control panel delta

## ADDED Requirements

### Requirement: Slow plugin discovery keeps the panel usable

The panel SHALL keep the page and job status usable during plugin discovery. Read-only data SHALL remain available from independent or provisional sources, or wait for fresh services without the mutation deadline. A provisional read or discovery-only refusal SHALL show a non-blocking Checking plugins notice and refresh automatically. Mutations requiring fresh services SHALL remain gated and SHALL NOT be replayed automatically.

#### Scenario: Discovery runs past the deadline during Build
- **WHEN** a Build, Rebuild or package job is active and discovery is still in flight beyond the mutation deadline
- **THEN** the panel shell, the project list, the package list and Jobs remain usable and discovery does not show the generic error modal
- **AND** service-dependent execution does not use a provisional snapshot

#### Scenario: Discovery settles
- **WHEN** the current discovery check settles after a provisional response
- **THEN** the notice clears and the affected views refresh in place, without waiting for the job to finish

#### Scenario: An older server refuses a read
- **WHEN** an older panel process answers a read with a discovery-in-progress refusal
- **THEN** the browser retains the rendered page, shows Checking plugins, and retries the read with backoff

#### Scenario: An action needs fresh services
- **WHEN** a fresh-service action reaches its discovery deadline
- **THEN** the action refuses with instructions to wait and retry, without repeating the action or suggesting a restart merely for slowness

#### Scenario: Build after a refused Run setting edit
- **WHEN** an edit is refused during discovery and Run settings are still refreshing
- **THEN** the setting rolls back and Build submits the last acknowledged receipt without waiting for either refresh, subject to normal server admission
- **AND** a late recovery response cannot replace a newer completed reload

#### Scenario: An announced Run settings refresh stalls
- **WHEN** an action needs a receipt after a change notification and its Run settings refresh has not finished within the one-second wait
- **THEN** the panel uses the last acknowledged receipt for normal server validation and completing the read never replays the action

### Requirement: Closing a fullscreen app asks for confirmation

The X SHALL open a centred confirmation rather than close directly. The confirmation SHALL be raised in 3D without hiding the world, suspend app UI as complete groups, and accept mouse, hand poke and hand-ray presses. Cancel SHALL have initial focus. Dismissal SHALL restore the same UI and block the dismissing gesture from reaching the app.

#### Scenario: Confirm for a station to restart the app
- **WHEN** a user opens confirmation and presses Confirm in a fullscreen station package
- **THEN** the runtime requests native host closure once without restoring the suspended UI

#### Scenario: Cancel or dismiss
- **WHEN** the user chooses Cancel, presses Escape, or clicks the backdrop
- **THEN** confirmation dismisses, the previously visible app UI returns in the same state, and the owned gesture cannot operate the app

#### Scenario: An existing fingertip overlaps a button as the sheet opens
- **WHEN** the sheet opens underneath a stationary fingertip
- **THEN** the finger cannot press a button until the sheet stops moving and the finger exits and re-enters its press zone

#### Scenario: A key is held through modal takeover or dismissal
- **WHEN** the modal takes over while the app holds a key, or a key first claimed by the modal or its dismiss guard remains held
- **THEN** the original app key target receives a matching release at takeover, while modal-owned repeats and physical releases cannot reach the app

#### Scenario: Composed app UI is suspended
- **WHEN** the confirmation opens over UI with detached hint art, captions, or graphs present
- **THEN** the full UI groups are hidden in both eye views while the world remains visible, and the dialog has its own disparity while the X stays at the screen plane

### Requirement: Panel errors use a shared copyable dialog

The panel SHALL use a shared error dialog for generic errors and failed Updates, with a title, short explanation, copyable monospace diagnostics and Close. Failed Updates SHALL also offer Retry. The detailed text SHALL NOT be repeated in a tooltip. The design system and its Dialogs gallery SHALL document and demonstrate the same component.

#### Scenario: An Update reports many conflicting files
- **WHEN** Update fails because incoming changes would overwrite several local files
- **THEN** Update needs attention offers Retry and Close, with a short recovery summary and complete Core, Workspace and pending details in the copyable block
- **AND** the copy action includes every reported conflicting file without truncation

#### Scenario: A generic action error opens the shared dialog
- **WHEN** an action has a real error that does not have a dedicated recovery flow
- **THEN** Something went wrong uses the same component with accessible Close and Copy actions and its original diagnostic text

#### Scenario: A generic failure arrives during Update recovery
- **WHEN** an Update error is open and a generic error arrives
- **THEN** Update diagnostics and actions remain available until dismissed, and the generic error is presented afterwards

## MODIFIED Requirements

### Requirement: Update results are concise and detailed output is not repeated

A completed Update SHALL show its outcome. Successful results SHALL keep short repository lines with seven-character revisions and at most one next-action line. Failed results SHALL use the shared error dialog with concise recovery text and complete copyable details. The panel SHALL expose Restart when activation cannot proceed automatically. Full revisions and steps SHALL remain in job output, with one terminal summary.

#### Scenario: Complete success
- **WHEN** all repository updates and required follow-up succeed without requiring restart
- **THEN** the title says Updated successfully, or Already up to date when nothing moved, and one line names only the repositories that moved with seven-character commits, omitting full hashes and command output

#### Scenario: Partial success
- **WHEN** core updated but a genuine workspace source conflict remains
- **THEN** Update needs attention briefly explains the conflict and preserves Core success, Workspace refusal with all conflicting paths, and recovery or pending activation guidance in the details

#### Scenario: Failed Update still requires restart
- **WHEN** a failed Update result requires a restart to load updated code
- **THEN** its dialog offers Restart without removing Close or Retry, and it restarts only after an explicit Restart press

#### Scenario: Blockers require distinct recovery
- **WHEN** Update fails because a branch diverged, dirty source blocks a pull, or fetching failed
- **THEN** the result names the actual problem and gives its specific recovery action instead of a generic instruction to resolve repository issues

#### Scenario: Local defaults retained
- **WHEN** upstream settings or a generated workspace lock were skipped to preserve local user data
- **THEN** the workspace line concisely names the skipped defaults, and at most one next-action line explains inspection or adoption together with any restart or deferred work

#### Scenario: Job and CLI failure output
- **WHEN** an Update fails through the panel job runner or terminal command
- **THEN** output contains one full per-repository revision record and one terminal result, with a short failure envelope instead of replaying the summary or restart sentence multiple times

### Requirement: Passive remote updates share maintenance indicators

The panel SHALL check the core and selected workspace origin default branches at startup and every five minutes while idle, without fetching, pulling or changing repository files. Newly advertised commits SHALL make Update eligible under the maintenance priority, with its own colour and reason on hover. Clicking Update SHALL invoke the explicit Update action.

#### Scenario: Either repository has a new remote tip
- **WHEN** a successful lightweight query advertises a default-branch commit not present locally in either repository and no higher-priority action is needed
- **THEN** Update shows in the update colour and names the repository on hover

#### Scenario: Workspace settings change locally
- **WHEN** local project or preference files change without a new remote default-branch commit
- **THEN** those files neither produce nor clear Update availability

#### Scenario: Background job active
- **WHEN** startup or a periodic check becomes due while any job is queued or running
- **THEN** no remote check starts until the panel is idle and no background remote query overlaps a newly started job

#### Scenario: Remote unavailable
- **WHEN** a remote query times out, fails authentication or cannot connect
- **THEN** it ends silently without prompting, fetching, altering files or blocking the page and does not claim a successful fresh check

#### Scenario: No new remote commit
- **WHEN** the remote default-branch tip is already contained in local history or both roles resolve to the same checkout
- **THEN** existing local commits do not cause a false update indication and the identical checkout is queried only once per check

### Requirement: Maintenance status bar

Every panel page SHALL show at most one needed action at bottom-left: Restart, then Rebuild, then Update. Pending unswapped browser assets SHALL count as Restart needed. A failed Update SHALL NOT change priority; an active Update SHALL block Restart and Rebuild. Blocked actions SHALL be disabled with a reason. The actions SHALL keep distinct colours and hover reasons and SHALL NOT appear in the header or its menu.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** no maintenance action shows, and the bar keeps its height and console items

#### Scenario: Update available
- **WHEN** new commits are available but no restart or rebuild is needed
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the latest Update failed and higher-priority work is needed
- **THEN** only the highest-priority needed action shows, never a second chip beside Update

#### Scenario: Rebuild needed
- **WHEN** host sources changed, no restart is needed and Update is available
- **THEN** only Rebuild shows, with its reason on hover, and clicking it starts Rebuild

#### Scenario: A failed Rebuild can be recovered by Update
- **WHEN** the latest maintenance attempt was a failed Rebuild, Restart is not needed, and an available Update can run
- **THEN** Update is the only chip so it can pull the fix and rebuild; when Update is blocked, Rebuild keeps priority

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** only Restart shows in its colour, and clicking it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap
- **THEN** Restart is needed with Panel files changed on hover until a fresh document loads

#### Scenario: Rebuild and browser assets both pending
- **WHEN** components need a rebuild and a browser-asset change needs a restart
- **THEN** only Restart shows until it is satisfied, and Rebuild then shows if still needed

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed, or Update is active while Restart or Rebuild is needed
- **THEN** the visible action is disabled with the blocking reason on hover

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Activity console on every page

Every page with the status bar SHALL offer Jobs, Logs and Debug at the bar's right. Each SHALL open a full-width console drawer above the bar on that tab; the open tab's item SHALL close it. The drawer SHALL resize from its top edge between 160 pixels and 70% of the window, close with Esc or its Hide chevron, and remember its height, tab, open state and tab order. Apps SHALL have no activity column.

#### Scenario: Opening from the status bar
- **WHEN** the person clicks Logs on Apps, Hands or Cameras
- **THEN** the drawer opens on Logs above the status bar, and clicking Logs again closes it

#### Scenario: Jobs and errors waiting
- **WHEN** jobs are queued or running, or an error line arrives while Logs is not shown
- **THEN** Jobs shows how many are active and Logs shows a red dot until the Logs tab is seen

#### Scenario: Job link
- **WHEN** a page opens with `?job=` naming a retained job
- **THEN** the drawer opens on Jobs with that job's output expanded and in view, letting its state through the state filter

#### Scenario: Reordered tabs
- **WHEN** the person drags Jobs after Debug in the drawer
- **THEN** the status bar shows Logs, Debug, Jobs, and every page keeps that order after a reload

#### Scenario: Empty tabs
- **WHEN** a tab has nothing to show, such as no jobs yet
- **THEN** one short plain note sits centred in the drawer, with no box around it

#### Scenario: Toolbar end
- **WHEN** Jobs or Logs is shown
- **THEN** the toolbar ends with Clear (an X) right before Hide (a chevron), all one shared height

#### Scenario: Content under the drawer
- **WHEN** the console opens or resizes while the workspace or current tab has overflow
- **THEN** the workspace and active drawer tab scroll independently without adding a document scrollbar
- **AND** closing the drawer restores ordinary page scrolling at the previous position where possible

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL always show a More button with vertical dots at its far left before the maintenance action. It SHALL open a menu containing only Rebuild all, disabled with its reason while a rebuild cannot start. The header menu SHALL NOT offer Rebuild all.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild all
- **THEN** a full rebuild starts as it did from the header menu

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** the highest-priority needed label appears after the More button, which stays in place

### Requirement: Rebuild stays in the status bar

While Publish and Build are locked until a rebuild, Rebuild SHALL remain needed in the status bar after the rebuild toast is closed, subject to the maintenance priority.

#### Scenario: Closing the Rebuild toast
- **GIVEN** plugin services changed and Build shows Locked until rebuild, with no Restart needed
- **WHEN** the person closes the Rebuild toast
- **THEN** the status bar still shows Rebuild, and pressing it starts the rebuild

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes without a Restart needed failure, and the panel either loads the changed plugin services in place or shows Restarting and restarts by itself when they cannot be swapped

### Requirement: Apps can show a close X

The panel SHALL offer Debug > Close button per app, off by default and saved so packages carry it. When enabled on a fullscreen native-host run, a trusted mouse SHALL reveal the top-right X; hands SHALL pass through it. The X SHALL appear at screen depth in both eyes, and its glyph, hit area and insets SHALL scale with physical output height. The launcher return control SHALL remain separate.

#### Scenario: A station build closes for the agent to restart it
- **WHEN** a fullscreen station package has Close button on and the user clicks the X with the mouse
- **THEN** the X opens confirmation; only Confirm requests host closure so the station agent can start it again

#### Scenario: Mouse activity and idle fade
- **WHEN** the trusted mouse moves, then hovers the X or becomes idle
- **THEN** the X shows in grey, brightens and enlarges the glyph alone on hover, and fades after two idle seconds outside confirmation

#### Scenario: Full HD and 4K output
- **WHEN** the fullscreen output is 1080 or 2160 device pixels tall in mono, SBS or woven stereo
- **THEN** the 24-pixel glyph, 2-pixel stroke, 48-pixel target and 20-pixel insets use their base sizes at 1080 and double at 2160, regardless of browser pixel ratio

#### Scenario: Display changes
- **WHEN** the reported viewport height or device pixel ratio changes
- **THEN** the X is resized using physical output height divided by 1080, clamped to 1×–3×, without resizing the confirmation panel

#### Scenario: Not offered where closing cannot work
- **WHEN** the app runs in a browser, a windowed desktop run, or an icon render with Close button on
- **THEN** no close X is shown

#### Scenario: Turning it off overrides the app's own default
- **GIVEN** the app's code turns the close X on
- **WHEN** the user switches Close button on and then off and runs the app fullscreen
- **THEN** no close X is shown

#### Scenario: A package that opens the published app carries the choice
- **GIVEN** a fullscreen Desktop package with Embed off, built after Close button changed since the last publication
- **WHEN** the package opens the published app
- **THEN** the close X follows the package's choice, carried in the address it opens
