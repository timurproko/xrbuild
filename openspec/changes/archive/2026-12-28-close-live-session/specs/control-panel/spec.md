## MODIFIED Requirements

### Requirement: Shared toasts

Panel pages, core and plugins SHALL show short notices as bottom-right toasts with a tone, a title, optional detail, at most one primary action and a dismiss control. Server-side toasts SHALL reach open pages and only offer panel links as actions. Recoverable Hands errors SHALL use a toast instead of an inline message.

#### Scenario: Saving a layer fails
- **WHEN** saving a post-processing layer fails
- **THEN** a toast names the layer and the problem and offers Retry, and no inline error block appears

### Requirement: Maintenance status bar

The only inline maintenance action SHALL be Update, offered when no progress label owns the slot. Restart and Rebuild belong in More; Restart stays visible and has a reason when blocked. Pending unswapped browser assets count as Restart needed. A panel restart uses Restarting; a plain document reload uses Reloading.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the inline area offers no maintenance action and keeps its height and console items

#### Scenario: Update available
- **WHEN** new commits are available and no active progress label owns the slot
- **THEN** Update can appear even if Restart is available in More

#### Scenario: Update failed
- **WHEN** the latest Update failed and other work is available
- **THEN** the bar still offers at most the Update action, with Restart and Rebuild remaining in More

#### Scenario: Rebuild needed
- **WHEN** host sources changed
- **THEN** there is no inline Rebuild chip and manual Rebuild remains in More

#### Scenario: A failed Rebuild can be recovered by Update
- **WHEN** the latest Rebuild failed and Update can run
- **THEN** Update can pull a fix without an extra recovery chip

#### Scenario: Jobs history is cleared during recovery
- **WHEN** the person clears finished Jobs after a failed Rebuild and Update is still available
- **THEN** the finished jobs disappear without affecting the available Update, and an older jobs snapshot cannot restore a cleared job

#### Scenario: Rebuild finishes
- **WHEN** Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the existing restart rules apply and the status bar has no Rebuild action after the work

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** More offers Restart without an inline badge, and choosing it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap
- **THEN** More indicates that panel files changed until a fresh document loads

#### Scenario: Rebuild and browser assets both pending
- **WHEN** components need a rebuild and a browser-asset change needs a restart
- **THEN** the menu exposes the actions with their current availability and neither becomes an inline action

#### Scenario: Blocked by other work
- **WHEN** desktop setup blocks Restart or Update is active while Restart or Rebuild is requested
- **THEN** the blocked menu action is disabled with its reason

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on the available Update chip
- **THEN** it uses the standard status bar interaction styling without introducing another maintenance action

### Requirement: The AI tab stays drawn while it reads

An app's AI tab SHALL reuse known provider offers and settings across redraws. A temporary service reload SHALL NOT make a known route appear unconfigured. An older response SHALL NOT overwrite a newer accepted setting, selection or draft.

#### Scenario: Apps page redraws
- **WHEN** the Apps page redraws while AI is shown and the settings and provider offers are unchanged
- **THEN** the same known values stay visible without an empty loading replacement

#### Scenario: A provider stops being ready
- **WHEN** fresh state confirms there are no usable provider offers
- **THEN** the tab can show Configure without changing the app's saved route

#### Scenario: Plugin services are away
- **WHEN** the panel temporarily reloads plugin services
- **THEN** known settings and offers are kept without marking the app unconfigured; if restart is required the tab offers recovery

#### Scenario: First read
- **WHEN** an app's AI tab opens before its first confirmed read and no usable provider is known
- **THEN** it does not guess settings, show a stale Configure link or write a route

### Requirement: AI tab layout and note

Tokens per call and Calls per minute SHALL share one column when applicable. When no provider can be used, the tab can offer Configure instead of the full form. The Configure link and the settings gear SHALL reuse one same-origin tab, focus the AI plugin and select the app's key storage. Configured AI that is local-only for Build or Publish SHALL show a warning dot and a Local only badge with an explanation.

#### Scenario: A provider is ready
- **WHEN** AI is on and the app has a usable provider key
- **THEN** the compact limit fields sit together, and no packaging warning appears unless Build or Publish lacks an eligible relay route

#### Scenario: No provider is ready
- **WHEN** the app has no usable provider and its offers have settled
- **THEN** Configure replaces the duplicate gear without filling in a different saved provider or key

#### Scenario: Configure
- **WHEN** the person opens Configure or the AI gear
- **THEN** the AI plugin opens in the same reusable settings tab without navigating away from Apps or saving a setting

#### Scenario: A read is refused
- **WHEN** the panel refuses to read an app's AI settings
- **THEN** the tab shows the available reason and does not commit edits based on the refused read

### Requirement: AI settings sit in the Application card

The Application card SHALL hold the app's AI tab independently of platform and without waiting for the plugin list. Run presets SHALL neither keep nor apply AI settings.

#### Scenario: AI tab in the Application card
- **WHEN** an app's Application card shows AI and the app is enabled with a usable offer
- **THEN** its controls show key storage, provider, key, model and limits as applicable, and saves affect the app's later calls

#### Scenario: Headset app before the plugin list answers
- **WHEN** a Headset app's settings cards are shown before the plugin list has answered, and AI is the saved Application tab
- **THEN** the Application card already has its AI tab and keeps it selected
- **AND** the Runtime card has no AI tab

#### Scenario: Run presets leave AI settings alone
- **WHEN** a Run preset is saved, the app's AI settings change, and the preset is applied or the Run values are reset
- **THEN** the preset holds only Run values and the AI settings stay as changed

### Requirement: A failed background build shows one toast and one status bar item

A real background build failure SHALL remain in Jobs and show one dismissible toast with Open logs per distinct diagnostic until repaired. It SHALL NOT create a status bar item. A background job whose inputs change during preparation SHALL be treated as superseded and retried after changes settle, not shown as a build failure.

#### Scenario: Background build fails
- **WHEN** a background build reports a real failure
- **THEN** a toast gives the short diagnostic and Open logs, and the status bar has no Build failed action

#### Scenario: Retry
- **WHEN** watched inputs change after a failure or a background preparation is superseded by newer inputs
- **THEN** the background keeper checks again after the quiet period, and a repeated identical failure is not announced again until repaired

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL show More before its console tabs. Its More menu SHALL list available console visibility choices in Panels, followed by a separator when there are panel choices, then Rebuild and Restart. Restart remains listed when it is not needed. Unavailable actions SHALL be disabled with a reason.

#### Scenario: Rebuilding everything
- **WHEN** the person opens More and chooses Rebuild
- **THEN** a full rebuild starts

#### Scenario: Rebuild all below the tabs
- **WHEN** the person opens More with console tab choices
- **THEN** the separator follows the Panels choices and precedes Rebuild and Restart, in that order

#### Scenario: Restart needed
- **WHEN** a restart, update or rebuild is needed
- **THEN** More stays in place and offers Restart and Rebuild, and only an available Update appears at the bar's right end

#### Scenario: Sides of the bar
- **WHEN** a page shows the status bar with Update available
- **THEN** it reads More, Jobs, Logs, Debug and any contributed tab from the left, and Update ends at the standard right page inset

### Requirement: Restart is one continuous transition

A panel restart SHALL open no dialog. From the moment it starts until the page is ready again, the page SHALL stay visible and readable with one status-bar label, `Restarting`, and SHALL show no Loading card or partly loaded page in between.

#### Scenario: Restarting gives way to the ready page
- **WHEN** the user restarts the panel and the new page's data is still loading after the reload
- **THEN** the label stays, no dialog or Loading card shows, and the label goes once the page is ready

### Requirement: Restarts are quiet

No panel restart path (manual Restart from More, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away for a restart, one status-bar label reading `Restarting` SHALL appear at the bar's right end, and the page SHALL stay visible, scrollable and readable. A restart that would stop a running app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready and the label clears without an inline Restart badge
- **AND** the label uses the console labels’ text size, with a square spinner sized to one em

#### Scenario: Reloading takes the maintenance item's place
- **GIVEN** the status bar shows Update with its dot and label
- **WHEN** the panel restarts and the bar shows Restarting instead
- **THEN** the spinner is on the dot's centre line and the Restarting text ends where the Update label did

### Requirement: Automatic rebuilds ask for nothing

The control panel SHALL show no Rebuild item in the status bar and no Rebuild needed toast, and SHALL show no Rebuilding label for background jobs. Run SHALL show its preparation step as its header status caption instead of a dialog; the progress dialog SHALL open only for a failure or from Jobs. Manual Rebuild and Restart SHALL remain in More; Update and the desktop setup dialog stay available.

#### Scenario: A setting is saved
- **WHEN** the person saves a setting after which an app's build is out of date
- **THEN** the status bar shows no Rebuild label and no toast appears; the panel rebuilds in the background

#### Scenario: Run waits on preparation
- **WHEN** the person presses Run while an app's build is out of date
- **THEN** no dialog opens, the header status names the step in one word, such as `Compiling`, and the app starts when the job ends

#### Scenario: Progress names the real step
- **WHEN** a Rebuild job builds only apps
- **THEN** its progress text names the app, such as `Build Sample…`, never `Build app-host…`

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
- **THEN** the Update dialog closes, the `Restarting` label shows in the status bar, and the panel restarts in place and swaps the page without asking for a Restart click

#### Scenario: Panel activation past a workspace kept on its branch

- **WHEN** core code changed during an Update that kept the workspace on its branch and had no other failure
- **THEN** the panel restarts in place as after any successful Update, at once when idle or once the app run, recording or other panel work ends, without the attention dialog or a Restart click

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

### Requirement: Rebuild after plugin code changed

The app menu's Rebuild SHALL load changed plugin services without a Restart needed failure.

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes without a Restart needed failure, and the panel either loads the changed plugin services in place or restarts by itself behind the `Restarting` label when they cannot be swapped

### Requirement: Rebuild skips current native output

Rebuild SHALL compile the host and the selected native plugins only when the freshness check used before Run reports them missing or outdated, and SHALL name each skipped step in its log. Rebuild in More SHALL rebuild application components and compile the host and plugins regardless of their state, as Rebuild did before, with the same dialog, guards and cancellation as Rebuild.

#### Scenario: Nothing changed
- **WHEN** Rebuild is pressed while components, host and plugins are current
- **THEN** no compiler or package manager runs, and the log says the host and plugins are current

#### Scenario: Only components changed
- **WHEN** Rebuild is pressed after an embedded plugin file changed and no native source changed
- **THEN** application components are rebuilt and the native step is skipped

#### Scenario: Only a plugin contribution is not current
- **WHEN** Rebuild is pressed while the host and plugins are current but a plugin's native-rebuild contribution, such as the camera bridge, reports that it is not current
- **THEN** only that plugin's contributions run, the host and plugins are not compiled, and the log says the host and plugins are current

#### Scenario: Rebuild all
- **WHEN** Rebuild is chosen in More while everything is current
- **THEN** components are built into a new generation and the host and plugins are compiled

### Requirement: Rebuild brings out-of-date workspace apps up to date

After its host steps, Rebuild from More and the non-forced Rebuild SHALL run each workspace app's own Rebuild when its
core copies differ from this core, an install after a refresh is unfinished, or its browser output has no matching
build. Current apps SHALL be skipped with a log line, one app's failure SHALL NOT stop the others, and the job SHALL
end with a summary naming failed apps. The Rebuild indicator SHALL show when apps need it, except for copy differences
covered by an active dev link.

#### Scenario: Out-of-date apps are rebuilt and current ones skipped

- **GIVEN** one workspace app whose `runtime/` differs from this core and one that is current
- **WHEN** the user chooses Rebuild in the status bar's More menu
- **THEN** after the host steps the first app's copies are refreshed and it is rebuilt, and the log says the second is
  current and skipped

#### Scenario: One app's failure does not stop the others

- **GIVEN** two workspace apps that need Rebuild, the first of which fails to build
- **WHEN** the Rebuild runs
- **THEN** the second app is still rebuilt, the log ends with a summary naming the failed app, and the dialog says
  which apps could not be rebuilt

#### Scenario: The indicator shows apps that need Rebuild

- **GIVEN** host and components that are current and a workspace app whose build output is out of date
- **WHEN** the status bar reads the panel's status
- **THEN** Rebuild shows as needed with the reason naming that app

### Requirement: Restart keeps the page consistent

While restarting, pages SHALL preserve loaded plugin lists on refused refreshes and suppress transient request errors. A responsive snapshot preparer SHALL keep Restart waiting with its named step beyond the missing-server allowance, and only an explicit preparation failure or absence of both preparer and replacement for that allowance SHALL show a fully readable failure.

#### Scenario: Replacement swaps in
- **WHEN** a replacement panel answers
- **THEN** the page swaps once it reports ready or after a short grace, keeps its document when its served files are unchanged, and otherwise loads the same document URL fresh
- **AND** an unchanged page resumes its controls while its data refreshes in the background

#### Scenario: Restart from the menu
- **WHEN** the person chooses Restart and background refreshes fail while the new process starts
- **THEN** the page shows only the `Restarting` label, then resumes or reloads, without a Something went wrong dialog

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
- **THEN** the wrapper retains the same lease without recopying the workspace or recreating the snapshot receipt
- **AND** the front replaces its worker when its loaded files are unchanged, or the wrapper starts a fresh front when they changed

### Requirement: Interrupted panel requests distinguish restart from disconnection

The control panel SHALL suppress generic errors for lost network responses and explicit restart refusals during an announced restart. Unexpected network loss SHALL display a clear reconnecting notice instead of raw browser fetch errors; the notice SHALL clear after the connection returns or an expected restart takes over. Failed writes SHALL NOT be replayed automatically.

#### Scenario: An Update restart interrupts an in-flight read

- **GIVEN** Update announced that the panel is restarting to apply changes
- **WHEN** an in-flight panel API request fails with no HTTP response while the server is unavailable
- **THEN** the `Restarting` label remains the only connectivity feedback and the page resumes or reloads when the replacement panel is ready

#### Scenario: An API request loses its connection outside a restart

- **WHEN** a panel API request loses its network connection without an expected restart
- **THEN** the panel shows that it cannot be reached and is reconnecting, without a generic error modal or raw browser error
- **AND** the notice clears when the panel answers again

### Requirement: Panel-initiated document reload retains the visible workspace

When restart or idle development reload requires a fresh document, the outgoing page SHALL stay live while the browser loads the replacement out of sight, then switch to it once drawn. Otherwise the outgoing view SHALL keep its `Restarting` (restart) or `Reloading` (development reload) status, accepting no input, until the replacement is ready. If the transition is skipped or the wait ends, the page SHALL show loading feedback without a modal.

#### Scenario: The updated page loads out of sight
- **WHEN** the panel replaces an initialized Apps, Plugins or Settings page on a browser that can load pages out of sight
- **THEN** the outgoing page keeps answering scrolling and the pointer, and its Restarting or Reloading status keeps moving, while the new page loads
- **AND** the new page appears with its startup reads finished and the saved view, on the same route, without adding history

#### Scenario: A press delays the switch
- **WHEN** the new page is ready while the person holds a pointer down or has just pressed a key
- **THEN** the switch waits until the press is over

#### Scenario: A write reloads the hidden page
- **WHEN** the outgoing page sends a change while the new page loads out of sight
- **THEN** the new page loads again after the change is answered, and the page shown includes the change

#### Scenario: Changed browser files require a new document
- **WHEN** the panel replaces an initialized document that cannot load out of sight and the new document still needs its startup data
- **THEN** the outgoing view and its Restarting or Reloading status remain visible on a supported browser until the new view is revealed
- **AND** the replacement restores the saved view and takes over on the same route without adding history

#### Scenario: The browser cannot hold the old frame
- **WHEN** the browser skips the frame transition or the new view is not ready within the bounded handoff wait
- **THEN** the replacement shows visible loading feedback instead of a blank workspace while its data settles

## ADDED Requirements

### Requirement: Run platform settings use admitted revisions

The panel SHALL be able to paint a previously read settings block while switching platforms, but only the active platform's admitted current settings may start a Run, Build or Publish. Stale platform responses SHALL NOT reapply an earlier selection or write its settings into the newly selected platform.

#### Scenario: Change platforms during a read
- **WHEN** the person switches platforms while a settings response is pending
- **THEN** the new platform keeps its own values and starts only with its current admitted revision
