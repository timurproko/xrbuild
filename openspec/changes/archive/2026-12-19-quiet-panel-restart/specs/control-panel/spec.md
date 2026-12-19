## MODIFIED Requirements

### Requirement: Restart is one continuous transition

A panel restart SHALL open no dialog. From the moment it starts until the page is ready again, the page SHALL stay visible and readable with one status-bar label, Reloading automatically…, and SHALL show no Loading card or partly loaded page in between.

#### Scenario: Restarting gives way to the ready page
- **WHEN** the user restarts the panel and the new page's data is still loading after the reload
- **THEN** the label stays, no dialog or Loading card shows, and the label goes once the page is ready

### Requirement: Restart keeps the page consistent

While restarting, pages SHALL preserve loaded plugin lists on refused refreshes and suppress transient request errors. A responsive snapshot preparer SHALL keep Restart waiting with its named step beyond the missing-server allowance, and only an explicit preparation failure or absence of both preparer and replacement for that allowance SHALL show a fully readable failure.

#### Scenario: Replacement swaps in
- **WHEN** a replacement panel answers
- **THEN** the page swaps once it reports ready or after a short grace, keeps its document when its served files are unchanged, and otherwise loads the same document URL fresh

#### Scenario: Restart from the menu
- **WHEN** the person chooses Restart and background refreshes fail while the new process starts
- **THEN** the page shows only the Reloading automatically… label, then resumes or reloads, without a Something went wrong dialog

#### Scenario: First snapshot preparation is slow
- **WHEN** explicit Restart enters a responsive snapshot preparation lasting longer than thirty seconds
- **THEN** the label keeps waiting, its tooltip names the actual step, and the page swaps when the replacement panel answers

#### Scenario: Preparation fails
- **WHEN** the preparer reports a real failure
- **THEN** Restart failed shows its full reason and recovery control without clipping the message

#### Scenario: Replacement never returns
- **WHEN** neither a recognized preparer nor a replacement panel answers for the unavailable allowance
- **THEN** Restart failed shows the complete recovery sentence with bounded requests rather than waiting on an unbounded fetch

#### Scenario: Restart inside an existing snapshot
- **WHEN** the person restarts an already running isolated snapshot panel
- **THEN** the wrapper restarts only its child under the same lease without recopying the workspace or recreating the snapshot receipt

### Requirement: Update completes setup and reports activation requirements

Update SHALL prepare changed public core dependencies through the pinned frozen hook-disabled setup, prepare required changed bundled services and rebuild required native output. Each follow-up SHALL depend only on sources it actually consumes. Failures SHALL preserve fetched commits and retain only unfinished work for retry. Results SHALL distinguish disk changes from loaded code, state pending work, and restart automatically only an idle panel.

#### Scenario: Public core dependencies changed

- **WHEN** an accepted core fast-forward changes required public app dependency inputs
- **THEN** Update runs the pinned frozen-lockfile install with lifecycle hooks disabled, streams its output and reports failure if dependencies cannot be prepared, even if workspace source update was refused

#### Scenario: Native rebuild required

- **WHEN** either repository advanced or has unfinished build work
- **THEN** Update rebuilds safe native plugins and the host when missing or outdated, without automatically installing native prerequisites or private JS packages; work requiring a refused source alone is deferred and named

#### Scenario: Panel activation

- **WHEN** core code or loaded workspace plugin code changed during an Update that succeeded and the panel is idle
- **THEN** the Update dialog closes, the Reloading automatically… label shows in the status bar, and the panel restarts in place and swaps the page without asking for a Restart click

#### Scenario: Panel activation while busy

- **WHEN** an Update that requires a restart succeeds while an app runs or other panel work is active
- **THEN** the panel does not automatically stop that work and restarts in place once idle, without reopening the Update dialog
- **AND** during a live app session it shows one quiet “Update installed” notice offering Restart now, with clear confirmation that this stops the app, and Later, which dismisses the notice without cancelling the idle restart
- **AND** the originating panel owns the pending restart across browser reloads, page navigation or closure, without sending automatic restart requests to a replacement instance
- **AND** other work that blocks restart is not interrupted even by a restart request

#### Scenario: Workspace follow-up ready after activation

- **WHEN** the workspace passed source checks but eligible plugin work must wait for the fresh panel
- **THEN** Update succeeds with follow-up pending activation rather than reporting a failure
- **AND** the fresh panel continues only that safe unfinished work, on the same core and workspace revisions, without repeating checkout or restarting again for the same change

#### Scenario: Automatic restart refused

- **WHEN** an Update that requires a restart succeeds and the panel refuses the automatic restart for a reason other than active work
- **THEN** the Update dialog reopens, says in one short line that the panel could not restart by itself and offers Restart

#### Scenario: Panel activation after partial failure

- **WHEN** core code or loaded workspace plugin code changed during an Update that failed
- **THEN** the result preserves the Restart requirement and offers the existing in-place Restart control without automatically restarting

#### Scenario: Post-pull failure

- **WHEN** preparation or rebuild fails after one or both repositories advanced
- **THEN** Update reports the actual before/after commits, fails rather than claiming completion and retains resumable unfinished work without rerunning completed independent work unnecessarily

#### Scenario: Public service inputs changed

- **WHEN** Update pulls changed embedded service inputs
- **THEN** it prepares current public services before reporting that preparation complete, and names any remaining preparation or activation needed

#### Scenario: Retry at an unchanged commit

- **WHEN** service preparation failed after a successful pull and Update is retried at the same commit
- **THEN** it retries unfinished preparation and reports actual readiness instead of falsely claiming completion

### Requirement: Rebuild stays in the status bar

While Publish and Build are locked until a rebuild, Rebuild SHALL remain needed in the status bar after the rebuild toast is closed, subject to the maintenance priority.

#### Scenario: Closing the Rebuild toast
- **GIVEN** plugin services changed and Build shows Locked until rebuild, with no Restart needed
- **WHEN** the person closes the Rebuild toast
- **THEN** the status bar still shows Rebuild, and pressing it starts the rebuild

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes without a Restart needed failure, and the panel either loads the changed plugin services in place or restarts by itself behind the Reloading automatically… label when they cannot be swapped

### Requirement: Interrupted panel requests distinguish restart from disconnection

The control panel SHALL suppress generic errors for lost network responses and explicit restart refusals during an announced restart. Unexpected network loss SHALL display a clear reconnecting notice instead of raw browser fetch errors; the notice SHALL clear after the connection returns or an expected restart takes over. Failed writes SHALL NOT be replayed automatically.

#### Scenario: An Update restart interrupts an in-flight read

- **GIVEN** Update announced that the panel is restarting to apply changes
- **WHEN** an in-flight panel API request fails with no HTTP response while the server is unavailable
- **THEN** the Reloading automatically… label remains the only connectivity feedback and the page resumes or reloads when the replacement panel is ready

#### Scenario: An API request loses its connection outside a restart

- **WHEN** a panel API request loses its network connection without an expected restart
- **THEN** the panel shows that it cannot be reached and is reconnecting, without a generic error modal or raw browser error
- **AND** the notice clears when the panel answers again

### Requirement: Restart waits for rebuilding work

Restart and confirmed Quit SHALL refuse active desktop setup, installs, Rebuild or Update, including after request-body awaits. Rebuild SHALL refuse admission once restart is pending. Browser maintenance actions SHALL be blocked while following Restart; transient restarting responses during Rebuild preflight SHALL NOT become failed-build dialogs. Explicit server shutdown SHALL cancel and drain its owned maintenance cleanup. Real build failure summaries SHALL remain fully readable.

#### Scenario: Restart during Rebuild
- **WHEN** the person requests Restart while Rebuild runs
- **THEN** the panel asks to wait for Rebuild to finish and leaves the rebuild running

#### Scenario: Requests during a restart
- **WHEN** a page request is refused with the restarting response or cannot reach the restarting panel
- **THEN** no error dialog, Retry or Failed status appears and the page resumes or reloads when the panel returns

#### Scenario: Confirmed Quit during Rebuild
- **WHEN** Quit is requested with confirmation while Rebuild is active
- **THEN** the panel refuses rather than abandoning its build lock or owned commands

#### Scenario: Rebuild races restart preflight
- **WHEN** Restart begins while the browser is checking Rebuild prerequisites or the server has already admitted a restart
- **THEN** Rebuild does not start a job or show a failed-build dialog for the transient restarting response

#### Scenario: Real failure summary
- **WHEN** Rebuild fails with a recovery explanation
- **THEN** the entire summary wraps without an ellipsis, including on a narrow viewport

## ADDED Requirements

### Requirement: Restarts are quiet

No panel restart path (status-bar Restart, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away, one status-bar label reading Reloading automatically… SHALL stand where Restart sits, and the page SHALL stay visible, scrollable and readable. A restart that would stop a running app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready

### Requirement: Controls wait while the panel is away

Controls that send to the panel SHALL be disabled with a tooltip while it is away and SHALL queue nothing.

#### Scenario: Paused controls
- **WHEN** the label shows
- **THEN** Run, Build, Publish, Update, Rebuild and saves are disabled with a tooltip and send nothing

### Requirement: A failed restart is readable

A restart that fails or takes over 30 seconds SHALL replace the label with a readable notice offering Restart and Close.

#### Scenario: A restart that does not return
- **WHEN** the panel does not answer for over 30 seconds
- **THEN** the label becomes a notice with Restart and Close, and controls work again

### Requirement: A restarted panel reports readiness and its files

`/api/ping` SHALL report `ready`, true once the first plugin discovery settled, and `uiRevision`, a fingerprint of the browser files the panel serves, including the SDK, chart, viewer, React and loaded panel-extension modules it serves from outside `ui/`. The page SHALL swap to a replacement panel when it reports ready, or after a short grace if it answers but stays not ready, and SHALL NOT report a failed restart for a replacement that answered.

#### Scenario: Not ready yet
- **WHEN** the replacement answers with ready false
- **THEN** the page keeps waiting behind the label

#### Scenario: Never ready
- **WHEN** the replacement keeps answering with ready false
- **THEN** the page swaps after the grace instead of showing a failure

### Requirement: Unchanged files keep the page

When the replacement's `uiRevision` equals the one the page loaded with, Apps, Plugins and Settings SHALL keep their document, reopen their event stream and read their data again. Otherwise, and always for Hands, Debug and Calibration, the page SHALL reload, saving its pane and sidebar scroll, focused field and typed unsaved text first and restoring them once startup reads settle.

#### Scenario: Apps with unchanged files
- **WHEN** Update restarts the panel and the served files are unchanged
- **THEN** Apps is not reloaded and its stream and data are refreshed

#### Scenario: Typed text survives a reload
- **WHEN** a page reloads for a restart while a field holds unsaved text
- **THEN** the text, focus and scroll are back after the reload
