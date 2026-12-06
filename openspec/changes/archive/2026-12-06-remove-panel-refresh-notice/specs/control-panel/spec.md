## MODIFIED Requirements

### Requirement: Panel feedback conventions

Dialog progress SHALL follow the title as the current step of the real total, such as (2/5), never inside the description and never as an elapsed time or a percentage; with no known total the title SHALL show no progress. Toasts SHALL stay above scrollbars and just above the status bar. Icon buttons SHALL distinguish busy (disabled), spinning and disabled states independently, so a quick refresh need not spin. Unchecked checkboxes SHALL show a visible outline that still lets hover read clearly.

#### Scenario: Progress in a dialog
- **WHEN** an install or update reaches its second of three steps
- **THEN** the dialog title reads like "Install prerequisites (2/3)" and the description names only the step

#### Scenario: Progress without a known total
- **WHEN** a running job reports a percentage or has run for some time but declares no step total
- **THEN** the title shows no counter, time or percentage, and the percentage stays in the job log

#### Scenario: Toast over a scrolled list
- **WHEN** a toast appears while a scrollbar overlay or the status bar is visible
- **THEN** the toast is drawn in front of the scrollbar and sits above the status bar

#### Scenario: Refreshing presets
- **WHEN** the preset menu refreshes its list
- **THEN** its icon does not spin, while setup refresh buttons spin only while checking

### Requirement: Build dialogs show progress in their title

While a package build, source export, package setup, rebuild or prerequisite install runs, its progress dialog SHALL show the step its own output reports after the title: the package pipeline stage as a step of four, or the latest counted install step. Percentages and times SHALL stay in the log. With no step of a known total the title SHALL show no progress, and a finished job SHALL show none.

#### Scenario: Package build reaches a pipeline stage
- **WHEN** a running package build logs its verify stage
- **THEN** the dialog title reads Building package (3/4)

#### Scenario: Output reports a percentage
- **WHEN** the latest progress line of a running rebuild ends with (35%)
- **THEN** the dialog title shows Rebuilding with no percentage, and the line stays in the log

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

A development launch SHALL run this core with an independent copy of workspace plugins, settings, built assets, prepared runtimes and projects outside Git. It SHALL complete missing application/native readiness through the existing recipe before serving, preserve source/Git state and other panels, refuse Update and never write back. Source precedence SHALL be --from, XRB_DEV_SOURCE, linked main private workspace, then an owned private workspace for explicit snapshot commands.

#### Scenario: Existing workspace with installed integrations
- **WHEN** an isolated development panel is launched using an existing workspace
- **THEN** copied plugin/project entries and compatible installed assets are discoverable, and settings writes affect only the snapshot

#### Scenario: Saved embedded project choices match the source checkout
- **WHEN** a first snapshot or explicit refresh copies a repository workspace with durable embedded working projects
- **THEN** only that source checkout's validated current generations are copied with rebound ownership and output paths, preserving saved input/platform/settings choices and immutable source baselines without dependency/build caches, leases or other checkouts' state

#### Scenario: Existing development edits are kept
- **WHEN** an existing snapshot is relaunched without explicit refresh
- **THEN** its embedded project edits are retained, and an older snapshot without saved-project copying warns to refresh rather than silently importing over those edits

#### Scenario: Saved source state is unsafe or changes during copying
- **WHEN** a selected embedded project has invalid ownership/state or its manifest/state changes during copying
- **THEN** preparation refuses without source writes or replacing the existing snapshot

#### Scenario: Copied embedded sources later change
- **WHEN** a source-consuming action updates a copied embedded project to newer product sources
- **THEN** the existing baseline-aware refresh preserves personal choices and reports conflicts normally, without touching the source workspace

#### Scenario: Fresh snapshot is usable without a manual preparation step
- **WHEN** a developer starts with no snapshot and an installed source workspace with supported prerequisites
- **THEN** preparation copies its plugin/project content and prepared runtimes, prepares missing dependency/component/native output in isolation, and only then opens usable pages without another Rebuild

#### Scenario: Readiness preparation fails
- **WHEN** the existing recipe cannot prepare required runtime output
- **THEN** the preparing page shows the real failure and does not expose a half-ready serving panel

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

While restarting, pages SHALL preserve loaded plugin lists on refused refreshes and suppress transient request errors. A responsive snapshot preparer SHALL keep Restart waiting with its real phase counter and named step beyond the missing-server allowance. Only an explicit preparation failure or absence of both preparer and replacement for that allowance SHALL show a fully readable failure. A replacement panel SHALL load the same document URL fresh.

#### Scenario: Restart from the menu
- **WHEN** the person chooses Restart and background refreshes fail while the new process starts
- **THEN** the page shows only the restart progress and reloads, without a Something went wrong dialog

#### Scenario: First snapshot preparation is slow
- **WHEN** explicit Restart enters a responsive snapshot preparation lasting longer than thirty seconds
- **THEN** the restart dialog keeps waiting with the actual phase counter and named step and loads a fresh page when the replacement panel answers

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

During development startup, loopback SHALL show Preparing workspace with a real (X/Y) title counter and named step below, using the build title formatter. Phases SHALL cover validation, workspace copying/reuse, prepared runtimes, application/native readiness and server start. Only successful preparation SHALL open the panel at the original path. Failure SHALL stay readable without actions; file counts MAY remain diagnostic data.

#### Scenario: Panel address opened during preparation
- **WHEN** the panel address is opened while the snapshot is being copied
- **THEN** the page and browser title show Preparing workspace (X/5), and one sentence below names the real current phase instead of only a file count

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

### Requirement: Development subprocesses do not open consoles

On Windows, development startup and in-place Restart SHALL spawn serving children hidden without a new visible console, while preserving inherited output streams. Preparation and native-build subprocesses SHALL use hidden process paths too. Adopting launcher implementation changes MAY require a clean wrapper relaunch; ordinary Restart SHALL keep its existing child-only lifecycle and snapshot lease.

#### Scenario: Hidden development start
- **WHEN** a development wrapper starts its serving process on Windows
- **THEN** no new visible Node, Windows Terminal, OpenConsole or conhost window appears and output continues to its terminal or log

#### Scenario: Replacement server after Restart
- **WHEN** the person clicks status-bar Restart in that development panel
- **THEN** the replacement server uses the same hidden spawn options, the browser loads fresh files and no console window appears

### Requirement: Shared idle header-rate widgets

Apps and Hands SHALL use one shared header-rate widget and shared styling. Idle fps and Hz values SHALL use the Apps en dash with identical corresponding chip dimensions, padding, gap and font properties. Hands SHALL not depend on viewer readiness to mount it. Live precision, thresholds, tooltips and rate visibility SHALL retain their existing semantics. Pages without header rates SHALL not gain them.

#### Scenario: Idle Apps and Hands
- **WHEN** both pages are idle under the same viewport and theme
- **THEN** their corresponding fps and Hz chips have exactly equal computed styling and sizes, identical value markup and U+2013 placeholders

#### Scenario: Live rates update
- **WHEN** current rates change without changing the displayed rate set
- **THEN** values update in the existing chip nodes without resetting hover or replacing the dock

#### Scenario: Other core page headers
- **WHEN** Debug, Cameras, Plugins, Settings or Design opens
- **THEN** it retains its current header without adding an fps or Hz dock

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

### Requirement: Artifact-plan failures identify missing inventory lookups

A failed packager artifact plan SHALL retain its original error and name up to eight valid unlisted input lookups with their staging paths and available canonical host/config keys. Inputs SHALL stay frozen and verification SHALL remain unchanged; no legacy alias SHALL be invented to satisfy an obsolete adapter.

#### Scenario: Adapter looks for an obsolete file name
- **WHEN** an artifact plan fails after reading a name absent from the verified input inventory
- **THEN** its error identifies that name, the exact staged location and available canonical host/config keys without publishing an artifact

#### Scenario: Plan succeeds or fails for an unrelated reason
- **WHEN** an artifact plan succeeds despite optional missing lookups or fails without any unlisted lookup
- **THEN** success remains silent and the unrelated error remains unchanged

#### Scenario: Invalid or excessive missing lookups
- **WHEN** a failed plan probes protocol names, unsafe paths or more than eight unlisted input names
- **THEN** diagnostics omit invalid names and bound valid reported names without changing inventory values or allowing writes

### Requirement: Debug Overlay switch answers only its pill

The app Settings Debug Overlay switch SHALL toggle and show its hover border only when the pointer is on the switch itself. Its field title and the empty space beside the switch SHALL neither toggle it nor highlight it. The switch SHALL keep its geometry, its accessible name from the Overlay title, keyboard toggling and its focus indicator.

#### Scenario: Pointer outside the pill
- **WHEN** the person hovers or clicks the Overlay title or the empty row beside the switch
- **THEN** the switch keeps its state and its resting border

#### Scenario: Pointer or keyboard on the switch
- **WHEN** the person clicks the switch or focuses it and presses Space
- **THEN** it toggles as before, keeps its Overlay accessible name and shows its focus indicator only for keyboard use

### Requirement: Restart and open pages follow an external preparation

During any panel preparation, including one a launcher refresh or relaunch starts outside the browser, a change request SHALL be answered as preparing, not refused. Restart and an open page whose server went into preparation SHALL show the Preparing workspace progress and load the fresh page by themselves. A failure dialog SHALL remain only for a reported failure or a panel that does not return.

#### Scenario: Restart clicked during an external preparation
- **WHEN** a page is open, a launcher refresh starts preparing the panel on its port, and the person clicks Restart
- **THEN** the dialog shows Preparing workspace with its step count and no Close button, and the page loads from the fresh panel without a Restart failed message

#### Scenario: Open page loses its server to preparation
- **WHEN** an open page's server is replaced by the preparing page and the person does nothing
- **THEN** the page shows the preparation progress by itself and lands on the fresh page when the panel answers

#### Scenario: Real failure
- **WHEN** preparation reports a failure or no panel returns within the unavailable allowance
- **THEN** Restart failed shows the complete reason with Close

### Requirement: A kept earlier package names itself when it stops publication
Package publication SHALL never replace an existing file of the same name. When a finished build cannot be published because a package of that name is already in the output folder, for example an earlier version from a packager that names packages without their version, the job SHALL fail with a message that names that package and folder, says it was kept, and tells the person to delete or move it and build again, instead of a raw file-system error. The existing package SHALL stay unchanged.

#### Scenario: Station builds a new version while the previous one is still listed
- **WHEN** a package of a new version is built and its packager names the archive exactly like a package already in the output folder
- **THEN** the build fails at publication with a message naming that package, says it was kept and how to proceed, and the earlier package keeps its bytes

### Requirement: Package jobs keep their pipeline stage
A package job SHALL keep its pipeline stage apart from its output lines, so its dialog title shows that stage as a step of four for the whole stage, however much the stage logs.

#### Scenario: The packager writes one line per archive entry
- **WHEN** a running package build in its target stage has logged thousands of archive entry lines since it entered that stage
- **THEN** the dialog title still reads Building package (4/4)

### Requirement: Long package passes report running progress
Each package pass over many files SHALL log one-line progress in the archive line's order: activity, count of total, whole percent, MB, MB/s, time left, item. It SHALL log its first item at once, then a line each time the whole percent of its bytes (of its files when the bytes are unknown) goes up, and close with its files, MB and duration. Logging SHALL NOT change what a build reads, copies, hashes or verifies.

#### Scenario: Staging a large mesh closure
- **WHEN** a package build stages 22,900 files
- **THEN** the log first states the files and bytes to copy, then writes one line per whole percent, at most about 100, such as `stage: copying [12,400/22,900]  37%  1,482 MB  52 MB/s  ~48 s left  runtime/hand-mesh/torch_cpu.dll`, and closes with `stage: copying done: 22,900 files, 3,779 MB in 230 s`

#### Scenario: A pass without a known total
- **WHEN** a pass knows neither its files nor its bytes in advance
- **THEN** its lines give only the count, MB and MB/s, at most every 10 seconds

#### Scenario: Many small files under one percent
- **WHEN** a pass still advances but has written no line for 10 seconds because its percent has not moved
- **THEN** it writes one line for its current item, then continues once per whole percent

### Requirement: Staging states its totals and times its checks
The stage SHALL state the files and bytes it will copy before it copies anything. Each named check of the stage SHALL log how long it took, or after how long it failed.

#### Scenario: A plugin check runs during staging
- **WHEN** the stage re-checks a plugin's payload
- **THEN** the log reads `check plugin <name>: done in <N> s`, or `failed after <N> s` when the check fails

### Requirement: The package dialog names the current activity
While a package build runs, its dialog subtitle SHALL name the activity its latest progress line reports, with the count of its total where known, such as Staging files: 12,400 of 22,900; without a current activity it SHALL name the pipeline stage. A packager's bracketed archive entries SHALL count as Writing the archive only in the target stage. Progress SHALL reach open pages at most once a second, always including its latest value.

#### Scenario: The packager writes the archive
- **WHEN** the latest line of a running package build in its target stage is the archive entry `[17938/22186]  22.2%  839 MB  6 MB/s  ~490 s left  files/…`
- **THEN** the subtitle reads Writing the archive: 17,938 of 22,186 and the title Building package (4/4)

### Requirement: Long jobs keep their diagnostic lines
A job SHALL keep at most its line limit, dropping its oldest ordinary lines first. Its plan, prerequisite decisions, warnings, pipeline and measurement lines, closure totals, closing pass lines, check timings and final error SHALL stay before ordinary output is trimmed, up to a quarter of the limit, the oldest of them going first beyond that. Open pages SHALL apply the same rule to the lines they receive.

#### Scenario: A long Station build fails after its archive
- **WHEN** a package build logs its plan and measurements, then 22,186 archive entries and a final error
- **THEN** the job and its open dialog still hold the plan, warnings, measurements and the final error, with the latest archive entries

### Requirement: Per-entry packager progress keeps one line per percent
In the target stage, consecutive `[n/N]` lines of a packager SHALL keep only the latest line of each whole percent, unchanged, and blank lines right after such a line SHALL be dropped. Other lines SHALL be kept where they came. The job and its open pages SHALL apply the same rule, and the dialog subtitle SHALL still follow every line.

#### Scenario: The packager prints one line per archive entry
- **WHEN** a packager prints 22,186 `[n/N]` lines, each followed by a blank line
- **THEN** the job and its dialog keep about 100 of them, one per whole percent, including the final one, and the plan, measurements and final error stay

#### Scenario: Entries stay under one percent for a long time
- **WHEN** no packager line has been kept for 10 seconds while its entries still arrive within the same percent
- **THEN** the current entry is kept and later entries collapse again by percent

### Requirement: Each package version publishes into its own folder
A package build SHALL publish into builds/<channel>/<version>/ with the packager's own file name, so versions of one app named alike coexist. The version folder name SHALL be dotted numbers only, a safe single path segment; any other version is refused before a job starts. Existing packages SHALL never be replaced, and a build that publishes nothing SHALL leave no empty version folder.

#### Scenario: Two versions with one file name
- **WHEN** a packager that names its archive by title alone builds version 0.1.1 while 0.1.0 of the same title exists
- **THEN** 0.1.1 publishes into its own version folder and both packages stay

#### Scenario: An unsafe version is asked for
- **WHEN** a build is requested with a version such as `../1.0.2` or `1.0.2/x`
- **THEN** it is refused before any job starts and nothing is written

### Requirement: Packages in the earlier flat layout stay listed, counted and deletable
The package list SHALL read packages directly in builds/<channel>/ as well as in version folders, without moving them. Both layouts SHALL count for the same-version refusal. A package whose identity cannot be read SHALL be listed by file name with a note, never hidden. Delete SHALL remove exactly the chosen package, and the last package of a version SHALL take its then empty version folder with it.

#### Scenario: An earlier flat package of the same version
- **WHEN** builds/<channel>/<file>.zip carries the same id and version as the requested build
- **THEN** the build is refused as already packaged before it starts

#### Scenario: Deleting the last package of a version
- **WHEN** the only package in a version folder is deleted from the list
- **THEN** that file and its empty version folder go, and a flat package of the same name stays
