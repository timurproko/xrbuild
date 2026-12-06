## MODIFIED Requirements

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without reloading the page once its replacement loads. Changes a swap cannot cover SHALL mark the existing status-bar Restart without a toast, automatic page reload or server restart. A fresh document SHALL clear this browser-asset flag. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had and the existing status-bar Restart becomes needed

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the existing status-bar Restart becomes needed without a toast or automatic page reload

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the existing status-bar Restart becomes needed without a toast or automatic page reload, retaining its normal work blockers

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** the existing status-bar Restart becomes needed without a toast or automatic page reload and the input or dialog remains intact

#### Scenario: Change detection stays shared
- **WHEN** a panel browser asset changes in developer mode
- **THEN** existing stream listeners still receive the asset-change signal, which the reload client uses for stylesheet replacement or the existing Restart indicator

#### Scenario: Stylesheet not loaded on this page
- **WHEN** a changed stylesheet has no matching loaded link or import
- **THEN** the existing status-bar Restart becomes needed rather than silently dropping the change

#### Scenario: Pending files survive status refreshes
- **WHEN** server freshness polling or an Apps state push reports no server restart needed after an unswapped browser asset changes
- **THEN** the current document's browser-asset Restart flag remains set

#### Scenario: Explicit Restart loads fresh assets
- **WHEN** the person clicks the existing Restart item after browser assets change
- **THEN** its existing action restarts the server and replaces the browser document, loading fresh assets and clearing that document's browser-asset Restart flag

#### Scenario: Ordinary launch
- **WHEN** the panel starts without developer mode and a panel asset changes on disk
- **THEN** no watcher exists and the open page is not changed or notified

### Requirement: Maintenance status bar

Every panel page SHALL show Restart, Rebuild and Update at bottom-left with their colours and hover reasons. Pending unswapped browser assets SHALL show Restart first; otherwise priority SHALL be Update, Rebuild, then Restart, with the next lower action beside a failed Update. Blocked actions SHALL be disabled with a reason. Update SHALL rebuild and restart as needed; Rebuild SHALL restart when needed. These controls SHALL NOT appear in the menu or header.

#### Scenario: Nothing needed
- **WHEN** no restart, rebuild or update is needed
- **THEN** the left side of the bar is empty, keeping its height and the console items on the right

#### Scenario: Update available
- **WHEN** new commits are available while a rebuild or restart is also needed and no browser assets are pending
- **THEN** only Update shows, and a successful Update rebuilds and restarts as needed without another click

#### Scenario: Update failed
- **WHEN** the most recent Update failed and is still available while a rebuild or restart is needed and no browser assets are pending
- **THEN** Rebuild shows beside Update, or Restart when no rebuild is needed, until an Update is retried or succeeds

#### Scenario: Rebuild needed
- **WHEN** host sources changed, no update is available and no browser assets are pending
- **THEN** Rebuild shows in its colour with Host sources changed on hover, Restart is hidden, and clicking Rebuild runs it

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild succeeds and its result or the panel's changed code needs a restart
- **THEN** the panel restarts by itself without forcing, and afterwards Rebuild is no longer shown

#### Scenario: Restart alone
- **WHEN** the panel code changed and neither an update nor a rebuild is needed
- **THEN** only Restart shows in its colour, and clicking it restarts the panel

#### Scenario: Browser assets pending
- **WHEN** a development browser-asset change cannot be loaded by a stylesheet swap even if Update or Rebuild is needed
- **THEN** the existing Restart item shows first with Panel files changed on hover until a fresh document loads, after which normal maintenance priority resumes

#### Scenario: Blocked by other work
- **WHEN** a desktop setup runs while only Restart is needed
- **THEN** Restart shows disabled with "Desktop setup in progress" on hover, and comes back when the setup ends

#### Scenario: Hovering a needed item
- **WHEN** the pointer or keyboard focus rests on a coloured item, such as Restart while the panel code changed
- **THEN** it shows a stronger tint of its own colour, with no outline ring

### Requirement: Development worktrees use the main checkout's private workspace

Fresh repository-mode panel launches SHALL use the main checkout's private workspace as a read-only source for the existing isolated snapshot launcher, not as writable panel storage. Independent fresh checkouts SHALL configure a source. Relative and absolute default task-local workspace paths SHALL behave alike. Owned private clones, other explicit workspaces and user mode SHALL retain their selection. Non-panel repository tools SHALL retain their existing selection.

#### Scenario: Panel in a development worktree
- **WHEN** `pnpm panel:repo` starts in a linked worktree without its own private workspace
- **THEN** the panel automatically provisions and runs an independent snapshot of the main checkout's installed workspace, listing its plugins without source writes

#### Scenario: Worktree with its own workspace
- **WHEN** the worktree's `.xrbuild` is itself a private workspace checkout
- **THEN** the panel uses it unchanged

#### Scenario: Explicit path
- **WHEN** the workspace is given as an absolute path other than the fresh task's default workspace or its automatic snapshot
- **THEN** it is used as given

#### Scenario: Absolute default workspace
- **WHEN** the direct server starts with the absolute default task-local workspace in a fresh linked checkout
- **THEN** it delegates to the same snapshot launcher as the relative repository launch

#### Scenario: Independent fresh checkout
- **WHEN** a fresh checkout has no linked main private workspace and configures XRB_DEV_SOURCE
- **THEN** developer startup uses that source read-only and provisions the isolated snapshot automatically

#### Scenario: Missing source configuration
- **WHEN** a fresh developer launch has no discoverable or configured source
- **THEN** it refuses with source configuration guidance rather than silently opening a core-only environment

#### Scenario: Shortcut and server agree
- **WHEN** the repository shortcut starts a fresh checkout
- **THEN** dependency-free bootstrap probes the snapshot workspace and port the delegated server will use, and snapshot children do not delegate recursively

### Requirement: Isolated development workspace launch

A development launch SHALL run this core with an independent copy of workspace plugins, settings, built native assets, prepared runtime generations and projects outside Git by default. It SHALL preserve source files, Git state and existing panels, refuse Update in snapshot mode and never write back. Source precedence SHALL be explicit --from, configured XRB_DEV_SOURCE, linked main private workspace, then an owned private workspace for explicit snapshot commands.

#### Scenario: Existing workspace with installed integrations
- **WHEN** an isolated development panel is launched using an existing workspace
- **THEN** copied plugin/project entries and compatible installed assets are discoverable, and settings writes affect only the snapshot

#### Scenario: Prepared runtimes match a regular launch
- **WHEN** the regular user root holds prepared runtime generations, such as a hand-processing runtime or a tracker payload
- **THEN** the snapshot holds the same generations with only their receipt source bound to the copied plugin, and Run and Build verify them as a regular launch does, failing alike for a stale one

#### Scenario: Unsafe destination or links
- **WHEN** the destination overlaps its source or preparation encounters outside/cyclic filesystem links
- **THEN** preparation refuses without changing the source or replacing an existing snapshot

#### Scenario: Another panel is running
- **WHEN** the selected port is occupied
- **THEN** the development command refuses without stopping, switching or opening that panel

#### Scenario: Update requested
- **WHEN** Update is requested from a snapshot panel
- **THEN** it refuses before fetching, pulling or rebuilding either repository and directs the developer to explicit snapshot refresh

#### Scenario: Default snapshot location
- **WHEN** the development command runs without a snapshot location
- **THEN** it uses one snapshot per checkout under the user's home, outside Git, so plugins that refuse runtimes inside a repository run normally

#### Scenario: Snapshot inside a checkout
- **WHEN** an explicit snapshot location lies inside a Git checkout
- **THEN** the command still runs and warns that such plugins will not run there, naming the default location

#### Scenario: Native build the core cannot use
- **WHEN** a workspace plugin's native build was made by a core with another plugin SDK, or is failed or incomplete
- **THEN** preparation finishes with a warning naming the plugin, and the snapshot holds that plugin without its binaries so it is built in the panel, leaving the source unchanged

### Requirement: Restart keeps the page consistent

While restarting, a page SHALL keep its loaded plugin list on refused refreshes and suppress transient request errors while the restart dialog is open. Responsive snapshot preparation SHALL keep the dialog waiting with its real count or step beyond the missing-server allowance. Only an explicit preparation failure or an unavailable replacement and preparer for that allowance SHALL show failure, with the full recovery message readable. A replacement panel SHALL load the same document URL fresh.

#### Scenario: Restart from the menu
- **WHEN** the person chooses Restart and background refreshes fail while the new process starts
- **THEN** the page shows only the restart progress and reloads, without a Something went wrong dialog

#### Scenario: First snapshot preparation is slow
- **WHEN** explicit Restart enters a responsive snapshot preparation lasting longer than thirty seconds
- **THEN** the restart dialog keeps waiting with the actual step or copied-file count and loads a fresh page when the replacement panel answers

#### Scenario: Preparation fails
- **WHEN** the preparer reports a real failure
- **THEN** Restart failed shows its full reason and recovery control without clipping the message

#### Scenario: Replacement never returns
- **WHEN** neither a recognized preparer nor a replacement panel answers for the unavailable allowance
- **THEN** Restart failed shows the complete recovery sentence with bounded requests rather than waiting on an unbounded fetch

#### Scenario: Restart inside an existing snapshot
- **WHEN** the person restarts an already running isolated snapshot panel
- **THEN** the wrapper restarts only its child under the same lease without recopying the workspace or recreating the snapshot receipt

### Requirement: Development launch shows preparation in the browser

While the development command prepares its snapshot, the panel address SHALL answer on loopback with a page in the panel's Loading style titled Preparing workspace, with one line under it: the number of files copied, or the current step before any is counted. The page SHALL move into the panel when ready, keeping the requested path, and SHALL show the reason when preparation fails. It SHALL offer no actions and expose nothing but that progress.

#### Scenario: Panel address opened during preparation
- **WHEN** the panel address is opened while the snapshot is being copied
- **THEN** the page shows Preparing workspace and one line with a file count that grows, ending with a period

#### Scenario: Preparation finishes
- **WHEN** the snapshot is ready and the panel starts on the same address
- **THEN** the open page loads the panel at the path it was opened with, without a manual reload

#### Scenario: Preparation fails
- **WHEN** preparation stops with an error while the page is open
- **THEN** the page shows Preparation failed and one line with that error and the advice to fix it and run the command again, in place of the progress, and stops waiting

### Requirement: Restart waits for rebuilding work

Restart and confirmed Quit SHALL refuse active desktop setup, installs, Rebuild or Update, including after request-body awaits. Rebuild SHALL refuse admission once restart is pending. Browser maintenance actions SHALL be blocked while following Restart; transient restarting responses during Rebuild preflight SHALL NOT become failed-build dialogs. Explicit server shutdown SHALL cancel and drain its owned maintenance cleanup. Real build failure summaries SHALL remain fully readable.

#### Scenario: Restart during Rebuild
- **WHEN** the person requests Restart while Rebuild runs
- **THEN** the panel asks to wait for Rebuild to finish and leaves the rebuild running

#### Scenario: Requests during a restart
- **WHEN** a page request is refused with the restarting response or cannot reach the restarting panel
- **THEN** no error dialog, Retry or Failed status appears and the page reloads when the panel returns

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

### Requirement: Hands and Debug page favicon identities

Hands and Debug SHALL use the shared SVG emoji favicon mechanism with the same glyph each uses in the panel. Favicons SHALL use the shared glyph tint and update for light, dark and system theme changes without depending on device or viewer readiness. This requirement SHALL NOT change other pages' favicon identities.

#### Scenario: Hands page opens
- **WHEN** the Hands page loads
- **THEN** its tab shows the waving-hand glyph and the title XR Build · Hands

#### Scenario: Debug page opens
- **WHEN** the Debug page loads
- **THEN** its tab shows the existing zigzag Debug glyph and the title XR Build · Debug

#### Scenario: Theme changes
- **WHEN** explicit appearance or the active system palette changes on either page
- **THEN** the single existing favicon link updates to the shared theme tint without starting a device

### Requirement: Recover interrupted host builder ownership

Explicit Rebuild SHALL reclaim only an unchanged bounded ordinary host lock whose recorded process generation is proven gone, logging recovery. Live, unknown, malformed, replaced or unsafe ownership SHALL stay protected. Discovery SHALL remain read-only. Panel native work SHALL run in a parent-bound cancellable worker that cleans owned commands, receipts and locks before ending. Snapshot copying SHALL omit process locks and partial setup state while retaining authored dependency lockfiles.

#### Scenario: Dead legacy or current builder
- **WHEN** Rebuild finds a valid unchanged host lock whose recorded owner has exited
- **THEN** it recovers that lock automatically and continues without manual deletion

#### Scenario: Live or unknown owner
- **WHEN** the owner is alive or ownership cannot be safely established
- **THEN** Rebuild refuses without removing the lock or stopping that builder

#### Scenario: Ownership changes during recovery
- **WHEN** a different lock replaces the stale record while liveness is being checked
- **THEN** recovery refuses and preserves the replacement owner

#### Scenario: Native worker loses its parent
- **WHEN** the parent panel exits or cancels an active native build
- **THEN** the worker aborts only its owned command tree and performs failure receipt and lock cleanup

#### Scenario: Source contains transient state
- **WHEN** a development snapshot copies a workspace containing process locks or partial setup generations
- **THEN** it omits that transient state, preserves authored dependency lockfiles and never changes the source locks
