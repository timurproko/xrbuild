# control-panel Specification

## Purpose

Describes control-panel actions that maintain the selected workspace and its native build.

## Requirements

### Requirement: Update a Git workspace

Update SHALL fetch origin's default into the current branch, keeping local work and fetching LFS content first. Unsuitable tracking MAY be recovered only in a clean independent workspace without outside commits. Dirty state alone SHALL NOT block Update. Detached checkouts SHALL remain refused. A diverged checkout SHALL be refused unless its commits are proven merged or the default branch is merged in. Update SHALL NOT stash, reset, force or rebase. Rebuild SHALL NOT depend on it.

#### Scenario: Workspace behind its upstream

- **WHEN** the workspace is on origin's default branch with no local-only commits and the person runs Update
- **THEN** the panel freshly fetches that branch, downloads the required LFS content, safely fast-forwards and reports the old and new commits and completed follow-up

#### Scenario: Remote moves during the update

- **WHEN** the default branch gets another commit after the panel fetched and before it fast-forwards
- **THEN** the workspace ends at the captured fetched commit without a second fetch, and the next Update can bring the newer commit

#### Scenario: Already up to date

- **WHEN** a fresh successful fetch proves HEAD equals the remote default branch and no preparation or rebuild is unfinished
- **THEN** the panel succeeds and reports already up to date regardless of modified, staged, deleted or untracked local files, without unnecessary LFS downloads or native builds

#### Scenario: Ordinary panel-written workspace state

- **WHEN** local state contains modified pnpm-lock.yaml and xrb-plugins.json, and untracked projects/.gitkeep and projects/Unsorted/, and the remote matches HEAD or advances unrelated source paths
- **THEN** Update succeeds, preserves that local state and every project, and completes any required safe follow-up

#### Scenario: Non-conflicting local changes

- **WHEN** the repository has an uncommitted or staged source edit or an untracked source file that Git can preserve during the incoming fast-forward
- **THEN** Update advances to the fetched commit without changing that edit, its staging or the untracked file

#### Scenario: Conflicting local changes

- **WHEN** in the core, or in a workspace on its tracked default branch, incoming source changes outside `projects/` conflict with a locally modified or staged tracked source file, or would overwrite an untracked source file outside protected user data
- **THEN** Update refuses that repository, preserves its HEAD, index and files, and names the first few blocking files in one actionable sentence

#### Scenario: Diverged branch

- **WHEN** the core, or a workspace on its default branch, has local-only commits and the remote default branch has new commits
- **THEN** Update first tries to adopt the local commits as merged by a pull request, then lets the default branch take a merge commit, and holds or refuses without writing anything when neither works, naming the commits or files

#### Scenario: Local-ahead branch

- **WHEN** a fresh fetch proves a matching local default branch has unpublished commits but already contains every remote commit
- **THEN** Update succeeds for that repository without changing its local branch, index or files, and eligible follow-up remains enabled
- **AND** Update does not push, ask for a push or show warning or error styling for that state; any mention of unpublished commits stays in the detailed job log, not the Update tooltip
- **AND** the tooltip says cached histories differ when both sides have commits the other lacks, and that Update moves past local commits a merged pull request already carries

#### Scenario: Detached checkout

- **WHEN** the workspace has a detached HEAD
- **THEN** Update leaves it untouched and asks the person to switch safely to the remote default branch before retrying

#### Scenario: Removed or unsuitable upstream

- **WHEN** the workspace tracks a deleted upstream, another branch or another remote instead of origin's current default branch
- **THEN** if the workspace is clean and current history belongs to the freshly fetched default, Update safely selects or repairs tracking for the default and completes the ordinary update without rewriting the prior branch
- **AND** if the local default contains commits absent from the fetched history, Update keeps the workspace on its branch, unchanged, and reports it as a notice rather than a failure
- **AND** if the active branch has uncommitted work or commits absent from the fetched history, Update brings the fetched default into that branch instead of switching
- **AND** if switching would overwrite local files, a Git operation is in progress, or the target branch is in use elsewhere, Update refuses without discarding local work

#### Scenario: Unsuitable upstream with uncommitted work

- **WHEN** the workspace branch has staged, unstaged, or untracked work and tracking is missing or unsuitable
- **THEN** Update keeps the branch, its tracking configuration and its local work, moves it to or merges it with the fetched default as the following requirement says, and shows no notice

#### Scenario: Remote unreachable

- **WHEN** remote discovery or fetching fails
- **THEN** Update reports that this repository was not updated, gives a recovery instruction and does not use cached references as proof of currentness

#### Scenario: LFS content fails to download

- **WHEN** downloading required incoming LFS content fails
- **THEN** Update leaves HEAD unchanged, does not rebuild that repository and asks the person to retry the download

#### Scenario: Local LFS deletions and fetch exclusions

- **WHEN** an incoming source change conflicts with a locally deleted LFS source file
- **THEN** Update refuses that source collision and preserves the deletion, while an unrelated deletion alone does not block Update
- **WHEN** a clone excludes some LFS files from fetching
- **THEN** Update honors those exclusions and leaves excluded content as pointers

#### Scenario: Running Update again finishes an unfinished update

- **WHEN** an earlier Update advanced the workspace but its preparation or rebuild failed
- **THEN** the next Update retries only unfinished work despite an unchanged commit and reports the commits already advanced

#### Scenario: Status leaves the Git index alone

- **WHEN** the panel reads repository status for the menu or behind hint
- **THEN** it takes no Git lock, does not rewrite the index and runs no Git beside an active Update

#### Scenario: Behind hint without fetching

- **WHEN** the last fetch found new commits that the workspace does not have
- **THEN** the panel qualifies the behind hint with that repository's last check time, never fetches on its own and does not describe local changes alone as blocking Update

#### Scenario: Workspace cannot be updated

- **WHEN** the workspace is not an independent clone, cannot safely recover unsuitable tracking or lacks required Git LFS for incoming content
- **THEN** its reason is shown without preventing Update from attempting an eligible core checkout

### Requirement: Update does not overlap a run or a rebuild

The control panel SHALL refuse to start Update while desktop setup is busy, Hands capture or other runtime-file maintenance is active, or a rebuild or another update is active, and SHALL refuse a run or a rebuild while an update is active. While a host or preview is running or starting, Update SHALL open its review as usual; the review's Update press SHALL be queued, not refused, SHALL close the review and SHALL NOT open a progress dialog or an Update could not start notice.

#### Scenario: Host running

- **WHEN** a host is running and the person presses Update in its review
- **THEN** the review closes, the panel accepts the press, fetches origin at once and shows Update waiting in the status bar, with no other dialog or notice
- **AND** HEAD, index and files of the core and workspace stay as they were until the app stops
- **AND** when the app stops, checkout, dependency setup, native rebuild and the panel restart run by themselves and the next Run uses the new core

#### Scenario: Hands capture is active

- **WHEN** Hands capture is active and the person starts Update
- **THEN** the panel refuses with a conflict and asks to stop Hands first

#### Scenario: Run during an update

- **WHEN** an update is active and the person starts a run or a rebuild
- **THEN** the panel refuses with a conflict until the update finishes

### Requirement: Update reports the core checkout

The control panel SHALL independently update the running core checkout and selected workspace to freshly fetched origin default-branch commits, report each outcome and update an identical repository only once. A refusal SHALL NOT prevent the other repository's attempt or independent follow-up. The overall job SHALL fail when either repository needs attention without hiding partial success. A workspace kept in place or held on a conflict SHALL be reported, not counted as a failure.

#### Scenario: One Update action for both repositories

- **WHEN** the person opens the panel menu and points at Update
- **THEN** its name is exactly Update and the tooltip describes both repositories with separately qualified check times, without a workspace-only or read-only-core claim

#### Scenario: Core status

- **WHEN** the core is packaged without Git, detached or missing a suitable upstream
- **THEN** the panel reports the specific limitation and recovery action and still attempts the workspace; core without LFS-tracked content does not require Git LFS

#### Scenario: Core behind while only its status is reported

- **WHEN** the core is behind as of its last fetch and the person reads status without starting Update
- **THEN** the panel reports the cached behind state and its check time without claiming that core was freshly checked or updated

#### Scenario: Core behind with a stale remote reference

- **WHEN** core HEAD and cached origin default-branch reference match but the remote has advanced
- **THEN** Update freshly fetches and advances the core, reports its before/after commits and does not derive success from the old reference

#### Scenario: Workspace is the core checkout

- **WHEN** the selected workspace resolves to the same checkout as the core
- **THEN** Update fetches, checks and fast-forwards it once, and reports that both roles refer to that repository

#### Scenario: Core failure and workspace success

- **WHEN** the core has a conflicting source edit, detached HEAD, diverged history, an unsuitable upstream or cannot fetch, but the workspace can update
- **THEN** the workspace still updates and the job fails with actual workspace success and one actionable core failure sentence

#### Scenario: Workspace failure and core success

- **WHEN** the workspace cannot update but the core can
- **THEN** the core still updates and its independent dependency preparation, bundled-component preparation and required core builds run; only source-dependent workspace or cross-repository work is deferred and named

#### Scenario: Workspace kept on its branch and core success

- **WHEN** the core can update and the workspace is kept on its branch because the local default branch holds commits missing from the remote default branch
- **THEN** the core updates, the job succeeds, the workspace line still names the branch and recovery steps, and its source-dependent plugin build is deferred without failing the job
- **AND** a core that cannot update still fails the job beside a kept workspace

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

### Requirement: Explicit actions recover stale public services

Rebuild SHALL include preparing changed embedded services. Run and Build SHALL automatically perform the same needed preparation, and Update SHALL finish with it, using visible steps of the same job. Normal use SHALL expose only Rebuild, not a separate service-setup concept or page. Discovery SHALL remain read-only, unsafe state SHALL be preserved, and any refusal SHALL offer one recovery sentence and a direct control.

#### Scenario: Ordinary pull invalidates activated services

- **WHEN** a pull changes a previously activated public service's inputs and the person starts Run, Build or Rebuild
- **THEN** the action prepares the frozen public services in user-owned storage with visible progress before continuing safely, rather than refusing solely because services are stale

#### Scenario: Setup cannot complete

- **WHEN** required public service preparation fails
- **THEN** a failed job retains the setup output and an actionable retry, without launching an app or claiming the build succeeded

#### Scenario: Unsafe state or loaded module change

- **WHEN** automatic continuation is unsafe because of invalid state, an active consumer or changed executed modules
- **THEN** the panel preserves state and offers retry or the necessary recovery control in place; only truly unavoidable restart ends with one clear sentence and a Restart button, without silently using the old implementation

#### Scenario: Services need setup before a native rebuild

- **WHEN** service setup is pending while the host is outdated
- **THEN** the header and action dialog describe Rebuild as preparing the current application inputs, not solely native compilation, and that action prepares services before rebuilding without separate setup or unexplained job-start failure

#### Scenario: New immutable service generation

- **WHEN** refreshed services can be loaded from new immutable module paths while consumers are idle
- **THEN** the panel reloads them and continues the action without asking the person to restart or navigate away

### Requirement: Update rebuild uses the validated native toolchain

Update's native rebuild SHALL select a supported CMake executable and generator using the same validation as the desktop prerequisite check, including when builds run in a fresh process. It SHALL NOT fall back to an incompatible executable merely because it appears first on PATH.

#### Scenario: Competing CMake installations

- **WHEN** PATH contains an unsupported CMake before an installed supported executable and Update needs a native rebuild
- **THEN** Update configures and builds with the supported executable and its validated generator, for host and selected plugins

### Requirement: Hands input display label

The Apps Input dropdown SHALL display Hands for the existing hand-input option where Hand input runs on the app's platform. Its summary SHALL say Hands when Hands is the only choice and count several choices. Its stored value SHALL remain `hand`; existing app settings and provider resolution SHALL remain compatible.

#### Scenario: Existing app uses hand input
- **WHEN** an app whose settings include `hand` opens in Apps on a platform where Hand input runs
- **THEN** the dropdown option says Hands, the summary says Hands or counts it among several choices, and selecting it still saves `hand`

#### Scenario: Hand provider unavailable
- **WHEN** Apps shows an app whose saved inputs include `hand` on a platform where Hand input does not run
- **THEN** Hands is neither listed nor named in the summary, no unavailable explanation is shown, and saving other input choices keeps `hand` in the saved inputs

#### Scenario: Busy dropdown
- **WHEN** a dropdown shows its busy spinner while a choice saves
- **THEN** the spinner is vertically centred in the dropdown button

### Requirement: Module navigation paints its shell independently

Apps, Plugins, Settings, Hands, Debug, Calibration and Design SHALL share Loading feedback delayed by 400ms until critical content and required resources settle. Pending content SHALL retain layout while hidden and inert, and the page SHALL show no scrollbar meanwhile. Only title and usable page menu SHALL remain in pending headers. Independent background scans SHALL not gate Apps. Errors, overlapping views and page exit SHALL clean up loading state.

#### Scenario: Delayed module data
- **WHEN** a person follows a module menu link while its content request is delayed
- **THEN** the header remains visible and usable, Loading appears only after the shared delay, and other header controls return after readiness

#### Scenario: Font service unavailable
- **WHEN** remote fonts are slow or unavailable during module navigation
- **THEN** the header paints with fallback fonts while Loading waits for required resources, including non-lazy images and fonts, and settled failures do not leave it stuck

#### Scenario: Fast content
- **WHEN** content and resources become ready before the threshold
- **THEN** Loading never appears

#### Scenario: Slow content or resources
- **WHEN** either content initialization or required resources remain pending beyond the threshold
- **THEN** Loading appears and remains until both are ready, rather than using a fixed display timeout

#### Scenario: Hidden content taller than the window
- **WHEN** Loading shows over pending content that is taller than the window
- **THEN** the page shows no scrollbar, and its scrollbar returns when the page shows

#### Scenario: Overlapping views and exit
- **WHEN** a newer view begins before an older one settles, or the page exits
- **THEN** older completion cannot clear newer loading and exit cancels delayed feedback

### Requirement: Passive remote updates share maintenance indicators

The panel SHALL check the core and selected workspace origin default branches at startup and every five minutes while idle with a lightweight query that neither fetches, pulls nor changes repository files. When it finds new commits, the panel SHALL read the list Update opens, fetching only origin's default branch into its remote-tracking ref, and SHALL make Update eligible under the maintenance priority, with its own colour and reason on hover, only once that list is read.

#### Scenario: Either repository has a new remote tip
- **WHEN** a successful lightweight query advertises a default-branch commit not present locally in either repository and no higher-priority action is needed
- **THEN** the panel reads the list Update opens, and Update then shows in the update colour with the list's title, such as 1 new change, on hover

#### Scenario: The list cannot be read
- **WHEN** the lightweight query finds a new commit but reading the list Update opens fails
- **THEN** Update does not show for that commit and no notice appears
- **AND** the panel reads the list again by itself after 30 seconds, doubling the wait after each failure up to five minutes, and shows Update once a read succeeds

#### Scenario: A newer commit while Update shows
- **WHEN** a later check finds a newer default-branch commit while Update already shows
- **THEN** Update keeps its offer and opens the list it has until the newer list is read in the background, and then offers the newer commit

#### Scenario: Workspace settings change locally
- **WHEN** local project or preference files change without a new remote default-branch commit
- **THEN** those files neither produce nor clear Update availability

#### Scenario: Background job active
- **WHEN** startup or a periodic check becomes due while any job is queued or running
- **THEN** no remote check or list read starts until the panel is idle, and a job that starts stops a list read no open dialog waits for, so no background remote query or fetch overlaps it

#### Scenario: Remote unavailable
- **WHEN** a remote query times out, fails authentication or cannot connect
- **THEN** it ends silently without prompting, fetching, altering files or blocking the page and does not claim a successful fresh check

#### Scenario: No new remote commit
- **WHEN** the remote default-branch tip is already contained in local history or both roles resolve to the same checkout
- **THEN** existing local commits do not cause a false update indication and the identical checkout is queried only once per check

#### Scenario: Start immediately after successful Update
- **WHEN** an explicit Update proves the advertised commits are included locally and the person starts an app before another passive check succeeds
- **THEN** the previous offer does not reappear for those commits
- **AND** an offer for a repository the Update did not prove is not cleared by the other repository's success; when the Update moved a repository, that offer stays hidden until the check that follows the Update reads its list again

#### Scenario: A new remote commit after Update
- **WHEN** the next successful passive check finds a new default-branch commit after Update
- **THEN** the shared status bar can offer Update again under the normal maintenance priority

### Requirement: App settings saves do not move primary actions

App settings SHALL persist in the background without showing saving text or moving the Start action, which lives in the header. A failed save SHALL show short accessible error feedback, while retaining the existing safe retry and ordering behavior.

#### Scenario: Save pending or successful

- **WHEN** Display, Input or platform options change and a save is pending or succeeds
- **THEN** no saving message appears and the header Start action does not move

#### Scenario: Save fails

- **WHEN** a settings write fails
- **THEN** a short error is visible and accessible without shifting the Start action, and unsafe stale settings are not silently used

### Requirement: Maintenance progress logs support copying

Every shared log-bearing maintenance progress dialog SHALL offer the existing Jobs-style Copy job log button at the log box's top right whenever the log box is shown, in running and failed states and in successful states that show output. Copy SHALL use the complete currently available job log rather than only the visible tail. When a finished job shows only its summary and hides the log box, the copy action SHALL be hidden too.

#### Scenario: Running or failed maintenance

- **WHEN** a Rebuild, Update or prerequisite progress dialog displays output during work or after failure
- **THEN** its top-right copy action copies all available log lines with the existing clipboard feedback behavior

#### Scenario: Finished Update summary

- **WHEN** an Update finishes and the dialog shows its repository summary without the log box
- **THEN** no copy action is shown

#### Scenario: Job cannot start or clipboard unavailable

- **WHEN** no job was created or clipboard access fails
- **THEN** copying handles the available diagnostic text or clipboard failure without closing the dialog or hiding its failure information

### Requirement: Update preserves workspace user data

Update SHALL leave workspace plugin settings, panel layout/settings, untracked projects and deliberate deletions exactly local, even when upstream changes those paths; tracked project files follow incoming changes. Such data SHALL NOT block advancement. A locally present generated workspace lock SHALL be preserved, not regenerated. Skipped incoming defaults SHALL be identified with a way to inspect and adopt them; source dependency locks remain source inputs.

#### Scenario: Upstream plugin or panel settings changed

- **WHEN** upstream changes xrb-plugins.json or xrb-panel.json while local settings exist or were deliberately removed
- **THEN** Update succeeds, preserves the local version or deletion without preference merging, and reports in one line that upstream defaults were not applied and can be inspected from the fetched revision before explicit adoption

#### Scenario: Incoming project path collision

- **WHEN** an incoming commit adds, edits or removes paths under the selected workspace's user-project tree, including paths occupied by untracked projects
- **THEN** Update preserves untracked project contents, staged project edits and deliberate deletions, advances safe source paths and never asks the person to commit or move their projects to unblock Update

#### Scenario: Incoming workspace lock changed

- **WHEN** incoming pnpm-lock.yaml differs from the locally present workspace lock generated during ordinary use
- **THEN** Update preserves that lock, succeeds with an upstream-lock-skipped notice and provides inspection/adoption guidance without regenerating dependencies or changing projects

#### Scenario: Fresh workspace template

- **WHEN** a person initializes a workspace from the core template
- **THEN** installation-local plugin and panel settings and their transient write files are ignored by Git, while authored project sources and curated dependency locks are not indiscriminately hidden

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

#### Scenario: Workspace kept on its branch
- **WHEN** an Update that did not fail kept the workspace on its branch to protect local work
- **THEN** the page shows a dismissible warning notice titled Workspace stayed on its branch that names the branch and why it stayed, says when workspace plugins were not rebuilt, and offers Details with full revisions and recovery steps
- **AND** Logs lists the same text, and the page that loads after that Update's restart shows the notice once more

### Requirement: Short maintenance labels

Inline maintenance items SHALL read Rebuild and Update, each in its own colour while needed, with the full reason available on hover. Manual Restart SHALL appear only under More, never as an inline item. Progress dialog logs SHALL keep one fixed height while output streams in.

#### Scenario: Rebuild required

- **WHEN** the host must be rebuilt
- **THEN** the status bar's Rebuild shows in its colour and its hover text names why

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

### Requirement: Post-processing plugin type

Plugins SHALL accept `post-processing` as a manifest type. A plugin that declares a hand mesh and gives no type or the generic `plugin` type SHALL be listed as post-processing.

#### Scenario: Hand mesh plugin listed
- **WHEN** the Plugins page lists a plugin whose manifest declares a hand mesh with type `plugin`
- **THEN** its type reads post-processing

### Requirement: Shared toasts

Panel pages, core and plugins SHALL show short notices as bottom-right toasts with a tone, a title, optional detail, at most one primary action and a dismiss control. Server-side toasts SHALL reach open pages and only offer panel links as actions. Recoverable Hands errors SHALL use a toast instead of an inline message.

#### Scenario: Saving a layer fails
- **WHEN** saving a post-processing layer fails
- **THEN** a toast names the layer and the problem and offers Retry, and no inline error block appears

### Requirement: Native rebuild builds host plugins only

Native Rebuild and its freshness check SHALL build and require a host plugin DLL only for plugins that load into the host. A plugin that declares a hand mesh SHALL be left out of the native plan; its programs are prepared by its own setup.

#### Scenario: Hand-mesh plugin with a CMake project
- **WHEN** Rebuild runs while a selected hand-mesh plugin has a CMakeLists.txt that builds a standalone program
- **THEN** Rebuild neither builds it nor fails for a missing host plugin DLL, and freshness does not report it as outdated

### Requirement: Core-provisioned plugin Python

A plugin SHALL be able to declare an exact Python version and hash-locked wheels, with optional named wheel sets that may use their own https index. Core SHALL provision them with one pinned, verified package manager, as a reusable environment under the user's `~/.xrbuild/python` or inside a plugin's own runtime folder. Downloads that are still needed SHALL join the plugin's install plan and consent.

#### Scenario: Setup-time environment
- **WHEN** a plugin's install plan asks for its Python environment and it is not ready
- **THEN** the plan lists the package manager, interpreter and wheels, Install prepares the environment before the plugin's installer and passes it the interpreter, and a ready environment is reused without downloads

#### Scenario: Runtime-folder placement
- **WHEN** a plugin's install plan asks for Python inside its runtime folder
- **THEN** the exact interpreter is copied there with a path file pointing only at its own library and the runtime's site-packages, the chosen wheel set is installed there as plain files, and the plugin's receipt covers them

#### Scenario: Isolated, exact installation
- **WHEN** core provisions a plugin's Python
- **THEN** the package manager is verified by size and SHA-256, only the declared wheels are installed by hash without dependency resolution or source builds, and no Python or package manager already on the machine is used and PATH and the registry are unchanged

#### Scenario: Invalid declaration
- **WHEN** a manifest declares a version range, a wheel without a SHA-256, a duplicate wheel, an unknown field or a non-https index
- **THEN** the plugin manifest is rejected and nothing is downloaded

### Requirement: Plugin switches lock until confirmed

Every plugin or post-processing layer on/off switch SHALL use one shared behaviour: a click moves the switch to the requested side, locks it and shows the requested state at once; repaints from older data SHALL NOT move it back; it SHALL unlock when the page confirms the requested state, or return to the confirmed side and unlock with a reported reason when the change fails.

#### Scenario: Turning a layer off
- **WHEN** the person turns a post-processing layer off
- **THEN** the switch shows off and is locked, the badge reads Off immediately, and the switch unlocks after the saved state is off, without showing on in between

#### Scenario: Change refused
- **WHEN** saving the change fails
- **THEN** the switch returns to its previous side, unlocks, and a notice names the reason

### Requirement: Settings save errors are toasts

A project settings save that fails or conflicts with another editor SHALL be reported as one error toast naming the reason with a single action (Retry for a failed write, Reload for a conflict), and SHALL NOT add an inline status beside Run. The toast SHALL close when a later save succeeds.

#### Scenario: Save refused
- **WHEN** a settings change cannot be saved
- **THEN** an error toast says Not saved with the reason and offers Retry, Run does not move, and no inline status row appears

### Requirement: Existing embedded working copies follow installed sources

After the panel starts, and when Rebuild or Update finishes, the panel SHALL refresh every existing embedded working copy whose installed source changed, in one visible job, using the same locked preparation and merge rules as Run and Build. Discovery SHALL remain read-only, and a project that was never materialized SHALL stay unmaterialized.

#### Scenario: Restart after a core update

- **WHEN** a pull adds a manifest field such as `componentLibraries` to an embedded app with an existing working copy and the panel restarts
- **THEN** the refresh job updates that working copy and the project list shows the new manifest field without a Run

#### Scenario: Rebuild finishes

- **WHEN** Rebuild or Update completes successfully
- **THEN** it is followed by the same working-copy refresh job

#### Scenario: Never materialized

- **WHEN** an embedded project has no working copy
- **THEN** neither discovery nor the refresh job creates one

### Requirement: Refused embedded refreshes stay visible

An automatic refresh SHALL never overwrite personal edits. A conflict or invalid state SHALL leave the working state unchanged, fail the job and be shown on the project with how to recover. A project whose app is running or that has a job SHALL NOT be refreshed under it; it SHALL show that the update is pending and refresh once idle or on its next Run or Build.

#### Scenario: Conflicting local edit

- **WHEN** an installed source change conflicts with a personal edit in the working copy
- **THEN** the job fails naming the project, the working state and personal files stay unchanged, and the project shows the conflict and that resolving it and running Run or Build retries

#### Scenario: Project in use

- **WHEN** the project's app is running during the refresh
- **THEN** its working copy is left untouched, the project shows that the update follows when it is idle, and the refresh runs once the run ends

### Requirement: Header run control and status

The Apps and Hands pages SHALL show Start and Stop as a single play or stop icon centred in the header, usable from every tab, disabled while starting or stopping, and a status chip after the header title naming the run state (Not started, Starting, Running, Stopping, Stopped) without ellipses. Fullscreen Hands SHALL move the icon and the frame-rate meters into the viewer, and its controls SHALL fade after a short idle time and return on input.

#### Scenario: Starting from another tab
- **WHEN** an app is selected and the Publish, Build or Settings tab is open
- **THEN** the header icon starts it with the remembered Develop choices

#### Scenario: Status after refresh
- **WHEN** the page reloads
- **THEN** the status chip appears only once the real run state is known, without a guessed label first

### Requirement: Maintenance progress dialog actions

Job progress dialogs SHALL NOT offer View job and SHALL close through the corner X, which only hides the dialog while its job keeps running. While a job runs the only action SHALL be Cancel, shown from the first frame. When a finished job needs a restart that was not performed automatically, the action SHALL be Restart; after a failure Retry SHALL be offered where recovery applies.

#### Scenario: Update needs a restart

- **WHEN** an Update finishes, reports that a restart is needed and the panel did not restart automatically
- **THEN** the dialog shows Restart as its only button and the corner X, with no Close button and no Autoclose toggle

#### Scenario: Closing a running job

- **WHEN** a job is running and its dialog's corner X is pressed
- **THEN** the dialog closes and the job keeps running in Jobs

### Requirement: Analytics empty note

The Analytics card SHALL show "No data yet." when it has nothing to display, matching the Jobs empty note.

#### Scenario: Project without analytics

- **WHEN** a selected project has no analytics data
- **THEN** the Analytics card shows "No data yet."

### Requirement: Shortcut startup frees an occupied port

When the shortcut's port holds an idle XR Build panel of another core or workspace, startup SHALL close it through its clean quit and start this panel, showing "Closing the other XR Build". It SHALL ask first, with Keep it running and Stop and switch, when that panel is busy or the port holds another program. A panel still open after 30 s SHALL be closed.

#### Scenario: Idle XR Build on the port
- **WHEN** the shortcut starts and its port holds an idle XR Build panel of another core or workspace
- **THEN** startup closes it cleanly without a question, waits for the port and starts this shortcut's panel

#### Scenario: Busy XR Build on the port
- **WHEN** that panel has a running app or job
- **THEN** startup shows "The other XR Build is busy" with its reason, Keep it running and Stop and switch, and nothing closes until Stop and switch

#### Scenario: Another program on the port
- **WHEN** the port is held by a program that is not XR Build
- **THEN** startup names the program and its process, offers Keep it running and Stop and switch, and closes it only after Stop and switch

#### Scenario: Keep it running
- **WHEN** the person chooses Keep it running
- **THEN** nothing is closed and startup ends without starting a panel

#### Scenario: The other panel does not close
- **WHEN** the other XR Build is still holding the port 30 s after its clean quit
- **THEN** startup closes its process and starts this shortcut's panel

### Requirement: Panel start agrees with the shortcut about a running panel

The panel's single-instance start SHALL treat a running panel with a different core, workspace or projects as a mismatch, so it never exits as "already running" for a panel the shortcut does not accept.

#### Scenario: Different core on the port
- **WHEN** the panel starts and its port holds a panel of another core with the same workspace
- **THEN** it reports a mismatch instead of "already running"

### Requirement: Per-app hand preset choice

In an applicable app's existing Hands Settings, the Preset control SHALL save its stable reference in the current Run platform's working copy and be locked during that app's run. Named options SHALL follow the standalone Hands library's order, with no separate Default entry. A missing explicit reference SHALL remain selected and unavailable.

#### Scenario: App without a choice
- **WHEN** no Hands reference has been chosen in the new working copy
- **THEN** the control shows and operations use the first named preset visible in Hands, or the editable base profile when none exist
- **AND** opening settings or resolving the profile does not create or rewrite app settings

#### Scenario: Choosing a preset
- **WHEN** the person chooses a different listed Hands preset
- **THEN** its stable id is saved in this app's current-platform working copy and displayed after reload

#### Scenario: App without component settings
- **WHEN** an app exposes no component settings but supports Hands Settings
- **THEN** its Settings tab still contains the Hands Preset choice

#### Scenario: Chosen preset no longer exists
- **WHEN** the working copy references a deleted named preset
- **THEN** it remains selected as unavailable and does not resolve to the first preset or the base profile

#### Scenario: Embedded app
- **WHEN** the person chooses a preset for a read-only embedded app
- **THEN** only that app's private working copy changes and product sources remain untouched

#### Scenario: Matching Hands order
- **WHEN** Hands has named presets in a persisted order, regardless of the hidden base entry's position
- **THEN** the app dropdown lists the named presets with the same names and order and no separate Default entry, plus its own unavailable reference when applicable

#### Scenario: Legacy or missing reference
- **WHEN** the app still has a legacy app-level choice but no current-platform working reference
- **THEN** the legacy selection is not imported, and the absence of a new choice uses the normal unset default without rewriting the manifest or personal settings

#### Scenario: No named presets
- **WHEN** no named presets exist and no explicit reference is selected
- **THEN** the dropdown has no selectable entries and shows a disabled No presets placeholder, while operations retain the editable base-profile default

#### Scenario: Live tuning after legacy resolution
- **WHEN** an app with no new reference starts with the normal unset default
- **THEN** Hands controls the resolved launch profile and its disabled icon-only preset control identifies the concrete preset and app through its accessible name, not visible name text

### Requirement: App preset applies at start to run, publish and package

Run, Publish, Build and Export SHALL consume the applicable Hands reference resolved once at admission. Managed desktop runs SHALL also use admitted post-processing. Built outputs SHALL keep their frozen skeleton snapshot within the existing target processing boundaries, regardless of later preset edits.

#### Scenario: Direct run
- **WHEN** an app with a chosen Hands reference starts from Apps
- **THEN** it uses that preset's skeleton provider and values rather than the idle editor's selection

#### Scenario: Package for a station platform
- **WHEN** an app with a chosen preset is packaged for a host platform plugin
- **THEN** the package freezes its skeleton provider and Transform and Display values for use without the panel

#### Scenario: Preset edited after packaging
- **WHEN** the preset changes or is deleted after packaging
- **THEN** that package retains its build-time snapshot

#### Scenario: Packaged app opened from a packaged Launcher
- **WHEN** a packaged app opens from a packaged Launcher
- **THEN** it uses its own package's embedded preset snapshot

#### Scenario: Publish
- **WHEN** an app with a chosen, applicable Hands preset is published
- **THEN** the published app carries that preset's Transform and Display values without enabling mesh processing in web builds

#### Scenario: Missing preset at start
- **WHEN** a new explicit Hands preset is absent at admission and applicable to the operation
- **THEN** the operation refuses with the chosen reference's unavailable reason, without substitution or settings rewrite

### Requirement: Apps opened from Launcher follow Launcher's preset

An app opened from a Launcher run started by the panel SHALL use the hand source and values of that Launcher run, regardless of the app's own Hand preset choice. The same app started directly SHALL use its own choice.

#### Scenario: Child with a different preset
- **WHEN** Launcher runs with one preset and opens an app whose own choice is another preset
- **THEN** the app shows hands with the Launcher run's values

#### Scenario: Same app started directly
- **WHEN** that app is started from the Apps page
- **THEN** it uses its own Hand preset

### Requirement: Project header gear menu

The project header SHALL show a gear icon on the right that opens a menu with Export ZIP… and Open JSON…. Open JSON… SHALL keep the previous manifest action. Export ZIP… SHALL run as a background job and open the output folder when it succeeds.

#### Scenario: Export from the header
- **WHEN** an app is selected and the person chooses Export ZIP… in the gear menu
- **THEN** an export job starts, its log is shown, and the output folder opens on success

#### Scenario: Menu labels
- **WHEN** the person opens the gear menu
- **THEN** its items read Export ZIP… and Open JSON…, each ending in an ellipsis because it opens more

### Requirement: Content-fit workspace sidebars

Apps, Plugins, Settings, Design, Hands and Debug sidebars SHALL fit their visible content rather than fill unused viewport height. Long content SHALL remain bounded by available height with scrolling. Existing sidebar widths, resize preferences, sticky positioning where applicable and narrow-screen layouts SHALL remain intact.

#### Scenario: Short content or a smaller active tab
- **WHEN** a sidebar has a short list or the person changes to a shorter tab
- **THEN** its card shrinks to the visible content instead of retaining a stretched empty region

#### Scenario: Long sidebar content
- **WHEN** content exceeds the available viewport height
- **THEN** the sidebar remains bounded and its contents scroll without hiding controls or changing its saved width

### Requirement: Reusable compact dropdown

The shared design system SHALL expose an opt-in compact native-select enhancement with a 28px control, stable longest-option sizing and end-aligned popup positioning. It SHALL preserve normal select semantics, keyboard navigation, disabled states and viewport bounds. The Design gallery SHALL show enabled and disabled examples; Apps Debug profiles and the Design case picker SHALL reuse this component.

#### Scenario: Stable compact selection
- **WHEN** a compact dropdown changes between short and long option labels
- **THEN** its longest-option width remains stable, adjacent controls do not move and its popup aligns to the requested edge within the viewport

#### Scenario: Balanced Debug header
- **WHEN** the app Debug header is visible
- **THEN** its title, enable switch and compact dropdown share a vertical center, with balanced whitespace above the controls and before the widgets

### Requirement: Missing provider validation uses a toast

An app launch rejected because Hands lacks a provider choice SHALL show the shared non-blocking toast with an Open Hands action rather than a generic failure dialog. Repeated attempts SHALL replace the same toast. The launch SHALL remain rejected, and unexpected failures SHALL retain their detailed dialog.

#### Scenario: Recoverable provider choice
- **WHEN** a launch responds with the missing Hands provider validation
- **THEN** an accessible toast explains the missing choice without opening a modal or admitting a run

#### Scenario: Unexpected launch failure
- **WHEN** a different or unexpected startup failure occurs
- **THEN** the existing detailed error presentation remains available

### Requirement: Consistent header and action geometry

Headers SHALL hold no maintenance items; Design's title has no picker beside it. Hands' preset icon SHALL share the trailing edge inset used by shared header action icons. Circled check/error icons SHALL share frames, ring dimensions and stroke weights with optically balanced inner glyphs. Shared add actions SHALL use solid borders at rest and on hover or keyboard focus.

#### Scenario: Shared header icons and maintenance
- **WHEN** Design or Hands headers are displayed
- **THEN** maintenance stays in the status bar, not the header, and the preset icon's trailing inset matches standard header actions

#### Scenario: Solid add actions
- **WHEN** a New project add action is idle, hovered or keyboard-focused
- **THEN** its border remains solid and its hover uses the same surface, neutral border and foreground as ordinary sidebar items, without changing dimensions, keyboard focus or disabled semantics

### Requirement: Shared thin tab and search indicators

Text, activity, compact, icon and legacy tabs, not secondary tabs, SHALL use one rounded accent underline on the divider, 1px in whole device pixels. Search underlines SHALL use the same thickness. Selection changes SHALL animate consistently even without DOM IDs, entry and resize SHALL snap to the selected tab, and reduced motion SHALL disable transitions. Icon tab strips SHALL align their first visible icon and trailing action icon with equal optical insets, including after overflow changes.

#### Scenario: Consistent underline geometry
- **WHEN** tabs or search render on any core page
- **THEN** their indicator has the same 1-pixel height, colour, edge shape and divider alignment

#### Scenario: Compact icon edges
- **WHEN** tabs switch to icons or the visible overflow selection changes
- **THEN** leading and trailing icon frames remain equally inset using shared component geometry

#### Scenario: Same thickness at a fractional display scale

- **WHEN** the panel shows several tab bars at a fractional display scale such as 150% or 187.5%, each bar at its own sub-pixel position
- **THEN** every selected-tab underline covers the same whole number of device pixel rows, 1px rounded to the nearest device pixel: two at 150% and 187.5%, one at 100% and 125%

#### Scenario: One search bar wherever it opens
- **WHEN** the person opens the search in Debug Tests' Cases, the Apps sidebar or the Design section, inside a React-drawn area or not
- **THEN** the open search draws the same thin line across its whole strip
- **AND** the Apps search's name and placeholder read Search projects, shown whole

### Requirement: Shared tab-block motion and bright selection

Selected tab text/icons and sidebar choices SHALL use the theme foreground, white in dark mode. Pointer and keyboard tab changes, and folding or unfolding the Runtime or App card or the app card's Builds or Live list, SHALL reuse the shared 220ms height transition on that card or sidebar. Rapid switches SHALL retarget; reduced motion SHALL skip interpolation. Cleanup SHALL restore natural sizing and scrolling without transient scrollbar flashes or clipped underlines.

#### Scenario: Compact sidebar tab change
- **WHEN** the person switches Hands, Debug or another tabbed block between different content heights
- **THEN** its container animates to the new height without transient scrollbars or losing the selected underline

#### Scenario: Interrupted motion and cleanup
- **WHEN** tabs switch rapidly, reduced motion is enabled or an animated block is disposed
- **THEN** motion retargets from its current height or skips interpolation, and completion or disposal restores natural sizing and scrolling

#### Scenario: App card tab change
- **WHEN** the person switches an app's Run, Build or Publish tab by pointer or keyboard
- **THEN** the app card eases to the new tab's height with the same transition as the Runtime card's tabs, and ends at that tab's natural height

#### Scenario: Runtime or App card fold
- **WHEN** the person folds or unfolds the Runtime or App card with its chevron
- **THEN** that card eases to its new height with the same transition as a tab switch, what is below it follows its edge on every frame, and it ends at its natural height

#### Scenario: Builds or Live list fold
- **WHEN** the person folds or unfolds the Builds list on Build or the Live list on Publish with its chevron
- **THEN** the app card eases to its new height with the same transition as its tab switch, the Runtime card below follows its edge on every frame, and with reduced motion the card takes its new height at once

### Requirement: Immediate shared preset menus

Preset icons SHALL open their menu synchronously with cached choices or an initial loading row, without disabling the trigger for read requests. Background reads SHALL be deduplicated, preserve revision-protected mutations and never reopen dismissed menus. Hands legacy import SHALL be deduplicated and retryable.

#### Scenario: Slow preset read
- **WHEN** a cached or initial preset read is delayed
- **THEN** clicking the icon immediately opens or closes the menu, cached choices remain usable, and late responses cannot undo dismissal or overwrite completed edits

### Requirement: Matched run controls and FPS badges

Shared Play/Stop buttons SHALL be square and use the same 34-pixel height token as header FPS badges, without changing accessible Start/Stop labels, tooltips or focus behavior.

#### Scenario: Header consistency in either run state
- **WHEN** a header displays Play or Stop beside an FPS badge
- **THEN** the button width and height equal the badge height

### Requirement: Shared sidebar sizing and balanced footers

Hands and Debug SHALL share the 340-pixel tool sidebar default, independent of initial stacked layouts. All resizable sidebars SHALL clamp to the shared 270-pixel compact minimum while preserving independent tool widths. Sidebar footers SHALL use the same 16-pixel bottom inset as other cards without an extra trailing add-action margin.

#### Scenario: Minimum width and footer
- **WHEN** the Apps sidebar is resized smaller or ends with New project
- **THEN** it clamps at 270 pixels and its last button ends 16 pixels above the inside bottom edge

### Requirement: Running app control in every header

While an app run started from Apps is starting, running or stopping, the header of every panel page other than Apps SHALL show that app's name and lifecycle status and a Stop button that stops it. Debug's background run and Hands sessions SHALL NOT be shown this way; they keep stopping when their page is left. While the app runs, a page's own idle Start and status SHALL be replaced by the app's control, except a live Hands session keeps its own Stop.

#### Scenario: Switching pages while an app runs

- **WHEN** an app runs and the person opens Hands, Debug, Cameras, Plugins or Settings
- **THEN** the header shows the app's status and an enabled Stop, and pressing Stop stops the app

#### Scenario: Debug background run

- **WHEN** Debug's background scene runs and the person leaves the Debug page
- **THEN** the run stops as before and no app control appears in other headers

### Requirement: Workspace plugin builds are shared between core checkouts

A workspace plugin's native build receipt SHALL record a line-ending-independent fingerprint of the plugin SDK headers and pinned core dependencies. A complete receipt from another core checkout SHALL be valid when its fingerprint matches; a receipt without one SHALL still require the same core. Hand-mesh plugins SHALL NOT be judged by a native build receipt.

#### Scenario: Hand-mesh folders are not provider folders
- **WHEN** the host lists provider DLL folders
- **THEN** it skips hand-mesh plugin folders, which build their own program through setup

#### Scenario: Development worktree and main checkout

- **WHEN** a workspace plugin was rebuilt by a development worktree whose plugin SDK and pinned dependencies match the main checkout
- **THEN** both panels report the plugin valid and load the same build

#### Scenario: Plugin ABI differs

- **WHEN** the plugin SDK headers or pinned core dependencies differ between the checkouts
- **THEN** the other checkout reports the plugin build as belonging to another source until it rebuilds

#### Scenario: Leftover hand-mesh receipt

- **WHEN** a hand-mesh plugin has a native build receipt left by an older core
- **THEN** the plugin is not reported invalid because of it

### Requirement: Sidebar content fits its width

Sidebar stacks SHALL be one column as wide as the sidebar, so dropdowns, help text and sliders shrink or wrap instead of extending past its edge. A hand post-processing layer card in a narrow sidebar SHALL keep its title, layer switch and remove control on the first row and show Install and its state badge below.

#### Scenario: Narrow Hands sidebar

- **WHEN** the Hands Mesh tab shows a layer with Install and a Prerequisite badge in a sidebar narrower than its single-row header
- **THEN** no control extends past the sidebar and the Add layer and setting dropdowns span the sidebar width like the other tabs

### Requirement: Display offers only ready mesh layers

The Hands Display widget SHALL show the active mesh layer's choice disabled and unchecked, with a hint to install its prerequisites, while that layer still needs Install; the saved choice SHALL be kept for when the layer is ready. Workspace sidebar scrollbars SHALL sit in the sidebar's side padding, not over list items.

#### Scenario: Mesh layer needs Install

- **WHEN** the selected mesh layer shows Install and a Prerequisite badge
- **THEN** its Display checkbox is disabled and unchecked, the count includes only drawable choices, and Skeleton stays selectable

### Requirement: One run control per header

Each page's Start/Stop SHALL share one fixed-width control, centred in the header (after the brand in a window 620px wide or narrower), with its lifecycle status, so neither part moves as the state changes. The status SHALL be as wide as its longest caption, centred, coloured yellow while starting, green while running, red while stopping or failed and muted when idle. The running app's dot in the Apps list SHALL follow the same status at the same moment.

#### Scenario: Run captions
- **WHEN** the run control shows a state
- **THEN** it reads one capitalised lifecycle word (Ready before any run, Starting, Running, Paused, Stopping, Stopped, Failed, Busy or Cleanup), with an app or provider name only in the hover text

#### Scenario: Tracking detail on Hands
- **WHEN** Hands is waiting for hands, sees none, stalls or drops observations
- **THEN** the run control keeps its lifecycle word and the viewport's Display box shows Waiting, No hands, Stalled or Dropped

#### Scenario: Apps list dot
- **WHEN** an app runs
- **THEN** its list dot is steady while running and blinks only while starting or stopping

#### Scenario: Starting an app
- **WHEN** the person presses Start
- **THEN** the control's status reads starting in yellow, then running in green, without the control changing size or position, and the app's list dot follows the same colours

#### Scenario: Idle or missing caption with a contributed control
- **WHEN** a visible Apps, Hands or shared app header is idle or receives an empty caption with a Record contribution after Pause
- **THEN** Ready remains visible in its reserved slot and no button moves horizontally

#### Scenario: Longer contributed lifecycle captions
- **WHEN** the caption changes among Ready, Running, Recording, Saving, Stopped and the other standard lifecycle words
- **THEN** the same fixed status width fits those captions, Start/Pause/Record retain their positions and the whole pill remains centered

#### Scenario: Narrow window
- **WHEN** Apps, Hands or Debug is open in a 420px-wide window and the run control shows any status, a recording's red counter included
- **THEN** the run control follows the brand instead of sitting centred, covers neither the brand nor the controls beside it, and its whole status lies inside the window
- **AND** header controls that no longer fit on the line wrap onto the next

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

### Requirement: Pause in the run control

Every run control SHALL have a Pause button between Start/Stop and the status, enabled only while something runs. Pausing an app or Debug run SHALL hold the page's animation-frame loop so the last frame stays on screen until Resume; the host SHALL keep the paused state for reconnecting pages, and a new or ended run SHALL never be paused. The control SHALL respond on the click before the host confirms.

#### Scenario: Paused Debug cards
- **WHEN** a run is paused
- **THEN** its Debug cards on the Debug page and the app's Debug card hold their values and show the newest values again on Resume

#### Scenario: Pausing Hands
- **WHEN** the person pauses Hands
- **THEN** the last hands stay drawn and follow Display changes while acquisition continues

#### Scenario: Pausing a running app
- **WHEN** the person presses Pause while an app runs
- **THEN** the button shows pressed and the status reads paused at once, the app stops updating with its last frame visible, and Resume continues it

### Requirement: Cancel a running rebuild

Update and host Rebuild SHALL offer Cancel and stop only their owned process trees and later steps. Cancellation SHALL end as cancelled, not failed, after owned cleanup finishes. It SHALL preserve retry state without rolling back completed disk changes or restarting the panel. Unsupported job kinds SHALL refuse this cancellation action.

#### Scenario: Cancelling a rebuild
- **WHEN** the person presses Cancel while the host rebuilds
- **THEN** its process tree stops, no further build step starts, and the job ends as cancelled after cleanup
- **AND** the dialog retains its last header and Cancel label while cleanup drains, then closes; a later Rebuild can retry unfinished work

### Requirement: Capitalised status captions

Every label SHALL start with a capital letter and continue in lowercase unless a name. Values such as ids, file names, units and addresses keep their spelling. Rebuild and Update in the status bar, the manual Restart action in More and every run status SHALL use capitalised captions, and each state SHALL read one word and tone from the design system's status list.

#### Scenario: Outdated panel
- **WHEN** the panel's server code changed after it started
- **THEN** More offers Restart, and no Restart badge appears in the status bar

#### Scenario: A job's state
- **WHEN** Jobs shows a queued, running, done, failed or cancelled job
- **THEN** its pill reads Queued, Running, Done, Failed or Cancelled, and Running is green

### Requirement: Rate widgets stay in the header

On Apps and Hands, the header's frame-rate and hand-tracking widgets SHALL stay visible beside the run control when nothing runs, reading -- instead of disappearing, so the header keeps one layout. Both SHALL read in fps, the render widget with a screen icon and the tracking widget with the hand icon, in the unit's muted grey.

#### Scenario: Nothing running
- **WHEN** no app or Hands session runs
- **THEN** the header still shows the render and tracking fps widgets, each with its icon, and --

### Requirement: App item run dot and Preset label

An app item in the project list SHALL show its run-state dot in the item's top-right corner. An app's Settings tab SHALL label its hand preset choice Preset under the Hands heading.

#### Scenario: Running app
- **WHEN** an app is starting, running, paused or stopping
- **THEN** its item shows the coloured run dot at the top-right corner

#### Scenario: Hands settings
- **WHEN** an app's Settings tab shows the Hands group
- **THEN** its preset field is labelled Preset

### Requirement: Embedded dev runs follow core runtime edits

While an embedded app runs with its development server, the panel SHALL mirror changes to the core's runtime package (its manifest, readme and sources) into that run's working-generation runtime copy, so the development server reloads them. The mirrored copy SHALL equal the core runtime, SHALL NOT include app sources or personal edits, and SHALL NOT change a custom project's own runtime copy. Mirroring SHALL stop when the run stops.

#### Scenario: Theme edit during a dev run

- **WHEN** UI Kit runs with Dev server checked and a file in the core's runtime sources is saved
- **THEN** the running app reloads with the change without a rebuild, and the run log names the mirrored file

#### Scenario: Next run after live edits

- **WHEN** the dev run stops after mirrored edits and UI Kit is run or built again
- **THEN** the panel accepts that working generation's runtime without an integrity error

#### Scenario: Built run

- **WHEN** an embedded app runs from built output without the development server
- **THEN** no runtime file is mirrored

#### Scenario: Custom project

- **WHEN** a custom project with its own vendored runtime runs with its development server
- **THEN** its runtime copy is never written by the panel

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

### Requirement: Shortcut conflict dialog matches maintenance progress

The shortcut's occupied-port dialog SHALL use the maintenance spinner, title and subtitle, a borderless themed log and an accessible inset copy icon. Keep it running and primary Stop and switch SHALL share one right-aligned row. Visible Core and Startup log path lines SHALL be omitted without changing consent or copied diagnostics.

#### Scenario: Another program holds the port
- **WHEN** startup asks permission to stop another port holder
- **THEN** the dialog uses shared log/copy treatment and keeps both actions on one row, including a narrow viewport

### Requirement: Port switching omits the setup continuation hint

Startup progress SHALL never show a setup-continuation hint: while checking, installing, starting or switching ports, including after reload, the dialog footer SHALL carry no text. Only a failed startup SHALL show footer guidance, naming Retry.

#### Scenario: Confirmed switch is in progress
- **WHEN** startup is stopping the confirmed holder or starting the selected panel
- **THEN** no hint claims setup keeps running after the tab closes, including after reloading the progress page

#### Scenario: Startup is running
- **WHEN** startup is checking, installing dependencies or starting the panel
- **THEN** the dialog shows its title, message and log with no footer hint

#### Scenario: Startup failed
- **WHEN** startup fails
- **THEN** the footer says to fix the reported problem and choose Retry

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

### Requirement: Development snapshot freshness and reuse

Ordinary launches SHALL reuse snapshot files and settings without recopying assets, adopt changed source plugin code, warn only on changed plugin settings, and exactly copy only new or re-prepared runtime generations. First launch and refresh SHALL prepare a uniquely named generation at its final path and select it atomically only after successful preparation. Preparation and running launches SHALL exclude concurrent refresh, including through an in-panel restart.

#### Scenario: Relaunch unchanged snapshot
- **WHEN** a prepared snapshot launches without refresh
- **THEN** settings and asset files remain unchanged and no workspace or runtime payload is recopied

#### Scenario: Runtime prepared after the snapshot
- **WHEN** a runtime generation is prepared or re-prepared in the regular user root and the snapshot launches without refresh
- **THEN** that generation is copied into the snapshot and development settings stay unchanged

#### Scenario: Source plugin changes
- **WHEN** source plugin files are added, removed or changed and the snapshot launches without refresh
- **THEN** the snapshot's plugin code is replaced by the source plugin code, its native builds are rebound, and development settings stay unchanged

#### Scenario: Source plugin settings change
- **WHEN** the source plugin settings file differs from the one the snapshot was prepared from
- **THEN** the command warns that the snapshot settings are stale and names the refresh flag without replacing development edits

#### Scenario: Runtime copied exactly
- **WHEN** a prepared runtime generation contains lock-named or other transient-looking files
- **THEN** the snapshot copy contains every one of its files, so its recorded inputs still match

#### Scenario: Explicit refresh
- **WHEN** explicit refresh is requested while the snapshot is idle, even if an external directory handle denies renaming its root
- **THEN** current source content is prepared under a new final path, the old snapshot remains at its existing path as a reported backup and the refreshed copy starts without renaming either tree

#### Scenario: Preparation fails before selection
- **WHEN** copying, path rebasing or required application or native preparation fails on first launch or refresh
- **THEN** no incomplete generation becomes current and any previously selected copy remains selected

#### Scenario: Legacy snapshot at the plain path
- **WHEN** a launch finds a validated existing snapshot in the old layout without a generation receipt
- **THEN** a non-refresh launch reuses it at the same path without a full copy, and a refresh can retain it in place as the previous snapshot

#### Scenario: Repository shortcut matches the selected generation
- **WHEN** a linked checkout starts its first isolated panel through the repository shortcut or reopens that running panel
- **THEN** the shortcut accepts the serving child for the exact checkout and selected workspace and projects, without offering to switch away from that child or accepting another group as the target

#### Scenario: Legacy migration metadata is held open
- **WHEN** a refresh preserves the legacy development identity durably but the old copy's diagnostic migration receipt cannot be replaced
- **THEN** the new generation can become current without modifying that receipt, and destructive cleanup still requires verified preservation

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

### Requirement: Packager setup checklist

When a packager reports its prerequisites as a list of steps, Setup SHALL open a checklist showing each step's state. A missing step the packager can install SHALL offer Install, enabled only after its license checkbox is ticked, and SHALL run as a cancellable job whose progress opens at once. Build SHALL replace Setup once every step is ready.

#### Scenario: Installing one prerequisite

- **WHEN** a missing step is installable and its license checkbox is ticked
- **THEN** Install runs that step as a job, and the checklist returns with the step ready when the job ends

#### Scenario: All prerequisites ready

- **WHEN** every step of the packager's checklist is ready
- **THEN** the Build tab shows Build instead of Setup

### Requirement: Publish and Build stay drawn while components are pending

While components need a rebuild, Publish and Build SHALL stay usable with no Rebuild toast, no Rebuild item and no Locked state. Each SHALL prepare what it needs in its own job and show the step in its own control; the progress dialog SHALL open only if that job fails or from Jobs.

#### Scenario: Plugin changed
- **WHEN** application components need a rebuild and Build is selected
- **THEN** Build keeps its platforms, package title, version and Builds list, Build stays enabled, and no toast or status bar item offers Rebuild

#### Scenario: Build prepares quietly
- **WHEN** the person presses Build while components need a rebuild
- **THEN** no progress dialog opens, the button's spinner names the preparation step, and the dialog opens with Retry only if the job fails

#### Scenario: Locked Build on a Headset choice
- **WHEN** Build has Headset as the Build target while Browser is the Run platform
- **THEN** Build keeps its choice and the lower Settings card continues to show applicable Browser settings

### Requirement: Interrupted component rebuild recovers

An application component or embedded operation lock whose recorded process is no longer running SHALL count as left by an interrupted run: readers SHALL report that Rebuild is needed without changing it, and Rebuild or Retry SHALL remove it if unchanged and continue. A lock held by a running process, or one that cannot be read, SHALL stay untouched; the error SHALL fit one line and the job output SHALL say what to do.

#### Scenario: Panel stopped during a component rebuild
- **WHEN** Rebuild runs after a panel was stopped while rebuilding application components
- **THEN** it removes the leftover lock, notes that in its output and finishes the rebuild

#### Scenario: Lock held or unreadable
- **WHEN** another running process holds the lock, or the lock cannot be read
- **THEN** the lock stays untouched, the one-line error says to wait and Retry or to read the output, and the output names the lock file to delete before Retry

### Requirement: Run rates show once the run has started

The header render and tracking fps meters SHALL read -- while no app runs and SHALL stay -- when a run starts until the app has drawn frames steadily for one second, never showing the previous run's or warm-up values. Tracking fps SHALL also wait for hand tracking to run; failed hand states SHALL still show at once.

#### Scenario: Starting an app
- **WHEN** an app starts after a previous run and first reports warm-up rates
- **THEN** both meters read -- until it has drawn steadily for a second, then show its current rates

### Requirement: Saved settings lock with the run

While an app runs, its saved settings and their dropdowns SHALL be locked, and they SHALL unlock as soon as it stops. A locked field SHALL never send a save. A rejected save SHALL name the setting and the reason in one sentence instead of a generic "invalid settings".

#### Scenario: Choosing a display after a run
- **WHEN** an app has stopped and the user chooses another Display
- **THEN** the field is unlocked and its choice saves, never an empty display

#### Scenario: Rejected setting
- **WHEN** the server rejects a saved setting
- **THEN** the Not saved toast names it and why, such as "Display must be a provider name"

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

### Requirement: Activity console on every page

Each page with the status bar SHALL use its left-hand Jobs, Logs, Debug and available contributed tabs as the only drawer switcher. Each tab SHALL open its view in the full-width drawer above the bar, or collapse it if active. The drawer SHALL resize from its top edge between 160 pixels and 70% of the window, close with Esc or its Hide chevron, and remember its height, tab, open state and tab order. Apps SHALL have no activity column.

#### Scenario: Opening from the status bar
- **WHEN** the person clicks Logs on Apps, Hands or Cameras
- **THEN** the drawer opens on Logs above the status bar, and clicking Logs again closes it
- **AND** only the open view is marked active in the status bar, with no active highlight when closed

#### Scenario: The drawer identifies its view without repeating the switcher
- **WHEN** the drawer opens or switches views, including through a job link or restored selection
- **THEN** the former tab row shows just the active title, such as JOBS, in the same uppercase tab-label typography, without a blue underline, interactive label or other tabs
- **AND** the current view's counters, filters and end controls remain in the drawer header

#### Scenario: Keyboard and accessible selection
- **WHEN** the person reaches the console tabs by keyboard
- **THEN** a single named status-bar tablist has one tab stop, each tab identifies its labelled panel, and the selected tab matches the visible panel
- **AND** Left and Right follow the visible order, Home and End reach its ends, and Enter or Space activates the focused item like a click
- **AND** dismissing the drawer from within it returns focus to the corresponding status-bar tab

#### Scenario: Jobs and errors waiting
- **WHEN** jobs are queued or running, or an error line arrives while Logs is not shown
- **THEN** Jobs shows how many are active and Logs shows a red dot until the Logs tab is seen

#### Scenario: Job link
- **WHEN** a page opens with `?job=` naming a retained job
- **THEN** the drawer opens on Jobs with that job's output expanded and in view, letting its state through the state filter

#### Scenario: Reordered tabs
- **WHEN** the person drags Jobs after Debug in the status bar with the drawer open or closed
- **THEN** the default built-in order becomes Logs, Debug, Jobs without toggling the drawer or switching views
- **AND** all pages in this browser keep the new order after reload, independently of Settings tabs and maintenance actions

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

### Requirement: Inverted activity filters

Every chip group in the console (job states; log sources App, Hands, Jobs, Panel and plugin debug output; log levels) SHALL select rather than hide: with no chip selected everything shows; selected chips show only their items, OR within a group and AND across groups. Selected chips SHALL look pressed and coloured, unselected neutral, with counts always visible. Each group's selection SHALL be remembered.

#### Scenario: Selecting levels
- **WHEN** no level is selected and the person selects Errors, then Warnings, then deselects Errors
- **THEN** the list shows everything, then only errors, then errors and warnings, then only warnings

#### Scenario: Across groups
- **WHEN** Warnings and the Hands source are selected
- **THEN** only Hands warnings show

#### Scenario: Job states
- **WHEN** the person selects Failed in Jobs
- **THEN** only failed jobs show, and the selection survives a reload

#### Scenario: Chip order
- **WHEN** the console shows Jobs or Logs
- **THEN** job chips read Queued, Running, Done, Cancelled, Failed; log chips read App (with the app's dev server lines), Hands, Jobs, Panel, then Messages, Warnings, Errors

### Requirement: Hand events in the activity console

The panel SHALL keep an in-memory history of up to 1000 short lines (source, level info, warn or err, and text), list it at `GET /api/activity`, accept same-origin lines at `POST /api/activity` for known sources only, clear it at `POST /api/activity/clear` and stream each new line as an `activity` event. The same line twice in a row for a source SHALL be kept once. Hand sessions SHALL record their lines there.

#### Scenario: Session lines
- **WHEN** a Hands session starts, runs and stops
- **THEN** Logs on every page shows, under Hands, a starting line, a running line naming the provider and a stopped line

#### Scenario: Opening from Hands
- **WHEN** the person opens Logs from the Hands page
- **THEN** only the Hands source is selected for that opening, and the saved selection on other pages is unchanged

#### Scenario: Refused line
- **WHEN** another origin posts a line, or a line names an unknown source or level
- **THEN** the panel refuses it and the history is unchanged

### Requirement: Console Debug shows the running app

The console Debug tab SHALL show the running app's live widgets for the resolved layouts regardless of the app selected in Apps or the in-app overlay's visibility. It SHALL have no single-choice profile chips or other editor for the app's selected layouts; lower Settings owns that selection. The drawer SHALL omit the Hand timeline section and its capture controls; diagnostic capture and download APIs SHALL remain available.

#### Scenario: Nothing running
- **WHEN** no app runs
- **THEN** the tab shows “No debug yet.” and no widgets

#### Scenario: Opt-in hand timeline capture
- **WHEN** a diagnostic client requests a hand timeline for a supported run
- **THEN** the panel can report capture state and serve the completed trace for the owning app without adding a Hand timeline section to Debug

#### Scenario: Another app selected
- **WHEN** an app runs and the person selects a different app on Apps
- **THEN** the console keeps the running app's widgets, independent of the selected app's saved settings

#### Scenario: Choosing a profile
- **WHEN** the person wants to select layout IDs for an app
- **THEN** the app's lower Debug Settings provides a keyboard-accessible multi-select, and the console has no competing profile chips or picker
- **AND** the running widgets follow the admitted layout set and any authorized session-only change, not an unrelated settings edit

### Requirement: Debug overlay app setting

On supported platforms, Debug Settings SHALL show Overlay enablement as a Desktop Run value, saved in the working copy and Run presets and outside browser preferences; without a stored value the app-local choice of earlier versions applies. Authorized edits during a run SHALL affect only that session. An empty saved layout set SHALL disable Overlay and save it Off so selecting a layout later does not turn it on. Console widgets SHALL remain independent of visibility.

#### Scenario: Overlay off
- **GIVEN** the accepted saved setting is On with a nonempty layout selection
- **WHEN** the person turns Overlay Off during an authorized active run
- **THEN** only that run's overlay turns Off, the console keeps its widgets, and the next launch uses the saved On value unless it was independently changed

#### Scenario: Where it shows
- **WHEN** Browser or Headset is the current Run platform, or Debug is unavailable
- **THEN** Settings shows no DEBUG section

#### Scenario: Empty to nonempty across reload
- **GIVEN** Overlay is saved On with one selected layout
- **WHEN** the last layout is removed from the working selection or deleted in standalone Debug, then the panel reloads and the person selects a new layout
- **THEN** the accepted enablement is Off and the next admitted operation keeps it Off until an explicit toggle On
- **AND** there is no rewrite of a previously admitted run or delivery snapshot

#### Scenario: Overlay off while idle
- **WHEN** the person explicitly saves Off while the app is idle with a nonempty layout selection
- **THEN** another client and subsequent supported Run and Build use Off without erasing the selected layouts

#### Scenario: A preset turns the overlay on without a layout
- **WHEN** the person chooses a Run preset that stores Overlay On but none of its Debug layouts exists
- **THEN** no overlay shows, and the switch reads Off and cannot be turned on until a layout is chosen

#### Scenario: An overlay switched on before it was a Run value
- **GIVEN** the overlay was switched On for the app on this computer before it was a Run value
- **WHEN** the app's values hold no Overlay
- **THEN** the overlay stays On with its layouts, and Reset to defaults returns to that choice

### Requirement: Headset apps show the Hands preset tab

The Hands group SHALL be shown only when the current Run platform uses an applicable Hands preset and hand input. Headset SHALL show it as a Hands tab while Hands is ticked in Input, listing every Hands preset. A Browser unable to use the chosen tracker SHALL NOT show it. Hiding the group SHALL NOT remove the saved Hand intent.

#### Scenario: Headset selected
- **WHEN** a hand-input app's Run platform becomes Headset
- **THEN** the platform card shows a Hands tab with the same Hands preset menu other platforms have, the choice is saved with the Headset Run values and reaches the headset page in Dev server, Publish and Build, and a preset part that does not apply on a headset is named by the status pill and hint

#### Scenario: Headset with Hands unticked
- **WHEN** Hands is unticked in Input on Headset
- **THEN** the Hands tab is not shown and the saved preset is kept

#### Scenario: Browser with native-only hands
- **WHEN** a Browser app retains Hand input with a native-only tracker
- **THEN** the Hands tab is absent, General does not list Hands while the choice stays saved, and switching to a compatible Desktop platform shows its own applicable Hands group

### Requirement: One edge rule on every page

Every page SHALL end its content one bottom padding above the status bar. The page scrollbar SHALL run from below the header to that padding above the status bar or open drawer; a sidebar, side panel or console scrollbar SHALL stay 16px inside its content area, below any tab header. Scrolled content SHALL fade over 16px at an edge only while content is hidden past it.

#### Scenario: Scrolled to the end
- **WHEN** a page is scrolled to its end
- **THEN** its last card ends one bottom padding above the status bar and no fade shows at the bottom

#### Scenario: Sidebar below a tab header
- **WHEN** a sidebar with a tab header scrolls
- **THEN** its scrollbar starts 16px below the header, never beside it or over the page header

### Requirement: Plugin settings kept out of Settings

A plugin config field MAY be marked hidden. Settings SHALL neither show nor save a hidden field; the plugin keeps its value in its config file. The Headset toolchain fields SHALL be hidden because Headset setup writes them.

#### Scenario: Headset in Settings
- **WHEN** Settings shows the Headset plugin
- **THEN** neither Reviewed toolchain configured nor User toolchain descriptor appears, and Headset setup still turns Headset builds on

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

### Requirement: Update collision checks follow the incoming change
Update SHALL find untracked or ignored local paths that collide with incoming source by asking only about incoming paths and their parents, never by listing the whole worktree. Its cost SHALL follow the size of the update, not the amount of ignored build output, and every colliding path SHALL still be refused before anything is written.

#### Scenario: Large ignored build output
- **WHEN** Update runs in a workspace holding millions of ignored build files unrelated to the incoming change
- **THEN** the collision check completes without listing those files and the panel keeps running

#### Scenario: Local file where incoming needs a folder
- **WHEN** an untracked local file sits at a parent path of an incoming source file
- **THEN** Update refuses that repository naming the local file and leaves the index and worktree unchanged

### Requirement: A pending platform choice survives project reloads
A platform chosen on an app SHALL stay selected from the click until its save completes, including when the project list reloads meanwhile; a newer choice made during the save SHALL be the one shown and saved. A failed save SHALL return the selector to the saved platform.

#### Scenario: Reload during the save
- **WHEN** the project list reloads while a chosen platform is still being saved
- **THEN** the selector keeps showing the chosen platform and does not return to the previous one

#### Scenario: Save refused
- **WHEN** the platform save fails
- **THEN** the selector shows the platform the server still holds, also after a later reload

### Requirement: Status bar top line

The status bar SHALL show a one-pixel top line in the card outline colour across its full width, in every theme. The page's bottom fade SHALL meet that line with no page content showing between them at any display scale, and the line SHALL stay visible.

#### Scenario: Page content behind the bar
- **WHEN** a page with the bottom fade shows the status bar
- **THEN** the bar's top line is visible between the fade and the bar

#### Scenario: Fractional display scale
- **WHEN** bright content scrolls under the status bar on a display scaled to 187.5%
- **THEN** no row of that content shows between the fade and the bar's top line, at the bar's corners or elsewhere

### Requirement: App Hands preset has no unavailability sentence
An app's Hands preset field SHALL show only its label, the preset choice and the status pill. It SHALL NOT show a sentence under the field explaining why Hand input does not run on the selected platform; the pill's hover text carries the reason.

#### Scenario: Hand input unavailable on the selected platform
- **WHEN** an app's preset cannot provide Hand input on the selected Build or Publish platform
- **THEN** the field shows the preset and its status pill with no explanatory sentence below

### Requirement: Hands applies reads slower than its poll

The Hands page SHALL apply a state read that takes longer than its polling interval. A periodic poll SHALL NOT start while a read is still in flight, so the page's editors mount and its tabs switch on slow workspaces.

#### Scenario: Reads slower than the poll

- **WHEN** every Hands state read takes longer than the polling interval
- **THEN** the adjustment editor still mounts and choosing another tab switches to it

### Requirement: Segmented choices share the dropdown hover

An unselected, enabled segmented choice SHALL show on hover the same fill and border colour as a hovered dropdown, not the accent tint. The pressed choice SHALL look the same hovered as at rest.

#### Scenario: Hovering an unselected choice

- **WHEN** the pointer is over an unselected segmented choice
- **THEN** its fill and border match a hovered dropdown

#### Scenario: Hovering the pressed choice

- **WHEN** the pointer is over the pressed segmented choice
- **THEN** its accent fill and border are unchanged

### Requirement: Embed stays usable during a platform save

The Build package mode dropdown (Embedded or Published) SHALL stay enabled while a platform choice for the same app is being saved. A choice made during that save SHALL be shown immediately and SHALL be written only after the platform save completes, onto the saved manifest, so neither write undoes the other.

#### Scenario: Toggling during the save

- **WHEN** a platform save is pending and the person changes the package mode
- **THEN** the dropdown shows the new mode, no second manifest write starts until the platform save completes, and both the platform and the package mode are then saved

### Requirement: Hands tabs make room for a late tab action

The Hands side panel tab bar SHALL choose between labelled tabs, icon tabs and the overflow menu again whenever a tab action is added, removed or changes size, so an action that appears after the page loaded stays inside the panel.

#### Scenario: Preset action arrives after the tabs

- **WHEN** labelled tabs fill the bar and the preset action is then added and filled
- **THEN** the tabs become icons and the action stays inside the bar

### Requirement: Dev snapshots keep installed packages whole

A development snapshot SHALL copy folders named build or builds when they are inside node_modules, because they are published package content, while still omitting build caches elsewhere in the workspace.

#### Scenario: Package that ships its entry in build

- **WHEN** a snapshot is made of a workspace whose installed package keeps its entry file in a build folder
- **THEN** the snapshot's copy of that package contains the build folder and workspace build caches are still omitted

### Requirement: Floating lists inside modal dialogs
A dropdown list or popover opened from a control inside a modal dialog SHALL show above that dialog and stay usable, as it does on the page.

#### Scenario: Add layer in the Hands dialog
- **WHEN** Add layer is opened in the Apps page's Hands dialog
- **THEN** its list of layers shows above the dialog and a layer can be chosen

### Requirement: One press starts Build
A single press on Build SHALL disable Build and open the build dialog at once, also right after a field that saves on blur was edited or while a packager last known ready is checked again; the build SHALL wait for those and use the value just entered.

#### Scenario: Package title typed before Build
- **WHEN** a package title is typed and Build is pressed once
- **THEN** the build dialog opens and the new title is saved before the package is requested

#### Scenario: Build pressed while the packager is checked again
- **GIVEN** the packager answered ready before and its status is being checked again
- **WHEN** Build is pressed once
- **THEN** Build disables and the build dialog opens at once, and the package is requested only after the check answers ready

### Requirement: Progress dialog subtitle
A progress dialog's subtitle SHALL be one line cut with an ellipsis, with its full text as the tooltip and in the job log; Update results MAY keep one line per repository.

#### Scenario: Long failure reason
- **WHEN** a build fails with a reason longer than one line
- **THEN** the dialog subtitle shows its first line with an ellipsis and the log below shows the whole reason

### Requirement: Plugin dependency installs need a restart
When a loaded plugin package's installed dependencies change, the panel SHALL report that a restart is needed and offer it, so a packager or publisher that failed for a missing dependency loads.

#### Scenario: Missing dependency installed later
- **WHEN** a platform's packager failed to load for a missing dependency and the dependency is then installed
- **THEN** the panel asks for a restart, after which the platform is offered for Build

### Requirement: Build prepares missing runtimes
Before packaging, Build SHALL prepare each runtime generation the package selects that is missing or fails its check, by running the owning plugin's exported runtime preparation in the Build job, and SHALL check the result before staging. A runtime without a preparation SHALL stay blocked as before.

#### Scenario: Tracker runtime never prepared
- **GIVEN** a hand-tracking app whose tracker runtime generation does not exist yet and whose plugin exports a preparation
- **WHEN** Build is pressed
- **THEN** the build log shows the runtime being prepared from files on this machine, and the package is built with it

#### Scenario: Prepared runtime already checks
- **WHEN** Build runs again with the generation prepared and unchanged
- **THEN** it is not prepared again

#### Scenario: Preparation leaves nothing usable
- **WHEN** the plugin's preparation finishes but the generation still fails its check
- **THEN** the build fails naming the runtime and the reason

### Requirement: Build folder names are not author fingerprints
The package check SHALL NOT use a build-configuration, output or package input folder name (such as Release, Debug, x64, dist, input or inputs) alone as an author fingerprint. It SHALL still check the full protected root, its trailing pair when it has at least two folders, and the nearest distinctive folder. A root consisting of one generic folder SHALL be matched only by its full spelling.

#### Scenario: Supplier library names its own Release folder
- **WHEN** a reviewed supplier library contains its own build path ending in Release and the host output folder also ends in Release
- **THEN** the package check accepts the reviewed library, and still refuses a path under the host output folder

#### Scenario: Package input folder names are generic
- **WHEN** a supplier file contains ordinary text naming input or inputs and a protected package staging root ends in either name
- **THEN** that generic name alone does not block the file
- **AND** the full root, its trailing folder pair and its nearest distinctive ancestor still block an author path

#### Scenario: One generic folder at a filesystem root
- **WHEN** a protected root consists of a filesystem root and a single generic folder
- **THEN** only the full protected root spelling is used as its fingerprint

### Requirement: Opening a folder answers at once
Opening a folder or file in the shell from the panel SHALL NOT wait for plugin discovery, and its icon button SHALL show an Opening status pill at once, left of the icon, like the copy confirmation.

#### Scenario: Open package folder
- **WHEN** the person presses Open package folder
- **THEN** Opening appears left of the icon at once, and the panel asks the shell to open it without first scanning plugin sources, and the pill appears without a fade-in and stays steady about three seconds, through any redraw, before it fades out

### Requirement: Package list rows
Each row of an app's package list SHALL show the package file name and its size on one plain line without repeating the app title, a package that appears after the list was first shown SHALL animate into the list once, and a deleted package SHALL slide out the same way in reverse; a row's delete icon SHALL show only while the row is hovered or focused, and the list SHALL sit below the Build button.

#### Scenario: A build finishes
- **GIVEN** the Build tab lists an earlier package
- **WHEN** a new package of that app appears
- **THEN** it slides into the list showing its file name and size, the earlier row does not animate, and a later redraw does not replay it

#### Scenario: A package is deleted
- **WHEN** the person confirms deleting a package
- **THEN** its row slides out, the other rows stay, and the row is gone once the package is deleted

#### Scenario: No builds folder yet

- **GIVEN** a workspace with no builds folder
- **WHEN** the panel serves its pages
- **THEN** it creates no builds folder, and the list follows the folder once the first build makes it

#### Scenario: A package is removed outside the panel
- **WHEN** a package file is deleted from the builds folder in Explorer while the panel is open
- **THEN** its row slides out of the list without a reload

### Requirement: Packages carry the app's names
A Desktop package SHALL name its host after its package ID (<id>.exe), as a Station package does, and its frozen configuration app.json, so no file at the package root carries the tool's name, and the host SHALL read app.json beside it, falling back to xrb-app.json for packages built earlier.

#### Scenario: Extracting a Desktop package
- **WHEN** a person extracts a Desktop package
- **THEN** its root holds <id>.exe and app.json, package.json and README.txt name <id>.exe, and running it starts with the frozen configuration

#### Scenario: Naming the archive
- **GIVEN** a package whose title is Demo Tour, version 0.1.1 and fixed ID Demo
- **WHEN** it is built for Desktop, or for Station
- **THEN** its archive is Demo Tour-0.1.1.zip on Desktop and Demo Tour.zip on Station, and the Station row reads Demo Tour.zip · 0.1.1 · its size

#### Scenario: Renaming a Station app
- **GIVEN** a Station package was built with the title Demo and the title is now Demo Tour
- **WHEN** it is built again
- **THEN** its package ID, and the app the station manager files it under, is Demo Tour, not the ID saved by the earlier build

### Requirement: A focused field shows one ring
A focused text field and an open or focused dropdown SHALL show only their accent selection ring; hovering them SHALL NOT add the hover border or a second outline.

#### Scenario: Hovering a focused field
- **GIVEN** the Package version field is focused, or the Preset dropdown is open
- **WHEN** the pointer moves over it
- **THEN** it keeps one accent ring and shows no hover border or outer outline

### Requirement: A package version set by hand is kept
Build SHALL package the version the person set, also when it is lower than an earlier build that was deleted, and the next suggested version SHALL count on from it; only a version that a package still in the list carries SHALL be refused, offering the next free version.

#### Scenario: Building again after deleting a wrong build
- **GIVEN** 1.0.5 was built and deleted, and the person set the version to 1.0.0
- **WHEN** they press Build
- **THEN** 1.0.0 is packaged and the version becomes 1.0.1, while another platform's version stays as it was

#### Scenario: Typing a version
- **GIVEN** the Package version shows 0.1.3
- **WHEN** the person types 0.1.0 and the page redraws before they leave the field
- **THEN** the field keeps 0.1.0, and leaving it saves 0.1.0 for that platform

#### Scenario: Saving takes a moment
- **GIVEN** the person typed 0.1.0 into the Package version
- **WHEN** they press Enter and the save takes a moment
- **THEN** the field keeps 0.1.0 with a spinner on its right until the save lands, and never shows the earlier version

#### Scenario: The version is still in the list
- **GIVEN** packages 1.0.1 and 1.0.2 are in the list
- **WHEN** the person builds 1.0.1
- **THEN** the build is refused, offering 1.0.3, and confirming does not overwrite 1.0.1

### Requirement: Rebuild after plugin code changed

The app menu's Rebuild SHALL load changed plugin services without a Restart needed failure.

#### Scenario: Rebuild after plugin code changed
- **GIVEN** plugin code changed since the panel started
- **WHEN** the person presses Rebuild
- **THEN** the rebuild finishes without a Restart needed failure, and the panel either loads the changed plugin services in place or restarts by itself behind the `Restarting` label when they cannot be swapped

### Requirement: The chosen platform answers hover
The chosen platform segment, a checked toggle pill such as Dev server and a pill dropdown showing its choice such as Embedded SHALL answer hover with the same lighter fill as the selected app in the list, with an accent edge.

#### Scenario: Hovering the chosen platform
- **GIVEN** Desktop is the chosen platform
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

#### Scenario: Hovering a checked toggle pill
- **GIVEN** Dev server is checked
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

#### Scenario: Hovering a chosen pill dropdown
- **GIVEN** Build shows Embedded as the package mode
- **WHEN** the pointer moves over it
- **THEN** it takes the selected app's hover fill

### Requirement: Job logs follow the latest output
Every log in a copy block (progress and setup dialogs, the console's Jobs) SHALL show every line its job holds, not only the last lines a job list sends, follow new output only while scrolled to its end, and while scrolled up SHALL show an arrow at its bottom that jumps to the latest output.

#### Scenario: Reading earlier build output
- **GIVEN** a build is writing its log
- **WHEN** the person scrolls the log up
- **THEN** it stays where they scrolled while lines arrive, an arrow shows at its bottom, and pressing it jumps to the latest line and following resumes

#### Scenario: Opening a running job
- **GIVEN** a build wrote its log while the console was closed
- **WHEN** the person opens Jobs
- **THEN** the job's log shows its latest output, without an arrow, and keeps following new lines

#### Scenario: A long setup log
- **GIVEN** a prerequisite install has written more lines than the job list sends
- **WHEN** the person scrolls its log up in the setup dialog or opens its card in Jobs
- **THEN** every line from the first one is there and the arrow offers the way back to the latest

### Requirement: Embedded answers one press at a time

While its own choice is being saved, the Build package mode dropdown SHALL show a spinner and SHALL take no further press, so each choice saves exactly once and a quick second press never changes it back.

#### Scenario: Pressing again during the save

- **GIVEN** the person chose Published and its save is still in progress
- **WHEN** they press the dropdown again
- **THEN** it keeps spinning, shows Published and opens no list, and after the save it stays Published with one manifest write made

### Requirement: Build offers Fullscreen per platform

Build SHALL show no Fullscreen toggle of its own beside the package mode dropdown. For an app that runs on the desktop display, General SHALL show Fullscreen on Build as the same saved Desktop Run value that Run and Publish show, and a Desktop package SHALL open fullscreen exactly when it is on. A package for a platform whose packager declares that its packages always run fullscreen (Station) SHALL open fullscreen whatever General shows.

#### Scenario: Choosing Fullscreen for Desktop

- **WHEN** the person turns on Fullscreen in General on Run or Build and builds for Desktop
- **THEN** Run, Build and Publish all show Fullscreen on, and the package's frozen configuration opens its window fullscreen

#### Scenario: Building for Station

- **WHEN** the person selects Station on Build
- **THEN** the Platform row shows no Fullscreen toggle, and the Station package opens fullscreen whatever General's Fullscreen shows

### Requirement: Install starts the prerequisite install at once

Pressing Install for a plugin's prerequisites SHALL start the install as soon as its plan is read, without a second Install press, when the plan needs no file from the person. The plan's lines (destination, what is downloaded, from whom, under which licence) SHALL stay at the top of the log above the install output. A cancelled or failed install SHALL offer Install again in the same dialog.

#### Scenario: Installing a runtime

- **WHEN** the person presses Install for a plugin whose prerequisites need no file
- **THEN** the setup dialog opens already installing, with the spinner, an installing message and Cancel from its first frame and never an Install button, its log starts with the plan and licence lines, and no second Install press is asked for

#### Scenario: Cancelling the install

- **GIVEN** the install started at once
- **WHEN** the person cancels it
- **THEN** the dialog says the install was cancelled and offers Install, which continues where it stopped

### Requirement: Rebuild installs stale workspace packages

When the workspace's installed packages no longer match its lockfile or package manifests, the panel SHALL report that a Rebuild is needed, and an explicit Rebuild SHALL install them with the workspace's pinned package manager and then restart, so plugin packagers that need those packages load in this and every later snapshot of the workspace.

#### Scenario: Plugin packager gained a dependency
- **WHEN** a workspace plugin packager's dependency is in the lockfile but not installed and Rebuild runs
- **THEN** Rebuild installs the workspace packages, logs that step, and restarts the panel, after which the packager's platform is offered in Build

#### Scenario: Workspace without packages
- **WHEN** the workspace has no package manifest
- **THEN** Rebuild installs nothing for it

### Requirement: Finished progress dialogs end with Close

A progress dialog for a rebuild, update, build or prerequisite install SHALL show a primary Close button in its bottom row when the work succeeds, as its one action, and focus it. A failed or restart-required outcome SHALL keep its Retry or Restart action instead. The corner close button SHALL stay available in every state.

#### Scenario: Install succeeds
- **WHEN** a prerequisite install or a rebuild finishes successfully with the dialog open
- **THEN** the bottom row shows only a primary Close, which closes the dialog

#### Scenario: Restart needed
- **WHEN** a finished job needs a restart
- **THEN** the bottom row shows Restart as its primary action

### Requirement: Build dialogs show progress in their title

While a package build, source export, package setup, rebuild or prerequisite install runs, its progress dialog SHALL show the step its own output reports after the title: the package pipeline stage as a step of four, or the latest counted install step. Percentages and times SHALL stay in the log. With no step of a known total the title SHALL show no progress, and a finished job SHALL show none. A running package build SHALL be titled Building, like Starting and Updating.

#### Scenario: Package build reaches a pipeline stage
- **WHEN** a running package build logs its verify stage
- **THEN** the dialog title reads Building (3/4)

#### Scenario: Output reports a percentage
- **WHEN** the latest progress line of a running rebuild ends with (35%)
- **THEN** the dialog title shows Rebuilding with no percentage, and the line stays in the log

#### Scenario: A running source export
- **WHEN** a source export runs
- **THEN** its dialog is titled Exporting, with the step its output reports after the title, until the job ends

### Requirement: Development panel reloads its browser assets

In developer mode only, the panel SHALL watch its browser assets and retain the shared asset-change signal. A changed loaded stylesheet SHALL replace the loaded one without a page reload, unless page files changed with it, a page swap waits or an Update runs: it then comes with the page swap. Changed page files SHALL swap the page once idle, preserving its view, without restarting the server. A failed stylesheet swap SHALL keep the Restart fallback. An ordinary launch SHALL NOT watch files.

#### Scenario: Stylesheet saved in the development panel
- **WHEN** a panel stylesheet is saved while the development panel is open with a partly filled form
- **THEN** the new styles apply without a page reload and the form keeps its input

#### Scenario: Replacement stylesheet fails to load
- **WHEN** a changed stylesheet cannot be loaded
- **THEN** the page keeps the stylesheet it had and More offers Restart

#### Scenario: Script saved while idle
- **WHEN** a panel script is saved while no job is active, no dialog is open and no form holds unsaved input
- **THEN** the page swaps automatically, without restarting the server or showing an inline Restart badge

#### Scenario: Script saved while a job runs
- **WHEN** a panel script is saved while a job is active
- **THEN** the page waits while the job is starting and swaps after interaction is idle

#### Scenario: Page or data saved with unsaved input or a dialog
- **WHEN** a panel page, script or data asset is saved with unsaved input or an open dialog
- **THEN** an open dialog delays the swap, and typed input remains intact after it

#### Scenario: Script saved again while the new page loads
- **WHEN** a panel script is saved again while the updated page is still loading in the background
- **THEN** the page that is finally shown runs the newest saved files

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

#### Scenario: Stylesheet saved with scripts while a dialog is open
- **GIVEN** a dialog is open in the development panel
- **WHEN** a pull changes a stylesheet and a script in the same save, or a stylesheet alone while that page swap waits
- **THEN** the page keeps the stylesheets it was drawn with until the dialog closes, and the swapped page loads the newest of both

#### Scenario: Stylesheet saved while an Update runs
- **GIVEN** an Update runs
- **WHEN** a panel stylesheet changes on disk
- **THEN** the page keeps the stylesheets it was drawn with and takes the new one with the page swap after the Update ends

### Requirement: One preparation list decides readiness

Every kind of state the panel prepares SHALL be an entry in one ordered list with a readiness check and a prepare step. The Rebuild needed notice, Rebuild, and the checks before Run and Build SHALL use only this list: Rebuild SHALL prepare every entry that is not ready, in order, and Run and Build SHALL refuse with the reason of the first entry they need but cannot prepare.

#### Scenario: One kind is not ready
- **WHEN** the workspace packages no longer match the lockfile and every other entry is ready
- **THEN** the panel reports Rebuild needed naming the workspace packages, and Rebuild installs them

#### Scenario: Build with an unprepared entry
- **WHEN** Build is pressed while an entry it needs is not ready and only Rebuild can prepare it
- **THEN** Build refuses before starting the package job and names the entry and how to prepare it

#### Scenario: Run prepares what it may
- **WHEN** Run is pressed while the native host output is missing
- **THEN** one Run job compiles the host and selected plugins first and then launches the app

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
- **WHEN** the person chooses Restart from More in that development panel
- **THEN** the replacement server uses the same hidden spawn options, the browser loads fresh files and no console window appears

### Requirement: Shared idle header-rate widgets

Apps and Hands SHALL use one shared header-rate widget and shared styling. Idle render and tracking fps values SHALL read -- in the fps label's color, with identical chip dimensions, padding, gap and font properties. Live rates SHALL read in whole numbers. Hands SHALL not depend on viewer readiness to mount it. Thresholds, tooltips and rate visibility SHALL keep their semantics. Pages without header rates SHALL not gain them.

#### Scenario: Idle Apps and Hands
- **WHEN** both pages are idle under the same viewport and theme
- **THEN** their corresponding render and tracking chips, both in fps with their icons, have exactly equal computed styling and sizes, identical value markup and -- placeholders in the fps label's color

#### Scenario: Whole-number rates
- **WHEN** a running app renders at 59.94 fps while hands track at 28.2 fps
- **THEN** the header reads 60 fps and 28 fps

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

### Requirement: A switch answers only its track

Every switch SHALL toggle, show its hover border and show the pointer cursor only while the pointer is on its track. Its words (On, Off or a mode such as Perspective), its setting's name and the empty space beside it SHALL neither toggle it nor highlight it, and SHALL keep the default cursor. The switch SHALL keep its geometry, its accessible name, keyboard toggling, its focus indicator, its disabled state and its tooltip.

#### Scenario: Pointer outside the pill
- **WHEN** the person hovers or clicks the Overlay title or the empty row beside the switch
- **THEN** the switch keeps its state and its resting border

#### Scenario: Pointer on a switch's words or row
- **WHEN** the person hovers or clicks the empty space beside a switch, its On, Off or mode word, or its setting's name in Runtime, the App card or a library's settings
- **THEN** the switch keeps its state and its resting border, and the pointer keeps the default cursor

#### Scenario: Pointer or keyboard on the switch
- **WHEN** the person clicks the switch or focuses it and presses Space
- **THEN** it toggles as before, keeps its accessible name and shows its focus indicator only for keyboard use

#### Scenario: Tooltip on the switch alone
- **WHEN** the person rests the pointer on Fullscreen's switch, then on the empty space beside it
- **THEN** its tooltip shows on the switch and not beside it

#### Scenario: Disabled switch
- **WHEN** the Debug Overlay switch is disabled because no preset is chosen and the person hovers or clicks its track
- **THEN** it shows no hover border, keeps the default cursor and its state, and its tooltip still asks for a preset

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
- **THEN** the dialog title still reads Building (4/4)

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
- **THEN** the subtitle reads Writing the archive: 17,938 of 22,186 and the title Building (4/4)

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

### Requirement: Workspace Run presets

The lower Settings header SHALL have exactly one Run preset menu, using a sliders icon, on Run, Publish and Build. The menu SHALL show the named match or Custom and offer Save preset… and Reset to defaults. It SHALL list only the active Run platform's records. No lower Run tab, Run preset dropdown, Run adjustment modal or Run summary SHALL remain.

#### Scenario: Edit a preset value
- **WHEN** an idle edit changes a normalized portable value so that no preset matches
- **THEN** the menu shows Custom and the library is unchanged until an explicit Save preset
- **AND** if the values instead match a different preset, that preset is shown without a write to its record

#### Scenario: Delete the preset in use
- **WHEN** a selected preset, including the last record, is deleted through the library
- **THEN** its working values remain and the menu shows another matching record or Custom, without changing an admitted run

#### Scenario: Build from a preset
- **WHEN** the person builds from a named match or Custom
- **THEN** Build takes only target-supported Run values from the accepted saved snapshot for the current Run platform, without reading controls or live overrides or moving package-only fields into the preset
- **AND** if the current run temporarily displays FXAA over a different saved AA choice, the next package uses the saved choice

#### Scenario: Two matching records
- **WHEN** several records match the same saved portable values
- **THEN** a previously chosen matching record wins, otherwise the first match in stable menu order wins
- **AND** forced values, unavailable runtime values and session overrides do not affect the match

#### Scenario: Save to mirrors the preset menu
- **WHEN** the person opens Save to from the Run presets menu
- **THEN** the dialog lists New preset… and every named preset the menu shows, including shipped presets, in the same relative order
- **AND** Custom is not a named target

#### Scenario: Apply, save and reset
- **WHEN** a person chooses a preset, explicitly saves a new or existing preset, or resets to defaults
- **THEN** Apply copies the checked named record from the accepted library revision only into the accepted working-copy revision, Save updates only the explicitly chosen library record for that platform, and reset restores applicable portable defaults without changing the library
- **AND** a reset that matches a record shows that name; platform, Dev server, local device bindings, App values and delivery choices are not overwritten

#### Scenario: Preset changed or deleted before Apply
- **WHEN** a named record was changed or removed after the menu read, or the destination working revision changed
- **THEN** Apply is refused without changing the saved library, working copy or app-local Overlay document and revision, even if the requested replacement would empty the layout selection
- **AND** the person can reload and choose again, rather than copying stale values or switching records automatically

#### Scenario: Refresh finishes after a menu action
- **GIVEN** the menu or Save dialog still shows an older revision while a refresh is pending
- **WHEN** the person chooses a row or confirms Save and the refresh returns a newer revision
- **THEN** the action uses only the displayed revision or requires a fresh selection; it does not apply or overwrite the newer record from the old controls

#### Scenario: Saved contribution is unavailable
- **WHEN** a person applies a current, structurally checked record whose plugin contribution has no installed matching owner or schema version
- **THEN** its opaque contribution is copied to working intent without changing the library or authorizing runtime or delivery use
- **AND** ordinary Save still requires its own admission checks

#### Scenario: Platform switch during a write
- **WHEN** a mutation overlaps navigation or a stale revision is refused
- **THEN** it cannot apply to the newly selected app or platform, and the menu shows the accepted state and a recoverable error for a refused write

#### Scenario: Run session present
- **WHEN** the app is running and a supported lower control changes live
- **THEN** the control shows that authorized run's value, the match still uses saved portable intent, and Stop restores the saved value even if an old response arrives late
- **AND** actions changing or saving portable settings in the library are locked for the running app, without disabling Stop

#### Scenario: Identical presets
- **WHEN** more than one preset in the current platform list matches the working values
- **THEN** the previous choice wins only if it matches; otherwise stable list order decides, without writing any preset

### Requirement: Run keeps the current tab

Pressing Run in the header SHALL start the app on the Run tab's platform and preset without moving the card off Build or Publish. A run from Build on a Build-only platform SHALL save the Run platform for the run, show the Build tab with its own platform and package fields throughout, show that platform's package version as the app's version, and give Build that platform back when the run ends. A run SHALL start only once every platform save in progress has landed.

#### Scenario: Run from Build
- **GIVEN** the Build tab shows a Build-only platform such as Station or Headset
- **WHEN** the person presses Run
- **THEN** the run uses the Run tab's platform, Build stays selected with its own platform, title and version during the run, the app shows that version while loading, and Build keeps that platform after the run

#### Scenario: Run from Publish
- **WHEN** the person presses Run on the Publish tab
- **THEN** the run starts and Publish stays selected

#### Scenario: Platform just chosen
- **WHEN** the person presses Run while a platform choice is still being saved
- **THEN** the run starts after that save and reads the platform the Run tab shows

### Requirement: Queued conflicting jobs

A job that conflicts with an active job SHALL wait in a queue instead of being refused, start by itself in order, show Queued and be cancellable. Repeating a queued job SHALL attach to it. A queued job that needs a failed or cancelled job's output SHALL fail naming that job. Update, desktop setup and cache maintenance SHALL still refuse while they conflict.

#### Scenario: Build during a build
- **WHEN** the person starts Run, Build, Rebuild, Export or Publish while a conflicting job runs
- **THEN** the new job shows Queued and starts when the active job ends

#### Scenario: Repeat a queued job
- **WHEN** the person repeats a job that is already queued
- **THEN** the panel attaches to the queued job instead of queuing a second one

#### Scenario: Dependency failed
- **WHEN** a job a queued job depends on fails or is cancelled
- **THEN** the queued job fails with that job's name

### Requirement: Per-app scene cursor settings

Settings SHALL show a MOUSE section for an app whose inputs include the mouse, with a Cursor dropdown and a Scale from 1 to 5; with Ring chosen, its cursor preview SHALL pick Ring or Ring with dot. The choice SHALL be saved per app, reach Run and preview, apply live to a running app within about a second, and be packaged into the host config for Build and Export. A Build on a WebXR platform SHALL show no MOUSE section.

#### Scenario: Ring with dot
- **WHEN** the person chooses Ring and picks Ring with dot on the preview
- **THEN** the app's cursor is saved as `ring-dot`, and choosing Ring again later remembers the dot

#### Scenario: Picking the Ring style
- **WHEN** the person presses the Ring preview, or focuses it and presses Enter
- **THEN** a menu offers Ring and Ring with dot, each with its picture and the current one checked, and there is no separate Dot switch

#### Scenario: A cursor without the choice
- **WHEN** Cursor is System, Arrow or Auto
- **THEN** the preview shows the cursor and cannot be pressed

#### Scenario: Live change
- **WHEN** the person changes Cursor, the Ring style or Scale while the app runs from the panel
- **THEN** the running app shows the new cursor within about a second without a restart

#### Scenario: Headset build
- **WHEN** the Build tab shows a WebXR platform
- **THEN** Settings has no MOUSE section and the package carries no cursor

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

#### Scenario: AI tab
- **WHEN** an app's settings cards are shown on any platform
- **THEN** the Runtime card has no AI tab, and the app's AI tab is in the Application card

### Requirement: Summary chips beside a dropdown

Status chips beside a dropdown SHALL stay on one line centred on the dropdown as rendered. Chips that do not fit SHALL fold into a … chip whose tooltip shows every label as the row's own chips, kept inside the card. Chips SHALL not light up or open their dropdown.

#### Scenario: Too many labels
- **WHEN** a dropdown's chips do not fit on one line
- **THEN** a … chip appears and its tooltip shows every label

### Requirement: Packaged version asks before replacing

Building a version that is already packaged SHALL ask Cancel or Delete, with Cancel focused so Enter never deletes. Delete SHALL remove that package and continue the same build; a locked package SHALL fail the job with the reason.

#### Scenario: Same version again
- **WHEN** the person builds a version that already has a package and chooses Delete
- **THEN** the old package is removed and the build goes on

#### Scenario: Enter on the question
- **WHEN** the person presses Enter on the question
- **THEN** the build is cancelled and nothing is deleted

### Requirement: Job dialogs describe their activity

A job dialog SHALL describe the running activity as a sentence, group each activity's progress under one log header with fixed columns, and state a failed job's short failure summary while the full error stays on the log's FAILED line. Retry SHALL be offered only after a failed or cancelled job.

#### Scenario: Failed job
- **WHEN** a job fails
- **THEN** its description is the short failure summary and Retry is offered

#### Scenario: Successful job that needs a restart
- **WHEN** a job succeeds and asks for a restart
- **THEN** the dialog offers no Retry

### Requirement: Setup is never a plain disabled button

While a packager's tools are first checked, the Build tab SHALL show its Setup button (Build when the platform was last known ready) disabled and busy, with a spinner after it and a tooltip reachable by keyboard saying why, and no separate hint line. A re-check of a packager last known to need setup SHALL keep Setup pressable, open the remembered checklist at once, and update it when the check lands.

#### Scenario: First check
- **WHEN** an app's packager tools are checked for the first time
- **THEN** the button reads Setup, disabled, with a spinner, its tooltip says Setup or Build is ready when the check is done, and no hint line shows

#### Scenario: Re-check after setup was required
- **WHEN** the person presses Setup while a re-check is still running
- **THEN** the checklist opens at once with the remembered steps and stays open when the check answers

### Requirement: Menus paint above overlay scrollbars

Menus, submenus and dropdown lists SHALL open in the top layer, above the overlay scrollbars and every other layer, keeping their placement at the pointer or anchor.

#### Scenario: Row menu over the Apps list scrollbar
- **WHEN** the person opens an app's context menu next to the Apps list scrollbar in a small window
- **THEN** the menu, not the scrollbar, lies under every point where they overlap, and its Favicon submenu paints above it

### Requirement: Switch states

A usable switch SHALL have a white thumb whether off or on; only a disabled switch SHALL fade, uniformly, keeping its white thumb, so the four states off, on, disabled off and disabled on are distinct. A disabled switch SHALL keep the default cursor, as a disabled slider does. A switch drawn by the panel's React settings cards SHALL show the word On or Off on its right, matching its state and as wide as the longer word, unless it has side labels of its own, which it keeps instead.

#### Scenario: Disabled switch
- **WHEN** a switch is disabled
- **THEN** it fades as a whole, its thumb stays white and the pointer keeps the default cursor

#### Scenario: Switch words
- **WHEN** the person turns Fullscreen, Sync render with tracking, Sound effects, Music, the debug Close button or the Headset Pointer tab's Controller switch off or on
- **THEN** the word on the switch's right reads Off or On to match, before the panel saves

#### Scenario: The word changes in place
- **WHEN** the Controller switch's word changes between On and Off
- **THEN** the switch keeps its place and the row's right edge still lines up with the fields below

#### Scenario: Switch with side labels
- **WHEN** Camera Projection's switch is drawn
- **THEN** it shows Orthographic and Perspective on its sides and no On or Off word

### Requirement: Development snapshots never offer Update

An isolated development snapshot SHALL never offer Update, even when the background check sees new commits.

#### Scenario: New commits upstream
- **WHEN** the background check finds new commits while the panel runs a development snapshot
- **THEN** the status bar offers no Update

### Requirement: Manifest saves survive a held rename

A manifest save SHALL retry a briefly held Windows rename, and a long toast message SHALL scroll inside a toast of normal height.

#### Scenario: Rename briefly held
- **WHEN** another process holds the manifest for a moment during a save
- **THEN** the save retries and succeeds without an error toast

### Requirement: A publish ends visibly

Every publish, update or retry SHALL end in its job dialog: published, with the live version and its address, or failed, with the reason and Retry.

#### Scenario: Publish fails, then succeeds
- **WHEN** a publish fails and the person presses Retry, which succeeds
- **THEN** the dialog first shows the reason with Retry, then the live version and its address

### Requirement: Localhost publishes over loopback

The Localhost publisher SHALL publish over http on 127.0.0.1 when no certificate and key are present, and over https with them. The published page SHALL be a secure context.

#### Scenario: Fresh workspace
- **WHEN** an app is published to Localhost on a workspace with no certificate
- **THEN** the job ends published at an http://127.0.0.1 address and the page there is a secure context

### Requirement: Localhost serves again after a restart

After a panel restart, the Localhost publisher SHALL serve the recorded live version again by itself, without locking Publish. When it cannot serve, the app SHALL stay published with a calm status note saying what to do, never a red publication failure.

#### Scenario: Panel restarted
- **WHEN** the panel restarts and the page is reloaded with no job running
- **THEN** Publish is enabled, nothing shows busy, there is no failure box and the live version is reachable

#### Scenario: Port taken
- **WHEN** the Loopback port is used by another program
- **THEN** a calm note names the port and says to close that program or choose another port, then reload

### Requirement: Release actions use the current list

Publish, Activate and Delete SHALL decide on the release list as it is when pressed. A deleted version SHALL leave the list at once. A refused Activate, Delete or Unpublish SHALL keep its choice and say why in an error toast for that attempt only. Switching publishers SHALL show no earlier job's failure.

#### Scenario: Refused Delete
- **WHEN** the publisher refuses to delete a version
- **THEN** the version stays listed and chosen, and a "Not deleted" toast gives the reason until the next attempt

### Requirement: Busy actions keep their label

A busy action button SHALL keep its label, be disabled and marked busy, with one spinner after the row's last button, so the row does not move. Publish, Update, Unpublish, Activate, Build and Setup SHALL follow this, also while a packager is first checked; a Delete from a version's menu SHALL show its spinner after the disabled Activate.

#### Scenario: Activate in progress
- **WHEN** the person activates a version
- **THEN** Activate keeps its label, the row's buttons stay in place and disabled, and one spinner follows the row

#### Scenario: Spinner placement
- **WHEN** a busy row shows its spinner, also after a Setup being checked, whose button and spinner share a tooltip
- **THEN** the spinner is centred on the row's buttons and follows the last one by the row's own gap

### Requirement: The host Rebuild receipt survives a held read

The host Rebuild SHALL retry a rename of its receipt that another reader briefly holds, instead of failing the rebuild.

#### Scenario: Receipt briefly held
- **WHEN** another process reads the receipt while the rebuild replaces it
- **THEN** the rebuild retries and records its receipt

### Requirement: The default app icon is transparent

The generated default app icon SHALL have a transparent background outside its shape, wherever it is used: the Apps list, the browser favicon, the run window and package thumbnails. Apps with the default icon SHALL get it without re-creating anything.

#### Scenario: Default icon in the Apps list
- **WHEN** an app without its own icon is shown in the Apps list, normal, hovered or selected
- **THEN** its coloured shape shows with no square behind it, like an app's own icon

### Requirement: App card publication tag

An app card SHALL show Live while the app is published, and its publication work (Publishing, Activating, Deleting, Unpublishing, Queued) while a job runs, never a running badge. Card tags SHALL be the shared status chips with a capital first letter, centred in the card in every state.

#### Scenario: Published app, card selected
- **WHEN** a published app's card is selected or hovered
- **THEN** its tag reads Live in the shared chip style, centred in the card

### Requirement: Publish tab Live list

The Publish tab SHALL list, after its actions as Builds does on Build, every publisher where the app is published now, whatever publisher the form selects, with a count, and no list when it is published nowhere. A row SHALL be one line in the Builds row's style: the address without its scheme as an underlined new-tab link, then the live version and age; its edge bar alone says whether it is served. The project header SHALL show no published address.

#### Scenario: Two publishers live
- **WHEN** the app is live on two publishers and the form selects either one
- **THEN** the Live list shows both, the selected publisher first, each address opening in a new tab

#### Scenario: Not served right now
- **WHEN** a publisher has the app published but cannot serve it right now
- **THEN** its row has the warning-tone edge bar and its tooltip, also on its address for the keyboard, gives the reason

#### Scenario: Same look as a Builds row
- **WHEN** a Live row and a Builds row are shown
- **THEN** they have the same height, title font, size, weight, colour and separator, and a long address is cut short on one line, never the version or age

#### Scenario: Published nowhere
- **WHEN** the app is not published on any publisher
- **THEN** the Publish tab has no Live list, and no tab shows a published address in the project header

### Requirement: Unpublish from a Live row

Unpublishing SHALL be the Builds row's delete button, alone on a Live row's right, shown on hover or keyboard focus, an icon with the tooltip Unpublish that takes the danger tone. After the confirmation Unpublish had, it SHALL unpublish from that row's publisher, whatever the form selects, with the row busy until it resolves. The form SHALL have no Unpublish.

#### Scenario: Another publisher than the form's
- **WHEN** the person confirms the row button of a publisher the form does not select
- **THEN** only that publisher unpublishes, its row is busy and then leaves, and the form keeps its publisher

#### Scenario: Refused unpublish
- **WHEN** the publisher refuses to unpublish
- **THEN** the row stays and is usable again, and an error toast gives the reason

#### Scenario: Keyboard
- **WHEN** the person tabs from a row's address
- **THEN** focus reaches the row's button, which shows itself

### Requirement: A version's own menu

The Publish action row SHALL be Publish with the live version chosen in Live version and Activate alone with an older one. Open… and Delete SHALL be the shared context menu of a version: right-click on the Live version field or an entry of its open list, or the context-menu key or Shift+F10 on the field. Delete SHALL be the danger item, with the confirmation and refusal it had, and unavailable for the live or requested version.

#### Scenario: An older version chosen
- **WHEN** the person chooses a version that is not live in Live version
- **THEN** the action row is Activate alone, and right-clicking the version offers Open…, which opens it in a new tab, and Delete

#### Scenario: Keyboard path
- **WHEN** the Live version field has focus and the person presses the context-menu key
- **THEN** the version's menu opens with its first item focused, and Escape returns to the field

### Requirement: An address ends its message

A question or job message that ends in an address SHALL show the address last, on its own line in a question, with no full stop after it. Publish, Update and Activate SHALL ask this way.

#### Scenario: Publish asks
- **WHEN** the person presses Publish
- **THEN** the question ends with the address on its own line and nothing after it

### Requirement: Rebuild reports step durations

A Rebuild job SHALL write to its log how long each prepared step and each of its main parts took, and SHALL end with one line giving the total and the time per step. A step that fails or is cancelled SHALL report the time until it stopped. Reporting durations SHALL NOT change what Rebuild prepares.

#### Scenario: Rebuild finishes
- **WHEN** a Rebuild prepares application components and the host
- **THEN** its log holds a duration line for each of them and for their parts, and a final line with the total

#### Scenario: A step fails
- **WHEN** a package build fails during Rebuild
- **THEN** the log states how long that step ran before the failure, and the job fails as before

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

### Requirement: Unchanged host output keeps its runtime

When a host build produces output whose content fingerprint equals the published runtime's, and that runtime still matches its receipt and was verified with the current roots, reviewed supplier hashes and verifier version, the panel SHALL keep that runtime and record the new source fingerprint, without copying or re-verifying it. Any difference, a missing receipt or a changed runtime SHALL publish a new verified runtime.

#### Scenario: Comment-only source change
- **WHEN** a host source changes and the compiled files are byte-identical to the published runtime
- **THEN** the receipt records the new sources with the same runtime, and no new runtime folder is created

#### Scenario: Published runtime was altered
- **WHEN** the published runtime no longer matches its receipt
- **THEN** a new runtime is published and verified before it is used

#### Scenario: Roots changed since verification
- **WHEN** the compiled files equal the published runtime but its receipt records verification with other roots or no verification record
- **THEN** a new runtime is published and verified before it is used

### Requirement: Component installs reuse a package store

Installs of the embedded workspace SHALL share one package store per lock file and pinned package manager, and SHALL install offline when that store is complete. They SHALL stay frozen, with lifecycle scripts disabled and files copied into the generation. A failed offline install SHALL remove that store and install online once. Cache cleanup SHALL keep the current lock file's store.

#### Scenario: Second rebuild with the same lock file
- **WHEN** application components are rebuilt again and the lock file is unchanged
- **THEN** no package is downloaded and the generation holds only plain single-link files

#### Scenario: Lock file changed
- **WHEN** the embedded lock file changes
- **THEN** the install uses a new store and downloads what it needs

#### Scenario: Damaged store
- **WHEN** an offline install fails because the store is incomplete or damaged
- **THEN** the store is removed, the install runs online once, and the job fails only if that fails too

#### Scenario: Two installs of one store
- **WHEN** a second job installs from a store while another install from it is running
- **THEN** it waits for that install, so a store is never removed or cleaned up while an install uses it

### Requirement: Application components follow plugin inputs

Application components SHALL count as changed only when a file of an embedded plugin package, of a package it depends on, or a shared input changed. A change confined to an embedded app SHALL NOT ask for Rebuild, lock Publish or Build, or require a restart. A component rebuild SHALL build only plugin packages and their dependencies.

#### Scenario: Embedded app edited
- **WHEN** a source file of one embedded app changes and nothing else does
- **THEN** no Rebuild needed notice appears, Publish and Build stay usable for every app, and plugin services stay loaded

#### Scenario: Plugin edited
- **WHEN** a file of an embedded plugin package changes
- **THEN** application components need a rebuild, and that rebuild runs no app's build script

### Requirement: Embedded app builds follow their own inputs

An embedded app's cached web build and working copy SHALL count as outdated only when that app's own files, a workspace package it depends on, or a shared input changed.

#### Scenario: Another app changed
- **WHEN** one embedded app's source changes
- **THEN** every other embedded app's cached build and working copy stay current

#### Scenario: A dependency changed
- **WHEN** a package that an embedded app depends on changes
- **THEN** that app's cached build is outdated, and its rebuild builds the dependency first

### Requirement: Unattributed inputs invalidate everything

A file that belongs to no workspace package, the lock file, the dependency pins and the build recipe version SHALL be inputs of application components and of every embedded app build. A setting SHALL restore one fingerprint for everything. Results prepared for a part SHALL equal the results of a build from zero.

#### Scenario: Lock file changed
- **WHEN** the embedded lock file changes
- **THEN** application components and every embedded app build are outdated

#### Scenario: Single fingerprint restored
- **WHEN** the setting selects one fingerprint for everything
- **THEN** any embedded change makes components and every embedded app build outdated, as before this change

#### Scenario: Recipe changed without a decision
- **WHEN** a panel source file of the build recipe changes and neither the recipe version nor its recorded hash is updated
- **THEN** the guard test fails

### Requirement: Host portable verification reuses verified files

Host portable verification SHALL skip the author-path scans of a native file only when its relative path and content hash equal a file of the previous runtime, whose files still match its receipt and whose receipt records verification with the same roots, reviewed supplier hashes and verifier version. Any other file SHALL be scanned. Every file SHALL be re-hashed after verification.

#### Scenario: Host source edit
- **WHEN** a host source edit changes only the host executable and the previous runtime was verified with the same roots and verifier version
- **THEN** only the changed executable is scanned, the unchanged supplier libraries are not, and the log names how many files were reused

#### Scenario: Same bytes, other verification
- **WHEN** an unchanged supplier library contains a root that the previous runtime's verification did not search for, or was verified by another verifier version
- **THEN** the library is scanned and the build fails naming it

#### Scenario: No usable previous runtime
- **WHEN** there is no previous runtime, its receipt has no verification record, or its files no longer match the receipt
- **THEN** every native file is scanned

### Requirement: Host root search runs in parallel with the same verdict

The search for author and build roots in a native file SHALL give the same verdict as the sequential search over the same windows, overlap, decodings and matcher. Large files MAY be searched on worker threads; cancellation SHALL stop the search with the cancellation reason and a worker error SHALL fail it.

#### Scenario: Root at a window boundary
- **WHEN** a root is planted across a window boundary in any of the searched decodings
- **THEN** the parallel and the sequential search both report it

#### Scenario: Cancelled search
- **WHEN** a large file's search is cancelled
- **THEN** it stops with the cancellation reason and leaves no worker running

### Requirement: Component installs hold only what components use

When application components are rebuilt per package and the package store is complete, the install SHALL put only the plugin packages, the workspace packages they depend on and their external dependencies into the new generation. It SHALL stay frozen against every importer of the lock file, with scripts disabled and files copied. Otherwise everything SHALL be installed, as before.

#### Scenario: Plugin file changed with a complete store
- **WHEN** a plugin file changes and application components are rebuilt per package from a complete package store
- **THEN** the generation holds no dependencies that only embedded apps use, and every plugin service loads from it

#### Scenario: An app manifest does not match the lock file
- **WHEN** an embedded app's manifest no longer matches the lock file and application components are rebuilt
- **THEN** the install fails as a frozen install does, although no app dependency is installed

#### Scenario: Store incomplete
- **WHEN** the package store has no complete marker for this lock file
- **THEN** everything is installed, without renewing the store, as before

#### Scenario: Store damaged or narrowed install failed
- **WHEN** the package store is damaged, or the narrowed offline install fails
- **THEN** the store is renewed and everything is installed online once, as before

#### Scenario: One fingerprint for everything
- **WHEN** the setting selects one fingerprint for everything
- **THEN** every package is built and everything is installed, as before

### Requirement: Rebuild loads changed plugin services in place

When a Rebuild changed only application components and every loaded bundled service package declares in-place reload, the panel SHALL load the new generation's packagers, publishers and panel tools without restarting, keeping every freshness and integrity check. The panel's own code, workspace-origin plugin code, installed workspace packages, native output and any failed swap SHALL still restart the panel.

#### Scenario: Publisher edited
- **GIVEN** a bundled publisher's module changed and the panel is idle
- **WHEN** the person presses Rebuild
- **THEN** the job ends without a restart, its log names the services loaded in place, the dialog says plugin code was loaded without a restart, and the publisher answers with its new code from the same panel instance

#### Scenario: Panel code changed too
- **WHEN** a Rebuild finishes after the panel's own server code also changed
- **THEN** the panel restarts by itself as before

#### Scenario: Workspace plugin code changed
- **WHEN** an executed module of a workspace-origin plugin changed and Rebuild finishes
- **THEN** the panel restarts by itself as before

#### Scenario: New code fails to load
- **WHEN** a swapped publisher's new module fails to import or its factory throws
- **THEN** the Rebuild log names the reason and the panel restarts by itself, never serving the previous generation

#### Scenario: Restart chosen by setting
- **GIVEN** `XRB_PLUGIN_RELOAD=restart`
- **WHEN** a Rebuild reloads plugin services
- **THEN** the panel restarts by itself after it, as before this change

### Requirement: A swap releases the previous generation

Before creating services from a new generation, the panel SHALL wait for status reads already started on the previous services and close every previous service that offers closing, each within a bounded time. A package that does not declare in-place reload SHALL NOT be swapped. Panel freshness SHALL judge a service loaded from a generation by that generation, not by its source folder.

#### Scenario: Localhost publisher served
- **GIVEN** the Localhost publisher serves a published app on its loopback port
- **WHEN** a Rebuild swaps it for a new generation
- **THEN** the previous server is closed and the new publisher serves the live version on the same port

#### Scenario: Undeclared package
- **WHEN** a loaded bundled service comes from a package that does not declare in-place reload and Rebuild changes components
- **THEN** the services are not swapped in place and the panel restarts by itself

#### Scenario: Close does not finish
- **WHEN** a previous service's close throws or does not finish in time
- **THEN** the panel restarts by itself after the Rebuild and the log says which service did not close

#### Scenario: Panel tool open
- **GIVEN** a bundled panel tool was started from the previous generation
- **WHEN** a Rebuild swaps plugin services
- **THEN** the tool is closed and its next request starts it from the new generation without a restart

### Requirement: Rebuild benchmark measures reload and restart

The Rebuild benchmark SHALL report, for the plugin-file case, how long the in-place plugin services reload took and, once per run, how long a panel restart takes on the benchmark workspace, so the time a reload saves is measured.

#### Scenario: Plugin file case
- **WHEN** the benchmark runs the plugin file changed case
- **THEN** its table has a plugin services reload row and the output names the panel restart time

### Requirement: Development preparation failure can be read and closed

When development preparation fails, the browser SHALL show the failure in a progress dialog with the real error and a copyable log, closable by its corner button or Escape. After closing, the preparation card SHALL show the failure and a button that reopens the dialog.

#### Scenario: Closing the failure
- **WHEN** preparation fails and the person closes the dialog
- **THEN** the card reads Preparation failed with the reason and offers Show log, which opens the same dialog again

#### Scenario: Fresh worktree
- **WHEN** a development panel starts in a fresh worktree whose native libraries are missing
- **THEN** preparation installs them before building instead of failing on their absence

### Requirement: The project list waits for projects

The Apps page SHALL NOT show an empty project list while projects are loading. While the panel is briefly unavailable on first load it SHALL retry for up to 30 seconds, and when projects cannot be loaded it SHALL say why and offer Retry.

#### Scenario: Slow first load
- **WHEN** the project list takes several seconds to load
- **THEN** no empty-list state shows in the meantime

#### Scenario: Load fails
- **WHEN** the projects cannot be loaded
- **THEN** the sidebar shows Projects could not be loaded with the reason and a Retry button

### Requirement: Plugin changes show that they are applying

A plugin settings, configuration or enable change that takes longer than 300 ms SHALL show a spinner at the right of that plugin's settings heading until it is applied, on the Plugins page and in app Settings. Saving plugin settings SHALL work on both pages.

#### Scenario: Switching a hand library
- **WHEN** the person switches a hand tracking library and the plugin services take seconds to reload
- **THEN** a spinner shows at the right of that plugin's heading until the change is applied

#### Scenario: Quick change
- **WHEN** a plugin change applies within 300 ms
- **THEN** no spinner flashes

### Requirement: Run waits for a plugin services update

Run and preview SHALL wait up to 60 seconds for a plugin services update or a rebuild being prepared to finish, then start, instead of refusing while the update runs.

#### Scenario: Run right after a plugin change
- **WHEN** the person presses Run while a plugin setting change is still reloading plugin services
- **THEN** the run starts once the update finishes, without a Plugin services are being updated error

### Requirement: A run shows the package version

A run SHALL report the same app version the Build tab shows for the selected platform's package, and the platform plugin's version when no packager is available.

#### Scenario: Loading screen version
- **WHEN** an app runs on a platform whose package version is 0.1.6
- **THEN** its loading screen shows v0.1.6

### Requirement: Advanced actions in the status bar More menu

The status bar SHALL show More before its console tabs. Its More menu SHALL list available console visibility choices in Panels, a separator when there are any, then Rebuild and Restart. Restart SHALL stay listed and available when it is not needed, as Rebuild does. Unavailable actions SHALL be disabled with a reason. Hover text SHALL only give a reason. Restart SHALL be disabled while an app has started, and Rebuild SHALL be disabled while an app starts, runs or stops or a Rebuild runs.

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

#### Scenario: App running
- **WHEN** an app runs and the person opens More
- **THEN** Restart and Rebuild are disabled with the reason Stop the running app first

#### Scenario: Rebuild running
- **WHEN** the status bar shows Rebuilding and the person opens More
- **THEN** Rebuild and Restart are disabled with the reason Rebuild in progress

#### Scenario: Nothing needs a restart
- **WHEN** the panel is up to date, nothing blocks Restart and the person opens More on any panel page
- **THEN** Restart is available with no hover text, and choosing it restarts the panel

#### Scenario: Rebuild available
- **WHEN** nothing blocks Rebuild and the person rests the pointer on it in More
- **THEN** no hover text shows

#### Scenario: Reason to restart
- **WHEN** the panel's code changed and nothing blocks Restart
- **THEN** Restart's hover text is Panel code changed

#### Scenario: A launch still starting
- **WHEN** an app's launch has not reached running, or is stopping, and the person opens More
- **THEN** Restart is available and choosing it stops that launch cleanly and restarts the panel, while Rebuild is disabled with the reason Stop the running app first

### Requirement: Publish answers its click at once

Publish and Update SHALL become disabled with a Preparing spinner after them as soon as they are clicked, until the publish question opens or the attempt ends, and a second click SHALL do nothing meanwhile. While the publisher is being checked the button SHALL keep its name, disabled, with Checking on the spinner after it.

#### Scenario: Slow release list
- **WHEN** reading the publisher's release list takes several seconds after Publish is clicked
- **THEN** Publish is disabled with a spinner during that time and the question then opens

#### Scenario: Publisher being checked
- **WHEN** the selected publisher is being checked
- **THEN** the button still reads Publish, disabled, with a spinner after it

### Requirement: A plugin can start disabled

A plugin manifest MAY set `enabledByDefault` to false. Such a plugin SHALL be disabled until the user enables it, SHALL stay enabled once enabled, and SHALL be disabled again when the user disables it. Every other plugin SHALL keep starting enabled.

#### Scenario: New workspace
- **WHEN** a workspace has no preference for a plugin declared off by default
- **THEN** the Plugins page lists it disabled and its providers and publishers are inactive

#### Scenario: Enabled by the user
- **WHEN** the user enables that plugin
- **THEN** it stays enabled across restarts until the user disables it

### Requirement: An open page shows that its panel stopped

When the panel stops and no restart/preparation is underway, the page SHALL show Session closed (muted icon, origin URL, no buttons/spinner) as a native button-less modal. The status bar SHALL stay the default bar, More alone with its actions unavailable. The page SHALL reload when the panel answers again; extension polling SHALL pause without error toasts.

#### Scenario: Panel process ends while a page is open
- **WHEN** a page is open and its panel's server stops, and no preparation answers on that address
- **THEN** within a few seconds the dimmed page shows Session closed with only its origin URL and no buttons, and the status bar shows only More, with no Restart, Rebuild, Update or Session closed item

#### Scenario: Closed dialog dismissed
- **WHEN** the person dismisses the button-less Session closed dialog with native Escape
- **THEN** the page stays readable, no custom focus trap runs, and the status bar still shows only More

#### Scenario: Panel comes back
- **WHEN** the panel answers again on the same address after Session closed was shown
- **THEN** the page reloads from it by itself without requiring a Reload button

#### Scenario: Brief interruption
- **WHEN** one status read fails but the panel answers the confirming read
- **THEN** no Session closed dialog shows

#### Scenario: Restart with no panel
- **WHEN** the person clicks Restart and neither the panel nor a preparation answers
- **THEN** the page shows Session closed instead of Restart failed with a network error

#### Scenario: Extension polling during closure
- **WHEN** a plugin request encounters a transient unavailable panel and the core marks the session closed or restarting
- **THEN** it shows no failed-fetch toast, pauses reads while closed, and resumes through existing recovery/reload without suppressing genuine plugin-operation errors

### Requirement: Drawn controllers with action callouts

The Controllers section SHALL show the panel's own line drawing of the left and right controllers, a front view and a small side view for trigger and grip, with one colour-coded callout per input slot. Each callout's menu SHALL list only actions of that slot's kind, including the app's declared actions. The right system button SHALL show as reserved and not editable. Edits SHALL save to the app's Headset Run settings at once.

#### Scenario: Menus filtered by kind
- **WHEN** the app declares `fire` as a button action and `zoom` as an axis action
- **THEN** the A button's menu lists Fire and not Zoom, and the thumbstick up / down menu lists Zoom and not Fire

#### Scenario: Edit saves
- **WHEN** the person sets the right A button to Fire and reloads the page
- **THEN** the callout shows Fire and the app's Headset Run settings bind `button-a` on the right hand to `fire`

#### Scenario: System button
- **WHEN** the section shows the right controller
- **THEN** its system button callout reads "Reserved by the system" and offers no menu

#### Scenario: Undeclared action
- **WHEN** the Headset Run settings bind an action this app does not declare
- **THEN** that callout shows the id with a warning mark

#### Scenario: Narrow card
- **WHEN** the card is narrower than the two halves side by side
- **THEN** the left and right controllers stack, and every callout stays reachable with its colour dot

### Requirement: Settings show what a run actually uses

A plugin's runtime setting MAY declare `inUse`: a pattern for its provider's hand status text and a short label containing `{1}`. An app's Hands section SHALL show that label after the preset status as a neutral chip with `{1}` from the selected value, and as a green chip with the reported value while a run reports matching status text; Settings SHALL show the reported label after the field's control during that run. Invalid declarations SHALL be rejected.

#### Scenario: Library version in use

- **GIVEN** the tracker's library setting declares what it reports when its library loads
- **WHEN** an app runs and the tracker reports the loaded library version
- **THEN** the Hands section shows that version as a green chip after the preset status, and Settings shows it after the library dropdown

#### Scenario: No run yet

- **WHEN** no app is running
- **THEN** the Hands section shows the selected library version as a neutral chip, and Settings shows no label after the field

#### Scenario: Selected value spelled as its option

- **GIVEN** a select's option label, less a trailing note in parentheses, differs from its value only in case, such as `tensorrt` labelled "TensorRT (experimental)"
- **WHEN** no app is running and that option is selected
- **THEN** the Hands section's neutral chip shows the label's spelling, "TensorRT", and a label worded otherwise leaves the value

### Requirement: Plugin settings store only chosen values

Saving a plugin's settings SHALL store only values that differ from each field's default. A value left at its default SHALL not be written, so a plugin that later changes that default applies the new default to everyone who never chose otherwise.

#### Scenario: Save with defaults

- **WHEN** a plugin's settings are saved with every field at its default except one
- **THEN** the settings file stores only that one value

#### Scenario: Plugin changes a default

- **GIVEN** a plugin's settings were saved while a field was at its default
- **WHEN** a later version of the plugin changes that field's default
- **THEN** the panel and launched apps use the new default

### Requirement: Cleanup has an explicit terminal outcome

Every inspected cleanup candidate SHALL end an attempt as removed, kept with a named reason or failed with a named error. Probe, ownership, path-length, permission and sharing failures SHALL NOT become silent skips, empty-success results or deletion authority from a fallback. Protected-current data SHALL remain distinguishable from failed reclamation, with unknown sizes reported as unknown rather than zero.

#### Scenario: Another owner or unsafe state blocks removal
- **WHEN** a cleanup candidate cannot be removed because of a live or uncertain lease, KEEP, current reference or unverified material
- **THEN** it is named as kept with its actual protection reason, or failed with the specific invalid/probe error, rather than disappearing from the report

#### Scenario: Removal or probe fails
- **WHEN** a long path, held file, permission error or pool/owner probe failure occurs
- **THEN** the attempt reports its named error and does not silently select another root or report no candidates as successful cleanup

### Requirement: Pending cleanup is durable and retried

Kept and failed cleanup candidates SHALL remain in durable owner-scoped pending state with sizes or partial-size status, first-seen age, identity, reason, attempts and escalation state until removal or verified absence. Applicable next starts, finishes and cleanup runs SHALL re-evaluate them automatically using fresh ownership and reader evidence. Pending state SHALL be outside its deletion candidates and safe across concurrent writers and crashes.

#### Scenario: Process restarts after incomplete cleanup
- **WHEN** a later applicable start, finish or cleanup run encounters a durable kept or failed item
- **THEN** it retries classification and eligible contained long-path-safe removal instead of abandoning the item or replaying a stale deletion decision

#### Scenario: Same path now belongs to new content
- **WHEN** a candidate was replaced after the prior attempt
- **THEN** its new identity cannot inherit old age or removal permission and must be independently admitted

#### Scenario: Pending state cannot be committed
- **WHEN** the ledger write or journal recovery fails
- **THEN** that failure is visible, dependent unsafe mutation is refused and later discovery can reconstruct unresolved work without falsely claiming it was removed

### Requirement: Pending cleanup is visible where work is managed

Cleanup reports and existing maintenance status SHALL show pending paths, reasons, logical sizes and first-seen ages, with a warning at one GiB total or any item age of24hours. The project SHALL expose a versioned read-only pending projection for workflow and Crew integration. Their owners SHALL surface applicable task/project summaries at Crew start and status; unavailable bridge evidence SHALL be shown, never silently treated as an empty list.

#### Scenario: Pending footprint or age crosses its warning threshold
- **WHEN** pending bytes reach one GiB or an item reaches24hours
- **THEN** existing cleanup/maintenance surfaces show the warning and distinguish protected-current bytes from actionable failed reclamation without repeated blocking prompts

#### Scenario: Crew or workflow requests project summary
- **WHEN** the owning integration reads the versioned project projection
- **THEN** it receives stable item IDs, sizes, ages, reasons and safe action descriptors without secrets or arbitrary commands to execute

#### Scenario: Integration is unavailable
- **WHEN** a pending projection or pool probe cannot be read
- **THEN** that named unavailable error remains visible rather than an apparently clean fallback, while project code does not claim it changed external task lifecycle policy

### Requirement: Pending cleanup has bounded silent deferral

After three completed attempts or seven days, cleanup SHALL refresh proof and remove owner-authorized expendable items with no live or uncertain process and no unique data. Unique, protected, unmerged or unverifiable material SHALL never be discarded by age; it SHALL receive one durable state-bound escalation naming the item and an exact safe next-action command. The item SHALL stay visible and be rechecked until resolved rather than silently remain pending forever.

#### Scenario: Old stale item is now proven disposable
- **WHEN** retry or age threshold is reached and fresh owning-flow proof establishes regenerability or preserved remote work, no unique data and no active owner
- **THEN** automatic cleanup removes it through the checked remover and records actual bytes, subject to normal merged-task and boundary protections

#### Scenario: Item contains unique or protected work
- **WHEN** threshold review cannot safely discard it
- **THEN** the person receives one exact safely quoted review or explicit-resolution command for that item, escalation persists across restart and unchanged state does not spam notifications

#### Scenario: Active handle or insufficient proof still blocks deletion
- **WHEN** a live owner, kernel sharing refusal, KEEP or missing provenance remains
- **THEN** cleanup preserves the safety boundary, records and retries the concrete blocker and never pretends that a time threshold guarantees physical deletion

### Requirement: Isolated durable development identity ownership

Authorized isolated development launches SHALL reference one private development identity store under the original selected XR Build home's keys/dev/v1, never copy it into a sandbox. Real signing paths and non-dev behavior SHALL remain unchanged. The whole dev namespace SHALL be excluded from source copies, snapshots and delivery. A containing Git working tree SHALL require verified untracked and ignored storage before secret writes.

#### Scenario: Default or configured original home
- **WHEN** a development launch resolves identity storage before redirecting its child environment
- **THEN** it selects that original home's keys/dev/v1; custom snapshot, source and runtime-copy options do not silently select another identity home

#### Scenario: Real signing exists in that home
- **WHEN** the dev store is created or used
- **THEN** existing real config/plugins signing paths and keys siblings remain untouched and cannot be selected as the development store by name or browser/config/environment-only input

#### Scenario: Home is outside Git
- **WHEN** the selected home has no containing working tree
- **THEN** no Git setup or remote operation is required and private storage checks still apply

#### Scenario: Home is inside Git
- **WHEN** an identity operation could create or write private development storage
- **THEN** it first proves no store path is tracked and verifies an anchored ignore rule for present and future entries, or refuses without writing secrets

#### Scenario: Source copy contains the dev store
- **WHEN** snapshot copying, rebasing or delivery encounters keys/dev or an alias of its protected file identities
- **THEN** it excludes the private subtree before content reads and never creates sandbox links or copies to reach the store

#### Scenario: Referenced store is unavailable or unsafe
- **WHEN** containment, purpose, permissions or ownership cannot be established
- **THEN** signing refuses without falling back to real signing, another identity home or a newly generated replacement

#### Scenario: Committed development storage is lost
- **WHEN** a previously initialized store loses its index or a committed app entry directory disappears
- **THEN** existing and reopened references refuse signing with original-store recovery guidance rather than generating replacement keys or another reference
- **AND** a genuinely new uncommitted allocation can retry its failed first generation using the same reference

### Requirement: Verified legacy development identity preservation

Before deleting an old sandbox or backup, supported dev-only identity material SHALL be preserved once in the private store through a checked independent copy, readback and atomic binding commit. Destructive cleanup SHALL depend on that commit. Missing provenance SHALL not be invented or treated as permission to import real keys. Incomplete preserved material SHALL not become a usable signing identity without normal verification.

#### Scenario: Supported isolation-era dev key is the only copy
- **WHEN** its legacy sandbox or backup becomes eligible for refresh or deletion
- **THEN** migration verifies private scope and file identities, commits the same bytes and lineage reference in the store, and then permits the entire old tree to be removed automatically

#### Scenario: Several backups carry different dev identities
- **WHEN** migration finds distinct admitted identities for the same app
- **THEN** each is preserved as a small distinct entry with its old binding, while identical entries may be privately deduplicated and no full backup must remain for signing

#### Scenario: Migration is interrupted
- **WHEN** preservation fails before durable readback and index commit
- **THEN** dependent deletion does not proceed, independent panel startup remains usable and a later attempt resumes idempotently without overwriting an identity

#### Scenario: Pre-isolation provenance is missing
- **WHEN** an old snapshot's private bytes cannot be proven eligible for dev-only migration
- **THEN** the existing isolation guard is not bypassed, those bytes are not imported or silently discarded, and the affected destructive action reports a security refusal with the explicit identity-reset option and its cost

#### Scenario: Intervening sandbox parents are linked
- **WHEN** a workspace, configuration, plugin or signing parent resolves through a link outside the admitted sandbox
- **THEN** migration refuses before enumerating or reading signing members and never grants disposal authority

#### Scenario: An indexed preserved copy is missing or changed
- **WHEN** deduplication finds a matching digest but its stored entry is absent, unprotected, incomplete or byte-different
- **THEN** the commit transaction refuses disposal and leaves the sandbox's surviving bytes intact for recovery

#### Scenario: No JDK is provisioned during cleanup
- **WHEN** admitted legacy bytes can be safely preserved but private-key verification tooling is absent
- **THEN** checked byte preservation can commit without installing tools, but explicit Build still requires the existing cryptographic verification before using that entry

### Requirement: Managed development sandbox orphan collection

After successful isolated development startup, the launcher SHALL collect only managed sandboxes whose recorded owning worktree is positively absent. It SHALL preserve the sandbox being started, live or uncertain leases, existing owners and unknown owners. Collection SHALL run outside the startup critical path and report failures without failing the running panel.

#### Scenario: Recorded worktree was removed
- **WHEN** another managed sandbox has a recorded worktree that no longer exists and an exclusive cleanup lease can be safely acquired
- **THEN** accepted legacy dev identities are first committed outside the disposable tree, and its primary, paired backups and obsolete lock are removed without touching real signing or source workspaces

#### Scenario: Owner was never recorded
- **WHEN** a managed group has no trustworthy recorded worktree owner
- **THEN** startup leaves its sandbox, backups and lock and prints one line naming the group, without guessing from its hash, source or age

#### Scenario: Owner is adopted during an actual launch
- **WHEN** a checkout validates and reuses an ownerless snapshot under its exclusive lease
- **THEN** it records that checkout as owner without replacing development edits, while conflicting recorded ownership refuses reuse

#### Scenario: Worktree still exists or cannot be inspected
- **WHEN** the recorded worktree exists, its inspection fails, or the storage is merely old
- **THEN** automatic collection leaves the group and does not infer orphan status from age or branch changes

#### Scenario: Panel is live or lock evidence is uncertain
- **WHEN** a wrapper or serving child may still hold a sandbox, including through restart or a crash-registration gap
- **THEN** cleanup preserves the entire group and never kills a process or removes its lease

#### Scenario: Current sandbox has misleading orphan metadata
- **WHEN** collection examines the sandbox being started or its exact paired siblings
- **THEN** orphan removal excludes that group regardless of owner-existence evidence

#### Scenario: Startup cleanup fails
- **WHEN** a scan or removal fails after the serving child becomes ready
- **THEN** the launcher reports the affected path, continues independent cleanup where safe and keeps the panel usable with its successful startup status

### Requirement: Managed development backup retention

Managed refresh SHALL designate at most one recovery backup and expire it after the next distinct successful wrapper start. Failed starts and child-only restarts SHALL not consume expiry. Committed dev identity preservation SHALL make old identity copies disposable; signing presence SHALL NOT create an indefinite-backup retention exception. Migration, lock or deletion failures SHALL be reported and retried, not called successful cleanup.

#### Scenario: Ordinary refreshed backup reaches its next successful launch
- **WHEN** a later distinct invocation of a refreshed sandbox reaches its own serving-child readiness
- **THEN** cleanup attempts to remove the backup after readiness and any required identity-store commit, not on the creating invocation or during ordinary startup preparation

#### Scenario: Replacement cannot start successfully
- **WHEN** preparation, spawn or readiness fails during or after refresh
- **THEN** that failure does not consume backup expiry and the next distinct successful recovery start attempts expiry after required identity preservation

#### Scenario: Another refresh is requested
- **WHEN** an idle managed sandbox already has one recovery backup and a fresh replacement has been prepared
- **THEN** publication designates only the formerly current copy as the new recovery backup and leaves older copies eligible for cleanup after readiness, without making publication depend on removing them

#### Scenario: Publication fails
- **WHEN** atomic selection of a prepared replacement fails
- **THEN** the previously selected snapshot and its existing recovery record remain unchanged, and the replacement is not served

#### Scenario: Recovery copy contains a development identity
- **WHEN** a backup holds an admitted development identity that is not yet committed in the store
- **THEN** the narrow migration preserves and readback-verifies it before expiry, and the whole backup is then removable without losing the identity

#### Scenario: Several legacy backups contain protected identities
- **WHEN** a pre-existing group holds multiple backups with distinct supported development identities
- **THEN** migration preserves their small identity entries and bindings, after which backups normalize automatically to the single-backup rule

#### Scenario: An obsolete copy is locked
- **WHEN** cleanup cannot remove an expired generation or legacy backup because it is held open
- **THEN** it reports the affected path, continues independent cleanup without failing the launch, and retries on a later launch or through explicit cleanup

#### Scenario: Custom storage is outside the managed root
- **WHEN** a development launch uses custom snapshot storage outside the managed sandbox root
- **THEN** whole-root collection does not infer or sweep its external parent, while that explicit group's backup maintenance uses its separately verified caller-selected boundary and the same identity-reference and retention rules

### Requirement: Explicit managed development sandbox cleanup

The repository SHALL offer `pnpm panel:dev:clean` to list managed sandbox paths and sizes before deleting them, warn about lost development state and report successfully removed bytes as a space-freed estimate. It SHALL refuse all deletion if any selected group is live or uncertain, unless `--skip-locked` is supplied. An explicit temporary root SHALL be supported without launching a panel.

#### Scenario: All groups are idle
- **WHEN** explicit cleanup targets a safe managed root and all selected groups can be exclusively leased
- **THEN** recognized sandboxes, paired backups and obsolete locks are listed with sizes and removed after required identity preservation, including explicitly selected ownerless groups, while the development identity store remains intact

#### Scenario: One group is locked
- **WHEN** cleanup without skip mode finds a live, uncertain or newly acquired competing group lease
- **THEN** it lists blockers, releases its acquired leases, exits nonzero and deletes none of the selected groups

#### Scenario: Locked groups are explicitly skipped
- **WHEN** cleanup receives `--skip-locked`
- **THEN** entire locked or uncertain groups remain and are named, while independently leased eligible groups are removed

#### Scenario: Missing root or unrelated entries
- **WHEN** the selected root is absent or contains unrelated unrecognized children
- **THEN** absence reports zero freed bytes without creating the root, and unrelated children remain untouched

#### Scenario: Partial removal failure
- **WHEN** explicit cleanup cannot remove part of a group
- **THEN** it reports exact failures, continues safe independent groups, exits nonzero and includes only actually removed file bytes in its explicitly labeled logical-space estimate

#### Scenario: Both snapshot layouts are present
- **WHEN** a managed root contains receipted generations and legacy plain snapshots or legacy backup siblings
- **THEN** cleanup recognizes members in both layouts under their checkout's common lease without following links or treating lookalike names as ownership evidence

### Requirement: Explicit development identity reset

Default cleanup SHALL preserve the development identity store and bindings. Only a separate --include-identity option SHALL authorize deleting that selected home's keys/dev, after an explicit warning that headset apps signed with it must be uninstalled before a new identity's build installs. Reset SHALL refuse live or uncertain store usage and SHALL never delete real signing or install or uninstall device apps.

#### Scenario: Ordinary wipe
- **WHEN** the person wipes disposable development trees without the identity-reset option
- **THEN** sandbox and backup deletion leaves stored identity bytes and bindings unchanged and a recreated sandbox can reuse them

#### Scenario: Identity reset was requested
- **WHEN** the explicit identity option is present and all relevant usage leases are safely exclusive
- **THEN** the command prints the uninstall-before-new-build warning before mutation and removes only selected development identity storage, not real keys, other homes or the keys parent

#### Scenario: Another custom sandbox uses the store
- **WHEN** any dev wrapper or signing operation may still use the selected identity store
- **THEN** reset is refused even if that sandbox is outside the sandbox inventory root, without a force or skip-live-key bypass

#### Scenario: A repeated reset is interrupted
- **WHEN** reset fails after deleting versioned identity storage and before recreating its marker
- **THEN** a previously committed reset epoch outside that deletion tree still excludes pre-reset identities, normal opening refuses the interrupted state, and an explicit reset retry safely completes recovery

#### Scenario: Reset admission changes after store creation
- **WHEN** Git tracking, private ownership or the purpose marker no longer admits the selected development store
- **THEN** reset refuses before deleting any identity or tracked file rather than bypassing normal storage protection

### Requirement: Repository test and native-check scratch consumption

Repository test and disposable native-check commands SHALL use workflow-provided DELIVERY_SCRATCH unless the caller explicitly selects test storage, otherwise one documented repository fallback. They SHALL clean their owned per-run children after success, failure and graceful cancellation unless keeping output was requested, and SHALL remove old leftovers no live run uses only below the Windows fallback. Workflow task scratch SHALL remain workflow-owned.

#### Scenario: Workflow supplies task scratch
- **WHEN** a supported test or disposable native-check command starts with DELIVERY_SCRATCH set
- **THEN** its test root and default out-of-tree native output use short owned run storage below that directory, without changing its workflow task marker or adding another task manager

#### Scenario: No workflow scratch is supplied
- **WHEN** neither an explicit test-storage parent nor DELIVERY_SCRATCH is set
- **THEN** the runner uses the documented repository fallback, creates a per-run child and never invents a drive-root or home-top-level directory

#### Scenario: Run exits normally or fails
- **WHEN** its test/build child exits or graceful cancellation completes
- **THEN** the runner stops and awaits all owned children before removing its own run directory, preserves the child result and reports cleanup failures truthfully

#### Scenario: Output is kept for debugging
- **WHEN** the person explicitly requests the unified keep-output switch
- **THEN** fixture and runner cleanup retain the run output and print its location, while workflow-owned task retention remains governed by delivery

#### Scenario: A run cannot be removed
- **WHEN** a run's own removal fails because something below it is still in use
- **THEN** its ownership marker stays until everything else in it is gone, so a later run still recognizes it by its recorded processes

#### Scenario: Wrapper is killed without teardown
- **WHEN** a run cannot execute its final cleanup after a crash
- **THEN** workflow-owned task recovery stays with delivery's ownership/age policy and an explicit test-storage parent stays with its caller; only a later run below the Windows fallback removes the leftover

#### Scenario: Old leftovers in the Windows fallback
- **WHEN** a run starts below the Windows fallback and finds an earlier run of the same user whose recorded processes have exited, or a test folder made without the runner, that nothing changed within its quiet time
- **THEN** it claims each such folder by renaming it, removes it alongside its tests, prints one line with what it removed and one with what it could not, and leaves what its time did not reach for a later run

#### Scenario: A fallback leftover may still be in use
- **WHEN** a fallback folder's recorded process still runs, a running process names it on its command line, something below it changed within its quiet time, Windows refuses to rename it, it was kept on request or it belongs to another user
- **THEN** the folder stays, and links inside the fallback are never followed

#### Scenario: Durable runtime or caller folder exists
- **WHEN** scratch is selected for validation
- **THEN** production host/plugin build caches and published runtime locations remain unchanged, and the runner never recursively deletes the caller's storage parent

### Requirement: One owned temporary-directory helper for tests

Every repository test or fixture helper that allocates temporary storage SHALL use one owned helper below its managed run root and register removal immediately. Test or run termination SHALL stop owned readers before removing storage, including on failure and graceful cancellation. Keep-for-debugging SHALL suppress deletion but not process shutdown. New direct temporary allocation or system-temp selection outside reviewed boundaries SHALL fail a static guard.

#### Scenario: An old leaking test helper is migrated
- **WHEN** a host, layout, host-build, projects, server, fetch, name-guard, desktop or packager fixture requests a temporary directory
- **THEN** the shared helper creates and registers it under the run scratch folder, including synchronous callers, without a new system-temp family

#### Scenario: Fixture setup throws early
- **WHEN** setup fails after exclusive allocation but before the fixture returns
- **THEN** the registered test/run boundary still removes the owned directory after its owned resources stop, unless keep was explicitly requested

#### Scenario: Direct temp use is added through an alias
- **WHEN** new test/tool code imports or requires mkdtemp or tmpdir through named, namespace, destructured or renamed forms outside its reviewed boundary
- **THEN** the import-aware guard fails with the file and call site rather than grandfathering a broad test or production folder

#### Scenario: Native child uses OS temp APIs
- **WHEN** an explicitly disposable test/native child runs
- **THEN** its TEMP, TMP and TMPDIR point to the run root while the parent and normal product environment remain unchanged

### Requirement: One-time source-proven legacy temp-family cleanup

The development wipe command SHALL offer an idempotent one-time migration of this repository's legacy system-temp fixture directories. Candidates SHALL match reviewed source-proven literal prefixes and exact generated suffixes with recognizable fixture ownership. Live, uncertain, linked, foreign or protected data SHALL remain. Aggregate survey wildcards SHALL NOT become deletion patterns; completion and partial failures SHALL be reported truthfully.

#### Scenario: Known old fixture is idle
- **WHEN** a current-user temp child matches a reviewed current or historical repository fixture shape and exact name, with no possible live owner
- **THEN** cleanup lists its size and removes only that child using contained long-path-safe operations, then records successful migration progress

#### Scenario: A similarly named folder is not this fixture
- **WHEN** a folder merely starts with xrb, panel or finalize or contains foreign Git, KEEP, private or unknown data
- **THEN** it is not enrolled by the aggregate family name and remains with a diagnostic

#### Scenario: Pass is interrupted or blocked
- **WHEN** a legacy migration has failed, locked or uncertain candidates
- **THEN** the completion receipt does not falsely claim all cleaned, and a later attempt compares identities and resumes safely without deleting a same-name replacement from stale inventory

### Requirement: Short real fixture path budget

Scratch consumers SHALL validate canonical real-path budgets before legacy Windows tooling runs. Controlled fixture layouts and package-store paths SHALL keep their successful generated paths within the supported budget without relying on aliases or skipping existing boundary tests. Contributor and archived executable examples SHALL use managed commands instead of caller-invented scratch roots.

#### Scenario: Workflow task prefix satisfies the measured contract
- **WHEN** canonical DELIVERY_SCRATCH is at most 48 characters and the planned compact fixture layout is used
- **THEN** the limiting measured-member-derived 196-character fixture tail plus the run suffix fits within 254 visible characters, and generated dependency/store paths are checked against the real legacy limit

#### Scenario: Supplied root is too long or inaccessible
- **WHEN** the canonical path exceeds the selected fixture's budget or is unsafe or unwritable
- **THEN** the command refuses with actionable guidance rather than selecting another arbitrary location or using an alias to disguise length

#### Scenario: Dependency paths grow
- **WHEN** a pinned dependency or generated build path becomes longer than the tested budget
- **THEN** focused path-budget checks and actual fixture enumeration report the offending path without weakening the test or moving output into product sources

#### Scenario: Existing legacy examples are read
- **WHEN** contributors follow the named archived replay, headset or run-parameter validation instructions
- **THEN** commands use the managed test/native helper and contain no executable personal-path or ad-hoc drive-root scratch recommendation

### Requirement: Explicit cleanup includes repository-owned scratch runs

The development wipe command SHALL also list and remove eligible xrbuild-owned run children below the documented fallback and current workflow scratch, with the same containment, size accounting and lock refusal or skip rules. It SHALL preserve workflow task roots/markers, foreign or unknown ownership and unmarked historical scratch folders.

#### Scenario: Idle owned test output remains
- **WHEN** explicit cleanup finds an idle marked xrbuild run in an authorized scratch parent
- **THEN** it lists its size and removes only that child, including kept debugging output when explicitly wiped

#### Scenario: A scratch child is live or ownership is uncertain
- **WHEN** a selected run remains live or its ownership/process evidence is uncertain
- **THEN** default cleanup refuses before deletion or skip mode leaves the whole child with a named diagnostic

#### Scenario: Historical unmanaged drive-root output exists
- **WHEN** old drive-root or personal scratch lacks the new run ownership marker
- **THEN** this command does not adopt or delete it; one-off recovery requires separate named-path authorization

#### Scenario: Exited process id that Windows will not open
- **WHEN** explicit cleanup finds a run whose recorded process id Windows refuses to open and the running processes do not list that id
- **THEN** it removes the run when the running processes do not list the id, keeps it when they do, and keeps it when the process listing fails

### Requirement: Development cleanup containment and Windows paths

Every cleanup deletion SHALL remain strictly below the verified managed root without traversing links or junctions. Escaping, uncertain or changed paths SHALL be refused. Cleanup SHALL support extended-length Windows paths without an unsafe recursive-shell fallback, use the same exclusive group lease as launch and refresh, and report failures rather than silently claiming removal.

#### Scenario: A path resolves outside storage
- **WHEN** a candidate, ancestor, receipt, lock or nested link resolves outside the managed root or cannot be safely resolved
- **THEN** that group is refused with a path diagnostic and outside content remains untouched

#### Scenario: Internal link is encountered
- **WHEN** a contained link points within the managed root
- **THEN** removal unlinks only that entry without traversing or deleting its target through the link

#### Scenario: Root itself or sibling-prefix path is submitted
- **WHEN** a candidate is the root, a parent, a traversal escape or a similarly prefixed sibling
- **THEN** deletion is refused by canonical segment-based containment

#### Scenario: Launch races cleanup
- **WHEN** a launch, refresh or another cleaner attempts to claim a selected group during cleanup
- **THEN** exclusive lease acquisition admits only one mutator and identity-checked release never removes a replacement owner's lock

#### Scenario: Windows path exceeds the legacy limit
- **WHEN** a contained sandbox holds a path longer than 260 characters on Windows
- **THEN** cleanup removes it using long-path-safe filesystem operations while preserving containment and truthful failure reporting

### Requirement: Duplicate a project from its row menu

The project row menu SHALL offer Duplicate for a live project with a valid manifest. It SHALL ask for the new name
like New project, copy the app into a new folder in the source's section of the project workspace, give the copy its
own name, package name and package identity, leave out build output, caches and signing identities, and refuse while
the source runs or has an active job.

#### Scenario: A workspace app is duplicated into its section

- **WHEN** the user chooses Duplicate on an idle workspace app in a section and enters a free name
- **THEN** a new project with that name appears in the same section and is selected
- **AND** its manifest name, `package.json` name and platform package title are the new name

#### Scenario: An embedded app is duplicated into the workspace

- **WHEN** the user duplicates an embedded app from the core section
- **THEN** an editable copy is created in the project workspace's section of the same name

#### Scenario: Per-app identities are regenerated

- **GIVEN** the source has a packaged platform identity and a publication route
- **WHEN** it is duplicated
- **THEN** the copy's package ID is derived from the new name, or empty when the packager declares no rule
- **AND** the copy has no packaging history and no publication route

#### Scenario: Build output and secrets are not copied

- **GIVEN** the source holds `node_modules`, build output, logs and a signing identity
- **WHEN** it is duplicated
- **THEN** none of them exist in the copy

#### Scenario: Authored files are kept and declared build output is not

- **GIVEN** a build-backed app with authored `config/`, `third_party/` and archive files and a generated entry folder
- **WHEN** it is duplicated
- **THEN** the authored files are copied and the declared entry folder is not

#### Scenario: A package ID another app uses gets a suffix

- **GIVEN** the ID derived from the new name is already used by another app for that platform
- **WHEN** the app is duplicated
- **THEN** the copy's ID gets a numeric suffix, and without packager metadata the copied ID is cleared

#### Scenario: An ID a build would derive is reserved too

- **GIVEN** another app stores no package ID, so its build derives one from its title
- **WHEN** an app is duplicated under a name that derives the same ID
- **THEN** the copy's ID gets a numeric suffix

#### Scenario: A retained identity of an unselected platform is cleared

- **GIVEN** the source keeps an ID for a platform it does not select, with no packager installed and no packaging history
- **WHEN** it is duplicated
- **THEN** the copy's ID for that platform is cleared and the section's other settings are kept

#### Scenario: A taken name is refused

- **WHEN** the entered name maps to a folder that another project already uses
- **THEN** the dialog stays open with "A project with this name already exists." and nothing is written

#### Scenario: A busy source is refused

- **WHEN** the source app is running or has an active job
- **THEN** the panel refuses the duplicate with a conflict and writes nothing

#### Scenario: Archived and broken projects offer no Duplicate

- **WHEN** the row menu opens for an archived project or one with a broken manifest
- **THEN** Duplicate is hidden

### Requirement: A created project shows at once

After New project or Duplicate succeeds, the panel SHALL list, select and draw the new project's detail pane and run
header from the server's create answer without waiting for the full project reload. While the server creates it, the
dialog's confirm button SHALL show progress.

#### Scenario: The detail pane is drawn from the create answer

- **WHEN** the server answers a New project or Duplicate request
- **THEN** the new project appears selected in its section with its detail pane and run header drawn at once
- **AND** the full project list reloads in the background

#### Scenario: The dialog shows progress

- **WHEN** the user confirms New project or Duplicate
- **THEN** the confirm button shows a spinner and "Creating…" or "Duplicating…" until the server answers

### Requirement: Apps can show a close X

The panel SHALL offer Debug > Close button per app as a Desktop Run value, off by default and carried by runs and packages; without a stored value the app's own choice applies. When enabled on a fullscreen native-host run, a trusted mouse SHALL reveal the top-right X; hands SHALL pass through it. The X SHALL appear at screen depth in both eyes, and its glyph, hit area and insets SHALL scale with physical output height. The launcher return control SHALL remain separate.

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

#### Scenario: The app's own choice without a stored value
- **GIVEN** the app's `app.json`, or a bundled app's personal choice, turns Close button on and its Desktop values hold no choice
- **WHEN** the app runs fullscreen or is packaged
- **THEN** the X is offered, and switching Close button stores the choice in the values

#### Scenario: Locked while the app runs
- **WHEN** the app runs
- **THEN** Close button cannot be changed until the app stops

### Requirement: Restart is one continuous transition

A panel restart SHALL open no dialog. From the moment it starts until the page is ready again, the page SHALL stay visible and readable with one status-bar label, `Restarting`, and SHALL show no Loading card or partly loaded page in between.

#### Scenario: Restarting gives way to the ready page
- **WHEN** the user restarts the panel and the new page's data is still loading after the reload
- **THEN** the label stays, no dialog or Loading card shows, and the label goes once the page is ready

#### Scenario: Update replaces the worker before the view is ready
- **WHEN** Update starts restarting and the replacement worker answers before deferred plugin work or the active page's plugin, tab and platform reads and rendering finish
- **THEN** the existing right-hand `Restarting` label stays visible until those steps finish, whether the page resumes or reloads and whether the browser can hold the old frame or not
- **AND** plain page reloads and existing Update failure recovery retain their own feedback

### Requirement: The Perspective switch says what on means

Desktop and Browser Runtime SHALL label the switch Camera and show one current mode immediately to its right: Perspective when on, Orthographic when off. The accessible name SHALL be Camera; the checked state, mode text and tooltip SHALL agree. Saved intent SHALL remain positive Perspective and authorized live edits SHALL be temporary. There SHALL be no 2D/3D Run summary chips.

#### Scenario: On is perspective
- **WHEN** General shows an app using perspective projection
- **THEN** Camera is checked, uses the same switch styling as Fullscreen and shows Perspective after the switch

#### Scenario: Switches align with the dropdowns
- **WHEN** General has room for two columns
- **THEN** Fullscreen and Camera share the first column under Display, a half each on one row, and Input's column has no switch
- **AND** when General narrows to one column Fullscreen and Camera stay on one row while Camera's mode text fits, then Camera wraps under Fullscreen, never clipping the mode text

#### Scenario: Camera projection help
- **WHEN** the person hovers over the Camera label or switch before or during a run, including on a 3D display
- **THEN** the tooltip explains in one sentence that On uses perspective and Off uses orthographic (flat) projection

#### Scenario: Off stores the flat run
- **WHEN** the person turns Camera off at idle and reloads the panel
- **THEN** Orthographic appears immediately on switching off and remains beside the unchecked switch after reload
- **AND** the saved portable value is `perspective: false`, not a saved `flat` field or a summary chip

#### Scenario: A preset changes the projection
- **WHEN** a Run preset or Reset to defaults changes the projection from orthographic to perspective
- **THEN** the switch turns on and Perspective replaces Orthographic without a reload

#### Scenario: Temporary projection change
- **WHEN** the person changes Camera during an authorized run
- **THEN** the switch and its mode text change together for that run only and Stop restores both saved indications, with no change to saved intent, preset matching or the next package

### Requirement: The Jobs count matches the Logs dot

The status bar SHALL show the number of active jobs beside Jobs as a small accent-coloured number with no badge behind
it, about the size of the red dot beside Logs and centred on the same line, so the two indicators match.

#### Scenario: A running job and an unseen error

- **WHEN** one job runs and an error waits unseen in Logs
- **THEN** Jobs shows a small blue 1 and Logs a red dot of about the same size, both centred on their label's x-height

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

### Requirement: Rebuild refreshes a workspace app's core copies

Rebuild of a workspace app SHALL first bring every copy of the core runtime and component libraries that differs from
this core to this core's version, log what changed and then build. A copy holding the app's own changes SHALL be moved
to a timestamped backup beside it first, and the log SHALL name the changed files and the backup.

#### Scenario: A stale copy is refreshed

- **GIVEN** a workspace app whose `runtime/` is an unedited copy from an older core
- **WHEN** the user chooses Rebuild
- **THEN** `runtime/` matches this core's runtime, the job log says what changed, and the app is built with it

#### Scenario: An edited copy is backed up and replaced

- **GIVEN** a workspace app whose `runtime/` holds a change of its own
- **WHEN** the user chooses Rebuild
- **THEN** the old copy is moved to `runtime.backup-YYYYMMDD-HHMMSS/`, `runtime/` matches this core's runtime, the job
  log names the changed files and the backup, and the app is rebuilt

#### Scenario: The row menu has no separate replace command

- **WHEN** the user opens a workspace app's row menu
- **THEN** it offers Rebuild and no Replace with core runtime entry

#### Scenario: Backups stay out of builds and copies

- **GIVEN** a workspace app holding a `runtime.backup-YYYYMMDD-HHMMSS/` folder
- **WHEN** the user installs, duplicates or packages the app
- **THEN** the backup folder is not installed, copied or packaged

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

### Requirement: Workspace dev runs follow shared core sources

With Dev server enabled, a panel-launched workspace Vite app SHALL use the panel checkout's sources for its declared
core runtime, UI Kit and component library copies and reload on changes to imported sources without Rebuild. The link
SHALL be scoped to that server and SHALL NOT modify the app's copies, configuration or core-copy record.

#### Scenario: An older copy and a transitive import

- **GIVEN** a workspace app with an older runtime and a component library that imports the UI Kit
- **WHEN** a browser or native dev run starts and the developer then saves an imported library or UI Kit source file
- **THEN** the app starts on current core sources and receives the edit by hot update or full reload without Rebuild
- **AND** the run log identifies the linked copies and the older files on disk stay intact

#### Scenario: Status follows the active link

- **WHEN** the panel reads status during a linked run
- **THEN** only differences in copies covered by that run are omitted from its Rebuild indication
- **AND** unfinished installs, stale output and other apps' reasons remain visible

#### Scenario: Stop and use the saved copy

- **WHEN** a linked server stops
- **THEN** its watches end and its copy differences count again without interrupting other servers
- **AND** runs with Dev server off, packages and publications still use the ordinary copy and Rebuild workflow

### Requirement: Render settings apply live during a run

While an app runs, its Render settings SHALL stay editable, each change SHALL be saved to the app at once, and the
running app SHALL apply it within about a second without a restart.

#### Scenario: Render scale changed during a run

- **GIVEN** an app running from the panel at render scale 100%
- **WHEN** the user picks 150% in the Render tab
- **THEN** the app's manifest stores 1.5 and the running app draws at 150% within about a second

### Requirement: The project list has one even gap

The project sidebar SHALL keep one gap, the card's inline inset, from the tab line to the first item, on both sides of
the cards and below the last item, identically in the Active and Archive tabs.

#### Scenario: Active and Archive match

- **WHEN** the user switches between Active and Archive
- **THEN** the space above the first item, beside the cards and below the last card or New project is the same in both

### Requirement: Named project sections remain usable when empty

Active SHALL show saved project sections in layout order, with a drop hint for an empty section. New section SHALL reveal the new or matching section. Section headings SHALL retain the standard compact heading style and spacing. Sections and presets SHALL use the same inline rename component. Section rename SHALL keep the heading's typography without shifting the heading or list.

#### Scenario: An empty destination

- **WHEN** a person creates a section and reloads before adding an app
- **THEN** the heading and drop target appear both immediately and after reload, and dropping an app there saves its placement

#### Scenario: Reusing a name

- **WHEN** New section matches an existing name ignoring case, even if all its apps were archived
- **THEN** Active reveals that section without duplication, an error dialog or unarchiving any app

#### Scenario: Editing in place

- **WHEN** a person renames a section
- **THEN** the text stays at its original position, the check or Enter saves, and the cross or Escape cancels
- **AND** the field stays within the list and the rename hint stays hidden while editing
- **AND** the action buttons and icons have the same sizes, gap and right inset as in preset rename

### Requirement: A project moved to a section stays there or says why not

A project dropped into a section SHALL show there at once and be saved, including when an earlier section change is still being saved. A move the panel cannot make SHALL return the project to its section with a visible notice naming the reason. A project whose folder is an active delivery live folder SHALL keep its folder: moving, archiving it or renaming its section is refused.

#### Scenario: Two drops in a row

- **WHEN** a person drops one app into a section and a second one before the first save has finished
- **THEN** both apps stay in that section, their folders are moved and the placement survives a reload

#### Scenario: A live delivery folder

- **WHEN** a person drops an app whose folder holds an unexpired `.delivery-live` marker naming that folder into another section
- **THEN** the folder is not moved, the app returns to its section and a Not moved notice says it is a live delivery folder and until when

#### Scenario: A folder in use

- **WHEN** the operating system refuses to rename the app's folder because another program holds it open
- **THEN** the app returns to its section and the notice says another program is using the folder

### Requirement: Live run controls never flick back

While an app runs, a change to a live control (Perspective, Render, Mouse, a UI Kit setting) SHALL show at once
and stay, through every redraw, until the running app reports it. Only a refusal SHALL put it back, once, with the error.

#### Scenario: The view switch waits for the host without reverting

- **WHEN** the user turns Perspective off during a run and the host reports the old view a few more times before switching
- **THEN** the switch stays off in every frame, from the click until the host confirms

#### Scenario: A refused change reverts once

- **WHEN** the running host refuses the change
- **THEN** the control goes back to the run's value once and an error explains why

#### Scenario: A refused older edit never erases a newer one

- **WHEN** the user picks Glass then Hardware for one live UI Kit setting, the run accepts Hardware and refuses Glass
- **THEN** the setting shows Hardware, what the app keeps; a refusal puts back only its own setting, and only when no newer edit of it was sent

#### Scenario: A refused newer edit falls back to the older one still on the way

- **WHEN** the user picks Glass then Hardware, the run refuses Hardware while Glass is still pending, then accepts Glass
- **THEN** the setting shows Glass, Hardware, Glass, Glass in turn and never the value from before the edits

### Requirement: A desktop window starts with its app icon

The native host SHALL create a desktop app's window with the app's icon (its own, the generated default, or the host's
built-in blue sphere), handed over at launch, so its taskbar button never shows a blank placeholder first.

#### Scenario: The first frame shows the icon

- **WHEN** a desktop app starts from the panel or from its package
- **THEN** its taskbar button shows the app's icon from the moment the window appears, before the page loads

### Requirement: Live run settings are temporary for the run

A run SHALL start with the admitted Perspective, Render and cursor intent. Authorized live changes, including supported Hands and Debug changes, SHALL affect only that run and SHALL NOT be saved or used for delivery. Stop, failure and replacement SHALL discard overrides and restore saved controls. Reported mono or stereo state SHALL NOT change the camera choice.

#### Scenario: A 3D display that starts mono keeps Perspective on
- **WHEN** Perspective is on and the app starts on a 3D display that first reports mono
- **THEN** the switch stays on and the run keeps the Perspective camera

#### Scenario: Run starts with the switches as set
- **WHEN** Perspective and Dev server are on and the app starts on a 3D display using new saved intent
- **THEN** it starts with the Perspective camera and both switches retain their settings while it starts, runs and after Stop; Dev server is not stored in the preset

#### Scenario: A change during the run is gone when it ends
- **WHEN** the user turns Perspective off and changes Render scale and Anti-aliasing while the app runs, then the run ends
- **THEN** the running app applied the changes, nothing was saved, and the controls show the saved values again

#### Scenario: A change still on the way at Stop is never saved
- **WHEN** the user picks FXAA during a run and the run ends before that change reaches the panel
- **THEN** the change is refused for the ended run and the app's saved settings are unchanged

#### Scenario: A reload during the run keeps the run's choices
- **WHEN** the user picks FXAA during a run, reloads the panel and then changes Render scale
- **THEN** the controls show FXAA after reload and the run keeps FXAA with the new scale

#### Scenario: Live edits show the newest request
- **WHEN** the user picks Glass then Hardware for a live UI Kit setting and the run accepts Hardware while Glass is still pending
- **THEN** the setting stays on Hardware when Glass is answered

### Requirement: Render shows effective values and complete quality presets

Render SHALL select known effective values without inheritance wrappers or show display defaults without saving overrides. Quality SHALL show the preset matching all three effective values, or non-actionable Custom. Selecting a preset SHALL apply all three values together. Reset to defaults in the Settings header's Run preset menu SHALL restore app rendering with the other portable choices. Render SHALL NOT offer its own Reset rendering action.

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
- **THEN** the panel uses Off for unknown Ambient Occlusion or Anti-aliasing and 100% for unknown Render scale
- **AND** known fields remain selected, and Quality shows Custom without counting display defaults as effective values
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

- **WHEN** the user chooses Default for one overridden rendering field
- **THEN** that field follows its Quality preset or the app again without clearing other choices

#### Scenario: No separate reset during a run

- **WHEN** the user makes temporary Render edits while the app runs
- **THEN** Run presets stays locked and there is no action to clear all rendering choices at once
- **AND** Stop discards temporary edits and restores the saved settings rather than resetting them to defaults

### Requirement: The Apps creation action stays reachable beside long project lists

Where New project is present, the Apps sidebar SHALL keep its existing styling, spacing and keyboard order. It SHALL pin the action in a footer only if its tallest project row and sticky heading can fit together in the remaining scrollport. Otherwise, the action SHALL stay at the end of the uncapped sidebar and the page SHALL scroll the entire list.

#### Scenario: Projects overflow the sidebar

- **WHEN** the project list overflows but its tallest row and sticky heading can fit together above New project
- **THEN** New project stays visible at the bottom of the card while the list scrolls, with a subtle separator or fade when list content continues below its visible area
- **AND** the final project can be fully scrolled into view above New project, and the action follows the list controls in keyboard order

#### Scenario: Pinning would obscure a full project row

- **WHEN** the tallest project row and sticky heading cannot fit together above a pinned New project action
- **THEN** the page scrolls to reveal the full rows and New project at the end of the sidebar without a nested height cap
- **AND** a focused New project button stays visible and focused when it moves into the list, and the action pins again when the measured space is sufficient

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

### Requirement: Browser Dev opens with accepted App settings

The Browser Dev wrapper SHALL carry the nested dev target outside its HTTP request line. It SHALL validate the loopback target before loading it, retain its existing message scope, and forward the full accepted launch settings unchanged.

#### Scenario: An accepted Unicode payload is large when URL-encoded

- **GIVEN** an app saved valid Unicode text settings near the settings payload limit
- **WHEN** the person starts Browser Dev
- **THEN** the panel serves the preview wrapper and the dev app loads with the exact saved values

### Requirement: The Apps Hands preset chip follows the tracker

The Apps Hands preset chip SHALL reflect tracker status from the selected app's matching run and preset. It SHALL show green Running only while current tracker status reports running with a positive frame rate, including during stop while frames still arrive. Existing preset and mesh diagnostics retain precedence.

#### Scenario: An app starts and later stops its tracker

- **WHEN** live tracker reports progress from starting to running with frames, and the person then stops the app
- **THEN** the chip updates without reload, shows Running while frames still arrive during stop, and returns to Ready when the tracker is off or the app is stopped

#### Scenario: An active tracker is not ready or fails

- **WHEN** the current tracker is still starting, waiting for frames, unavailable, needs setup or fails
- **THEN** the chip uses the corresponding starting or error state rather than a green Running chip

#### Scenario: A failed live mesh persists while the app stops

- **WHEN** the matching tracker is still reporting frames while the app is stopping and its live mesh still reports a failure
- **THEN** the preset chip stays Failed without granting access to the live Hands editor

### Requirement: Independent portable Run preset storage

The new model SHALL keep one ordered workspace preset list per Run platform (Browser, Desktop and Headset) and a separate working copy per app, scoped by Run platform. Reads SHALL NOT create either store. Named preset values SHALL change only on explicit save. The new stores SHALL NOT read, import, backfill, or retire the previous Run preset records or choices.

#### Scenario: New model with old records present
- **WHEN** the new model reads a workspace where only the previous Run presets and app choices exist
- **THEN** all three lists are empty, the app has no new working values, and the previous records and choices are untouched

#### Scenario: Platform and app isolation
- **WHEN** a caller saves or reorders Browser presets or edits one app's Browser working copy
- **THEN** the Desktop and Headset lists, other working copies, app manifests and delivery settings remain untouched
- **AND** editing the working copy does not overwrite a named preset, and deleting a library record does not clear working values

#### Scenario: Working copies follow catalog identity through project moves
- **WHEN** an app with saved working values moves to another section, moves back, or is archived and restored
- **THEN** each platform still has its latest working values and revision, with no reset or second app working copy
- **AND** different project roots and bundled versus workspace identities remain isolated

#### Scenario: Duplicate project folders and catalog key reassignment
- **WHEN** apps in one origin have the same folder name, even if discovery suffixes only one catalog key
- **THEN** the store refuses all members of that ambiguous group
- **AND** a discovered candidate excluded from the catalog because its manifest path is unsafe still counts toward ambiguity but cannot open a working copy itself
- **AND** if a different app later acquires the old key, it cannot read or overwrite the prior owner's working copy

#### Scenario: Existing workflows before cutover
- **WHEN** a caller uses the existing panel UI, Run, Publish, Build or Export before the new model is adopted
- **THEN** it neither reads nor writes the new stores and retains its current behavior

#### Scenario: Applying a saved preset is revision-bound
- **WHEN** a caller identifies a saved preset by ID and platform with current source-library and destination working-copy revisions
- **THEN** the store copies that preset's values to only the specified app and platform, without modifying the library
- **AND** stale source or destination revisions, a missing or wrong-platform record, or corrupt source data leave the working copy unchanged

### Requirement: Run preset payloads carry portable intent only

Both new stores SHALL contain only applicable General, Mouse, Pointer, Render and Domain intent, Headset controller bindings, one Hands library preset reference, a set of Debug library layout references with Desktop's Overlay and Close button choices, and portable plugin contributions subject to separate admission. Platform SHALL scope the record outside its payload. The codec SHALL preserve explicit values separately from defaults and local effective values.

#### Scenario: Store selections without copying their libraries or resolving the machine
- **WHEN** portable intent contains a display or monitor choice, a Hands preset selection or Debug layouts
- **THEN** it retains only portable selection identities, never a raw monitor index, device serial, Hands parameters, Debug layout definitions or Debug topic bindings
- **AND** checking the stored shape neither dereferences the libraries nor substitutes available hardware

#### Scenario: Round trip explicit intent
- **WHEN** the values include an explicit false, an empty input or Debug selection, an explicit Overlay or Close button Off, or an explicit Render value equal to an app default
- **THEN** those values survive the round trip, and the explicit Render value remains distinct from App default or Inherit

#### Scenario: Headset input toggles retain saved choices
- **WHEN** a Headset preset or working copy has a Hand ray or Controller models selection and Hands, Controllers or both are turned off and on again
- **THEN** the input edits succeed and neither saved preference is rejected, erased or replaced
- **AND** the preferences remain saved intent even when the corresponding control or runtime effect does not apply

#### Scenario: Headset controller bindings
- **WHEN** a Headset payload carries both hands' controller bindings in a schema's shape
- **THEN** they are stored whole, while app controller action declarations and Browser or Desktop bindings are refused

#### Scenario: Nonportable or inapplicable values
- **WHEN** a proposed payload includes platform, Dev server, App settings, UI Kit, app controller actions, controller bindings outside Headset, package identity or version, Embed, Publish settings, panel appearance, recording, calibration, machine bindings, secrets, paths or values outside the platform's portable schema
- **THEN** admission refuses the payload rather than copying or silently stripping those fields

### Requirement: Typed portable plugin admission

Portable plugin contributions SHALL use bounded, passive typed values under an owner-qualified semantic schema version. Caller-supplied new or changed contributions SHALL require their exact checked installed schema. A revision-bound copy MAY preserve structurally safe opaque values from its saved source. Storage shape checking SHALL be independent of local bindings and installed capabilities and SHALL NOT grant runtime or delivery admission.

#### Scenario: Owner or schema disappears
- **WHEN** the exact installed owner or version cannot be resolved for a structurally safe contribution in either new store
- **THEN** the values remain identifiable and unchanged on reads and unrelated saves but are not admitted for execution or shipping
- **AND** a different owner or version cannot claim the block, and returning the exact schema requires revalidation before admission

#### Scenario: Installed exact schema no longer admits saved values
- **WHEN** a structurally safe saved block fails checking against the installed exact schema
- **THEN** it remains readable and survives unrelated writes, but it does not appear in the admitted output

#### Scenario: Copy a saved preset after its plugin owner becomes unavailable
- **WHEN** a revision-bound copy reads a saved preset with a structurally safe unavailable contribution
- **THEN** the app's working copy retains that block unchanged, even if the destination had no entry
- **AND** copying does not admit it for runtime or delivery

#### Scenario: Unsafe or unauthorized contribution
- **WHEN** an ordinary write supplies a new or changed undeclared, malformed, oversized or nonportable contribution, or its values fail the exact owner's type constraints
- **THEN** the write is refused without replacing stored state, even if the caller's unadmitted values match a saved preset

### Requirement: Revision-safe portable preset writes

Each new store SHALL publish validated changes atomically and require its current revision. Corrupt, oversized or unsafe input SHALL be reported without treating it as missing or rewriting it. A refused write SHALL leave the previous committed state intact.

#### Scenario: Concurrent edits
- **WHEN** two callers attempt to change the same committed revision
- **THEN** at most one update commits and the competing or stale writer must reload instead of overwriting it

#### Scenario: Save fails before replacement
- **WHEN** an attempted update fails before atomic replacement
- **THEN** readers still see the previous complete state, never a partial document
- **AND** a caught failure releases the operation's own lock and temporary files

#### Scenario: Atomic replace between the path check and open
- **WHEN** a valid atomic replacement changes the file identity between a reader's path check and open
- **THEN** the reader retries once from a fresh guarded path check and accepts only a complete, matching, safe snapshot with its corresponding revision
- **AND** it refuses a persistent mismatch or an unsafe path instead of returning empty or unchecked state

#### Scenario: A brief Windows file-sharing conflict delays replacement
- **WHEN** a reader temporarily blocks the atomic rename on Windows
- **THEN** the writer holds its locks during a bounded retry and checks paths, ownership and expected revisions before each attempt
- **AND** a stale revision, unsafe path or exhausted retry refuses the save without overwriting the committed document

#### Scenario: An abandoned lock can be removed offline
- **WHEN** a writer dies with its lock still present
- **THEN** reads still return the last committed snapshot and writes refuse with offline recovery guidance rather than stealing the lock
- **AND** after all workspace writers are confirmed stopped, an operator can remove the exact abandoned lock and retry without altering the committed document

#### Scenario: A file obstructs a store parent
- **WHEN** a file or other unsafe entry blocks a required storage directory, even if the leaf reports that it is missing
- **THEN** both new stores refuse access rather than report empty state and leave the obstruction untouched

#### Scenario: Corrupt new file
- **WHEN** the library or app working copy is unreadable, malformed, unsupported, oversized or unsafe
- **THEN** the store reports the problem and refuses replacement without exposing stored contents in the error

### Requirement: Workflow actions share the saved settings receipt

Workflow actions SHALL wait for owned pending platform and working-copy saves and submit the acknowledged revision for the selected app and Run platform. The server SHALL validate that receipt independently. No action SHALL accept an old preset identifier, raw old Run settings or browser-observed runtime controls as authority for portable settings.

#### Scenario: Settings save in progress
- **WHEN** a person chooses a platform or changes a preset-backed field and immediately presses an action on Run, Build, Publish or Export
- **THEN** the action waits for that app's owned save and uses the acknowledged state, or reports the save failure without starting an operation

#### Scenario: Repeated queued action
- **WHEN** an action attaches to an existing queued operation
- **THEN** the existing snapshot and job identity are not replaced with the second request's settings

#### Scenario: Mid-preflight confirmation
- **WHEN** package replacement or preparation needs confirmation and the accepted settings receipt has become stale before an operation is admitted
- **THEN** the retry refuses stale settings rather than treating the confirmation as permission to substitute new settings

### Requirement: Unavailable runtime choices stay selected

An applicable saved but unavailable display, monitor, tracker or other runtime option SHALL remain selected and read as its name followed by “(not available)”. A saved Hand input that cannot run on the current platform is hidden from Input instead, as Hands is listed only where it runs. After capability discovery, the panel SHALL explain why Run is blocked until an available choice is made. It SHALL NOT substitute, fall back or offer a bypass confirmation.

#### Scenario: Provider or monitor disappears
- **WHEN** a selected display provider or monitor disappears after capabilities have loaded
- **THEN** General still displays that choice, the disabled Start action explains the blocker and a new Run is not admitted from any workflow tab
- **AND** no working or library value is rewritten merely because availability changed

#### Scenario: Choose a newly enumerated monitor
- **WHEN** the person chooses a newly enumerated screen from General
- **THEN** the panel verifies the current choice before binding and saving it; a stale selection is refused with refresh guidance, without changing the saved choice or rebinding a preset

#### Scenario: Remove a missing choice
- **WHEN** the person replaces a selected unavailable value
- **THEN** an unavailable selected item can be removed or replaced but not newly chosen from available options
- **AND** fixing the working copy clears the blocker and leaves the saved preset unchanged; the menu shows Custom unless another preset matches

### Requirement: Run preset names are visible

A new or renamed Run preset name SHALL contain at least one visible character after trimming, besides the existing length and control-character rules. Whitespace, format characters and combining marks alone SHALL be refused, and the operation a library edit performs SHALL be the one its checked request named.

#### Scenario: Zero-width name
- **WHEN** a person saves or renames a Run preset to a name made only of zero-width or other invisible characters
- **THEN** the edit is refused with the name rule and the library and its revision stay unchanged

#### Scenario: Stored name from before the rule
- **GIVEN** the library already holds a preset whose name fails the visible-character rule
- **WHEN** the library is read
- **THEN** it loads and that preset can still be applied, renamed or deleted

#### Scenario: Edit object changed during a pending call
- **WHEN** a caller changes the action of its edit object after submitting a library edit
- **THEN** the store performs the action it checked, not the changed one

### Requirement: Replaced app folder Run settings reset

When an app's Run documents belong to another folder that used the same name, the refusal SHALL name the document's workspace path. An explicit Reset SHALL replace only those foreign documents, each at its current revision, leaving this folder's own documents, unreadable documents and the preset library untouched.

#### Scenario: Recreated app folder
- **GIVEN** an app folder was deleted and a new folder was created under the same name
- **WHEN** its Run settings are read
- **THEN** the panel refuses with 409, names the document's path and Settings offers Reset Run settings

#### Scenario: Reset a replaced folder
- **WHEN** the person confirms Reset Run settings for that app while it is stopped
- **THEN** the former folder's documents are removed, so its values, Run platform and Debug overlay read as a new app's, and the library is unchanged

#### Scenario: Nothing to reset
- **WHEN** Reset is requested for an app whose documents all belong to it or are missing
- **THEN** it is refused and nothing is written

### Requirement: Debug library changes refresh Run settings

A successful change to the Debug layout library SHALL tell open panel pages to read their Run settings again, so a Run, Build, Export or Publish started afterwards carries a receipt with the current Debug library revision.

#### Scenario: Run after a Debug library edit
- **GIVEN** the Apps page shows a Desktop app's Run settings
- **WHEN** another page creates, renames or deletes a Debug layout and the person then presses Run
- **THEN** the page has read the settings again and the run is admitted without a stale-settings refusal

### Requirement: Publish checks its destination first

Publish SHALL refuse a destination that is not set up before it admits Run settings, so the person sees the configuration problem rather than a stale-settings refusal.

#### Scenario: Unconfigured destination with stale settings
- **WHEN** Publish is requested with an outdated settings receipt for a destination that is not set up
- **THEN** the refusal names the destination configuration

### Requirement: Debug overlay Off precedes a new layout selection

When an edit chooses Debug layouts after none were shown, or leaves none, a stored overlay On SHALL be written Off in the same write, and the app-local overlay of earlier versions SHALL be saved Off before the selection. When an edit empties the selection, a stale local revision on that Off write SHALL be retried, so no accepted state has a reselection with the overlay On.

#### Scenario: Selection write refused after Off
- **GIVEN** the saved overlay is On with no shown layout
- **WHEN** an edit choosing a layout is refused after the overlay was saved Off
- **THEN** the overlay stays Off and the selection is unchanged

#### Scenario: Concurrent local write while emptying
- **WHEN** the last layout is removed while another write changes the app-local revision
- **THEN** the overlay is still saved Off before the edit is answered

#### Scenario: A stored overlay with a new selection
- **GIVEN** the stored overlay is On and no layout is shown
- **WHEN** an edit chooses a layout
- **THEN** the layout is stored with the overlay Off, and a refused edit changes nothing

### Requirement: Running app locks Run presets

While an app runs, its Run presets button SHALL be disabled with a reason. The post-Save Apply SHALL be skipped only when an edit of the app's values is queued.

#### Scenario: Run presets while running
- **WHEN** the selected app runs
- **THEN** its Run presets button is disabled with a tooltip asking to stop the app, and becomes enabled after Stop

#### Scenario: Hand timeline with an unavailable screen
- **WHEN** a diagnostic client tries to start a timeline capture for an app whose saved screen is unavailable
- **THEN** native Run admission refuses the request before starting capture

#### Scenario: Save preset while a non-value write is queued
- **WHEN** a person saves a preset while only a library write is queued
- **THEN** the saved preset is applied afterwards and shown as the selection

#### Scenario: Save preset while the Overlay switch is queued
- **WHEN** a person saves a preset while an Overlay switch is queued
- **THEN** the switch is saved and the Apply is skipped, like any queued edit of the values

#### Scenario: Another client edits between Save and Apply
- **WHEN** another client writes the app's values after Save landed and before its Apply
- **THEN** the Apply is refused as stale, no error is shown and the other client's values stay

### Requirement: Slow plugin discovery keeps the panel usable

The panel SHALL keep the page and job status usable during plugin discovery. Read-only data SHALL remain available from independent or provisional sources, or wait for fresh services without the mutation deadline. Provisional reads and discovery-only refusals SHALL refresh automatically without a progress notice. Error messages and gated-action refusals SHALL remain unchanged. Mutations requiring fresh services SHALL remain gated and SHALL NOT be replayed automatically.

#### Scenario: Discovery runs past the deadline during Build
- **WHEN** a Build, Rebuild or package job is active and discovery is still in flight beyond the mutation deadline
- **THEN** the panel shell, the project list, the package list and Jobs remain usable and discovery does not show the generic error modal
- **AND** service-dependent execution does not use a provisional snapshot

#### Scenario: Discovery settles
- **WHEN** the current discovery check settles after a provisional response
- **THEN** the affected views refresh in place, without waiting for the job to finish
- **AND** the panel does not display Checking plugins progress in the status bar or a toast

#### Scenario: Discovery reports an error
- **WHEN** plugin discovery reports a service problem
- **THEN** the existing error notification and recovery action remain available

#### Scenario: An older server refuses a read
- **WHEN** an older panel process answers a read with a discovery-in-progress refusal
- **THEN** the browser retains the rendered page and retries the read with backoff without a progress notice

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
- **THEN** a key held by the app receives a matching release at the original target visible to capture (a host for a hidden closed-shadow target)
- **AND** modal-owned repeats and physical releases cannot reach the app

#### Scenario: Composed app UI is suspended
- **WHEN** the confirmation opens over UI with detached hint art, captions, or graphs present
- **THEN** the full UI groups are hidden in both eye views while the world remains visible, and the dialog has its own disparity while the X stays at the screen plane

### Requirement: Panel errors use a shared copyable dialog

The panel SHALL use a shared error dialog for generic errors and failed Updates, with a title, short explanation, copyable monospace diagnostics and Close. Failed Updates SHALL also offer Retry, unless their only problem is a workspace kept on its branch, which a retry would only repeat. The detailed text SHALL NOT be repeated in a tooltip. The design system and its Dialogs gallery SHALL document and demonstrate the same component.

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

#### Scenario: Retry progress is dismissed while a response is still pending
- **GIVEN** a generic error is queued behind a failed Update
- **WHEN** the person clicks Retry and dismisses its progress dialog while the start response or job-status read is still pending
- **THEN** the queued error opens without waiting, and a late response neither reopens progress nor cancels or duplicates the Update

#### Scenario: An Update begins after desktop setup
- **WHEN** installing a desktop prerequisite closes its own progress and the person confirms Update in the ready checklist
- **THEN** fresh Update progress opens, and a failure offers the shared error notice with Retry unless the person dismisses progress

#### Scenario: An Update fails only for a workspace kept on its branch
- **WHEN** an Update result is failed only because the workspace was kept on its branch, as a panel from before this behavior reports it
- **THEN** Update needs attention offers Close, and Restart when updated code waits to load, but no Retry

### Requirement: Run settings receipt refresh survives an older failed read

A receipt refresh notification received during an older passive read SHALL remain pending if that read fails. The next fresh read SHALL use the normal revision checks and the action's existing bounded wait; the panel SHALL NOT replay an action.

#### Scenario: An older passive read fails after a receipt notification
- **GIVEN** a page has acknowledged Run settings and is passively reading them again
- **WHEN** a receipt refresh is announced and the older read fails
- **THEN** the panel starts a fresh read and a workflow action uses the refreshed receipt if that read finishes within its existing wait

### Requirement: Settings shows the Reset kept report

After Reset Run settings succeeds, Settings SHALL show each kept path with its reason from the Reset response. A failed read of the refreshed settings SHALL NOT replace or truncate that report.

#### Scenario: Reset removes a foreign slot but leaves two unreadable documents
- **WHEN** a confirmed Reset removes a foreign active slot and the response reports two unreadable documents kept
- **THEN** Settings names both paths and their respective reasons, even if the following read reports just one unreadable document

### Requirement: Panel serves browser code written in TypeScript and JSX

The panel server SHALL serve `.ts` and `.tsx` files under its UI folder as JavaScript transformed on each request without a build step, reuse the result while the file's modification time and size stay the same, and answer a file that cannot be transformed with an error that names the file and the cause.

#### Scenario: A component file is requested

- **WHEN** the browser requests a `.tsx` file under the UI folder
- **THEN** the response is JavaScript whose imports of `react` and `react/jsx-runtime` resolve through the import map to one shared React

#### Scenario: A file is edited

- **WHEN** a served `.tsx` file changes and is requested again
- **THEN** the response reflects the new content

#### Scenario: A file cannot be transformed

- **WHEN** a `.ts` or `.tsx` file has a syntax error
- **THEN** the response is an error naming the file rather than an empty or stale module

#### Scenario: A path leaves the UI folder

- **WHEN** a request for a `.tsx` path resolves outside the UI folder
- **THEN** the server refuses it

### Requirement: Panel serves React from its own vendor route

The panel server SHALL serve React, its JSX runtime, React DOM and the DOM client entry as ES modules from `/vendor/`, bundled once from the installed packages, and the panel page SHALL declare them in an import map. Dev reload, Update, dev snapshots and the freshness check SHALL treat TypeScript and JSX files like other UI files.

#### Scenario: Two modules import React

- **WHEN** two component files import `react`
- **THEN** both receive the same module instance, so hooks and context work across them

### Requirement: Design-system enhancers leave React-owned subtrees alone

Every design-system enhancer that rewrites existing markup SHALL skip a subtree marked `data-react-root`, except inside an element marked `data-react-island`, where it applies as on any other part of the page.

#### Scenario: A React-drawn control is enhanced elsewhere

- **WHEN** a select, number field, icon, help text or title lies inside a React root
- **THEN** the enhancers do not wrap, replace or move its nodes

#### Scenario: An imperative island inside a root

- **WHEN** plain DOM code fills an island inside a React root
- **THEN** the enhancers treat the island's content as they treat the rest of the page

### Requirement: React building blocks draw the design system's markup

The panel's React building blocks SHALL draw the design system's finished markup, classes and data attributes, so a page looks and behaves the same whichever side draws it. The shared blocks live in `ui/design-system/components/` and take their variant, size and tone from typed unions.

#### Scenario: A block replaces enhanced markup

- **WHEN** a React block draws a select, number field, switch, range or tab strip
- **THEN** its markup matches what the enhancer would have produced for the same control

#### Scenario: Some areas still draw their own markup

- **WHEN** a later part has not yet moved an area
- **THEN** the plugin settings toggle and the More button, header rates, ask dialog and icon studio icons keep their own markup

#### Scenario: A primitive keeps the panel's DOM contract

- **WHEN** a React area draws a switch, badge, icon button or number slider
- **THEN** its DOM ids, classes and data attributes are those the stylesheet and the panel's scripts already use

### Requirement: A React tab strip can opt into tab reordering

A tab strip inside a React root and marked `data-react-enhance` SHALL be enhanced by `installTabs`, which sets `draggable` on its tabs, moves them when a person reorders them and fires `xrb-tabs-reordered`. The design-system `Tabs` component SHALL put the saved order back when a redraw adds or removes a tab, and a page whose sections follow the order SHALL redraw on that event.

#### Scenario: A person reorders React-drawn tabs

- **WHEN** a person drags a tab of a strip marked `data-react-enhance` to a new place
- **THEN** the strip fires `xrb-tabs-reordered` and the tabs, and any sections that follow them, stay in the saved order

### Requirement: Settings sections come from a registry

The app's lower Runtime card SHALL be drawn from a registry of sections, each with a stable key, a title, a rule for when the active Run platform shows it and a component. Tabs, saved drag order, attention dots, collapse and panels SHALL follow the registry, and the Application card SHALL follow the Runtime card as a card of its own. A Run declaration switch placed in `render` SHALL show in the Render section, and with General's switches where the active platform shows no Render section.

#### Scenario: Existing markup stays

- **WHEN** a section is drawn by the registry
- **THEN** its DOM ids, classes and data attributes are those it had before

#### Scenario: A section is registered

- **WHEN** a section is registered and its rule shows it for the active platform
- **THEN** its tab and its panel appear, in the saved order

#### Scenario: Tab order and selection are kept

- **WHEN** a person drags a tab or selects one and the card is drawn again
- **THEN** the saved order and the remembered tab still apply

#### Scenario: A section needs attention

- **WHEN** a section reports that it needs attention
- **THEN** its tab shows the attention dot without a redraw of the others

#### Scenario: A switch placed in Render

- **WHEN** the active platform is Desktop
- **THEN** Render shows Sync render with tracking in its FPS section after its dropdowns, beside Render, fps; Tracking, fps; and Rate step, fps, and General does not show them

### Requirement: Settings keep focus through a redraw

A redraw of the app's Settings and App cards SHALL put keyboard focus back on the control that had it when the cards show the same app and platform, with a text field's caret or selection. A number field SHALL get its value selected. Focus SHALL NOT move to a control of another app or platform.

#### Scenario: Field focused while the panel loads
- **GIVEN** a person clicked into an App text field while the panel's startup reads are still running
- **WHEN** the startup plugin read redraws the cards
- **THEN** the field keeps focus and its caret, and the keys typed next land in it

#### Scenario: Number field focused before a redraw
- **GIVEN** a person focused an App number field and selected its value
- **WHEN** the cards are redrawn before they type
- **THEN** the field keeps focus with its value selected, and a typed digit replaces the value

#### Scenario: Redraw for another app or platform
- **WHEN** the cards are redrawn for another app or another platform while one of their fields has focus
- **THEN** focus does not move to the field of the same name in the new cards

### Requirement: Application folds to its own tabs

The Application card SHALL fold with its own chevron: collapsed, its sections are reorderable tabs in its header and one shows at a time; expanded, they stack under their headings. Application SHALL start expanded and SHALL remember its own tab, collapse and tab order apart from Runtime's. Both cards SHALL use the same brief tab reveal on collapse and show their tabs immediately with reduced motion.

#### Scenario: Fold Application
- **WHEN** the person collapses Application, selects its Sound tab and reloads
- **THEN** Application shows its sections as tabs with Sound selected, and Runtime keeps its own collapse, tab and order

#### Scenario: Reorder Application tabs
- **WHEN** the person drags an Application tab to a new place
- **THEN** Application keeps that order after a reload and Runtime's tab order is unchanged

#### Scenario: Collapse Application with multiple sections
- **WHEN** the person collapses the expanded Application card
- **THEN** the leading label stays still and the remaining tabs reveal from left to right, as in Runtime

#### Scenario: Collapse either settings card with reduced motion
- **WHEN** the person collapses Runtime or Application with reduced motion enabled
- **THEN** its full tab row appears immediately

### Requirement: Restarts are quiet

No panel restart path (manual Restart from More, the Restart needed prompt, Rebuild's restart when idle, Update activation, a followed preparation, or the reloaded page's handoff) SHALL open a modal. While the panel is away for a restart, one status-bar label reading `Restarting` SHALL appear at the bar's right end, and the page SHALL stay visible, scrollable and readable. A restart that would stop a started app SHALL still ask first.

#### Scenario: Restart shows a label, not a dialog
- **WHEN** the user restarts the panel
- **THEN** no dialog opens, the label shows, and the page swaps once the new panel is ready and the label clears without an inline Restart badge
- **AND** the label uses the console labels’ text size, with a square spinner sized to one em

#### Scenario: Reloading takes the maintenance item's place
- **GIVEN** the status bar shows Update with its dot and label
- **WHEN** the panel restarts and the bar shows Restarting instead
- **THEN** the spinner is on the dot's centre line and the Restarting text ends where the Update label did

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

### Requirement: The app's workflow card is drawn by React components

The control panel SHALL draw the app's workflow card, the Run, Publish and Build tabs with their platform field, Run options, package and publication fields, primary action, Builds list and Live list, from React components that read one plain model the page builds from its state. The card SHALL keep the DOM ids, classes and data attributes it had as HTML strings, and Run, Publish and Build SHALL start with exactly what the page shows.

#### Scenario: Existing markup stays

- **WHEN** the card is drawn for the Run, Publish or Build tab
- **THEN** its tabs, fields, action row and lists carry the ids, classes and data attributes they carried before

#### Scenario: A tab starts with what the page shows

- **WHEN** a person presses Build or Publish
- **THEN** the action uses the field values and platform the page shows at that moment

### Requirement: A redraw keeps what a person is doing in the card

A redraw of the workflow card that does not come from a change of the panel's saved state SHALL update the card where it stands: the focused control keeps focus, and a value typed into a field and not yet saved stays. A redraw that comes from the panel's state SHALL make the form controls again so they show the saved values.

#### Scenario: A background refresh while typing

- **WHEN** a person has typed a package title and a background refresh redraws the card
- **THEN** the field keeps its focus and the typed value

#### Scenario: A redraw from the saved state

- **WHEN** the card is redrawn because the project's saved state changed
- **THEN** the fields show the saved values

### Requirement: Publish and Build lock while an app runs

The workflow card SHALL show the content of Publish and Build disabled and unreachable while an app runs. A pending component rebuild SHALL NOT lock or replace that content.

#### Scenario: An app is running

- **WHEN** an app runs and the Publish or Build tab is shown
- **THEN** its content stays visible, its fields and actions cannot be used, and its tooltip says to stop the running app

#### Scenario: A rebuild is pending

- **WHEN** components need a rebuild and the Publish or Build tab is shown
- **THEN** the tab shows its fields and actions as otherwise

### Requirement: Page edges on wide windows

On a window wider than the maximum content width, a page SHALL keep its content at that width, centred, and its scrollbar SHALL sit at the window's right edge whether the console drawer is open or closed. With the drawer open, a workspace sidebar SHALL start level with the top of the content column, and its resize handle SHALL stay between the sidebar and the content.

#### Scenario: Wide window with the drawer open
- **WHEN** the Apps page is shown with the drawer open in a window wider than the maximum content width
- **THEN** the content keeps that width, centred, and the page scrollbar sits at the window's right edge

#### Scenario: Sidebar top with the drawer open
- **WHEN** the Apps page is at its top with the drawer open, in a wide or a narrower window
- **THEN** the project sidebar's top is level with the top of the first content card
- **AND** the sidebar resize handle spans the gap between the sidebar and the content

### Requirement: First tabs identify their cards

The General tabs of Runtime and Application SHALL be named Runtime and App, respectively. When either card is expanded, its title SHALL match its first visible ordered section, which SHALL have no duplicate heading. Later sections SHALL keep their headings.

#### Scenario: Folded Runtime
- **WHEN** the Runtime card is folded
- **THEN** its General section tab is named Runtime

#### Scenario: Folded Application
- **WHEN** the Application card is folded
- **THEN** its General section tab is named App

#### Scenario: Expanded first sections
- **WHEN** either card is expanded in its default order
- **THEN** its first section has no General subheading, and the Application card heading reads App

#### Scenario: Application sections reordered
- **WHEN** a person moves an Application section ahead of App and expands the card
- **THEN** the card heading names the first visible section, and the remaining sections follow in tab order with their own headings

#### Scenario: Application changes view
- **WHEN** the person switches Application between its section tabs and expanded heading
- **THEN** the first tab label and the expanded heading keep the same text origin

### Requirement: Warm panel handoff

When the front's loaded files are unchanged, the panel SHALL keep its public loopback port available during a restart and prepare a replacement without opening exclusive services. It SHALL transfer service ownership only after unconfirmed work has finished and the old worker has released its services. A failed preparation SHALL leave the old worker serving and expose the failure. If the front's loaded files changed, Restart SHALL perform a full restart so the front loads them too.

#### Scenario: Idle restart switches workers
- **WHEN** a replacement prepares successfully and the old worker becomes idle
- **THEN** the front drains admitted requests except unfinished host status reads held for replay after Update, the old worker releases services and exits, and the replacement activates from its prepared discovery before held requests resume
- **AND** the existing event stream ends and the page reconnects to the replacement

#### Scenario: Exclusive service cannot close
- **WHEN** an old service reports that it could not close
- **THEN** the prepared replacement does not activate or create a competing service
- **AND** the front keeps its public port and holds requests, and once the old worker has exited it starts a fresh worker that discovers and opens every service itself

#### Scenario: Replacement preparation fails
- **WHEN** replacement discovery fails before ownership transfers
- **THEN** the old worker remains available and the page shows a readable restart failure notice

#### Scenario: Busy app and maintenance work
- **WHEN** Restart is confirmed while an app or other work is active
- **THEN** the panel stops confirmed runtime-file work at its safe write boundary and waits for cleanup before preparing
- **AND** saves already committed remain intact, while confirmed apps and live hand sessions stop at the switch
- **AND** an in-place install or plugin setup without a safe commit boundary continues while the old panel serves, and preparation starts automatically after it finishes successfully

#### Scenario: The old worker still serves during preparation
- **WHEN** a warm restart is pending and the old worker has not locked the transfer
- **THEN** the page keeps its sending controls and treats a preparing old worker's response as restart progress
- **AND** Update, Rebuild and changes to replacement inputs are refused; project settings read on demand can still be saved
- **AND** newly admitted work holds transfer until it ends or a later Restart confirms it from the same page
- **AND** the reload label appears only when the panel begins transferring or the page detects the replacement

#### Scenario: Front code changed
- **WHEN** a loaded front file has changed since the front started
- **THEN** Restart closes the old front and starts a fresh process, using the snapshot wrapper or silent shortcut relaunch
- **AND** an unchanged front retains the warm handoff

#### Scenario: Public loopback authorization
- **WHEN** the front forwards HTTP or a WebSocket upgrade to a worker
- **THEN** the worker checks the public Host and Origin rather than the private listener's port

### Requirement: Plugin setup byte counts keep one line per step

A plugin setup's byte count SHALL be logged once per whole percent, and the job log SHALL keep it as one line of its step that updates in place: the next count of the same step, bytes or items, SHALL replace it. Item counts after an item count, and every other line, SHALL be kept as they came. The job and its open pages SHALL apply the same rule.

#### Scenario: A download reported per chunk
- **WHEN** a setup reports a 53.3 MB download in 64 KiB chunks
- **THEN** core logs one byte count per whole percent, at most 101
- **AND** the setup dialog and the Jobs drawer show one download line that ends as `download: 53.3 MB of 53.3 MB (100%)`

#### Scenario: A package step closed by its item count
- **WHEN** the package step reports polled byte counts and then `packages: 12 of 12 (100%)`
- **THEN** the log keeps one packages line, which reads `packages: 12 of 12 (100%)`

#### Scenario: A self-check names each module
- **WHEN** a self-check reports one item count per module it imports
- **THEN** each module keeps its own line

#### Scenario: Another step or line in between
- **WHEN** a byte count follows a byte count of another step, or any other line
- **THEN** it starts a new line, and the earlier line stays as it was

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

### Requirement: Sidebar list section headings start at the cards' edge

In the Apps, Plugins and Settings left-side lists, each section heading's text SHALL start at the left edge of its section's cards, as the Hands sidebar's layer group headings do. The cards' inner spacing and the gaps between headings and cards SHALL stay unchanged. Renaming an Apps section SHALL keep the name's text where the heading drew it.

#### Scenario: Grouped list headings
- **WHEN** Apps, Plugins or Settings shows a section heading above its cards
- **THEN** the heading's text starts at the left edge of the first card below it

#### Scenario: Renaming an Apps section
- **WHEN** the user double-clicks an Apps section heading to rename it
- **THEN** the name's text in the field starts where the heading's text was, and the field is not cut off by the list

### Requirement: Runtime keeps its label steady when folding

Runtime SHALL align the stacked heading with the leading Runtime tab without changing the saved tab order. On collapse, the tab row SHALL reveal briefly from left to right without moving its labels. With reduced motion, the tab row SHALL appear immediately.

#### Scenario: Collapse Runtime with the default tab order

- **WHEN** the person collapses the expanded Runtime card
- **THEN** the Runtime label stays visible in the same position while the other tabs reveal from left to right

#### Scenario: Collapse Runtime with reduced motion

- **WHEN** the person collapses Runtime with reduced motion enabled
- **THEN** the tabs appear at once

### Requirement: Publish selects the first available publisher

When an app has no saved publisher, Publish SHALL show the first available publisher without saving a change merely by restoring the tab. A saved publisher SHALL take precedence. Opening Publish explicitly, changing its selection, or publishing MAY save the selected destination through the normal save flow.

#### Scenario: Restoring Publish with multiple publishers
- **WHEN** the person restores Publish with available publishers and no saved choice
- **THEN** the first option is selected in the menu without writing settings
- **AND** selecting another publisher explicitly saves it and the saved publisher is selected on reload

### Requirement: Display distinguishes loading from unavailability

The Display dropdown SHALL show a disabled Refreshing state while the selected app's saved choice, screen inventory or plugin-provider inventory is loading, and while a saved display provider is missing only from plugins read during a Rebuild or Update. It SHALL preserve a genuinely unavailable saved choice once loading finishes, without choosing or saving another.

#### Scenario: Display inventory refresh
- **WHEN** the person refreshes the display inventory for an app with a saved display
- **THEN** Display is disabled and reads Refreshing until the inventory arrives, then shows the saved choice

#### Scenario: Provider discovery is delayed
- **WHEN** a connected saved display's provider inventory has not yet arrived
- **THEN** Display remains disabled and reads Refreshing until the inventory settles, then shows the connected display

#### Scenario: Provider missing while plugins rebuild
- **WHEN** plugins rebuild and the saved display provider is missing from the plugin list read meanwhile
- **THEN** Output is disabled and reads Refreshing, and Start does not call the provider not available
- **AND** once the rebuild has ended and the plugins are read again, Output shows the saved provider, or its name followed by (not available) when it is still missing

### Requirement: Status bar uses the page inset

The status bar SHALL use the page's ordinary edge inset, not the centered workspace width. The drawer's content alignment SHALL remain independent.

#### Scenario: Wide Apps window
- **WHEN** the Apps workspace is narrower than its window
- **THEN** both ends of the status bar still use the same inset as the page header

### Requirement: Active Record has no trailing divider

The active Record button SHALL have no right-hand dividing line beside its Recording status. Other transport button dividers SHALL remain unchanged.

#### Scenario: Recording activates
- **WHEN** recording starts and its caption reads Recording
- **THEN** the Record button has no line between it and the caption

### Requirement: Build Embedded aligns with Run Dev server

When Build offers Embedded, its package mode dropdown (Embedded or Published) SHALL align to the right edge of the Platform row, like Run’s Dev server, without changing how the dropdown works.

#### Scenario: An app offers Embedded on Build
- **WHEN** a person opens Build and there is room on the Platform row
- **THEN** the platform choices stay on the left and the package mode dropdown sits on the right, at the same edge as Dev server on Run.

### Requirement: Settings tab cursor reflects interaction

Runtime and Application section tabs SHALL show a pointing cursor outside a drag and a grabbing cursor while the tab is being dragged.

#### Scenario: Hover and drag a settings tab
- **WHEN** the person hovers a settings section tab and then drags it
- **THEN** the cursor is a pointing finger on hover and grabbing during the drag

### Requirement: Live Sync render with tracking for a desktop run

The panel SHALL let a person switch Sync render with tracking and change its steppers in a matching running desktop app using the Runtime controls. The panel SHALL reflect host confirmation, leave saved values and presets unchanged and discard live state at Stop. This SHALL NOT change the performance badge thresholds.

#### Scenario: Compare in the same scene
- **WHEN** a person turns Sync render with tracking off and back on during a desktop run
- **THEN** the same running host confirms the applied state and page limit without a relaunch or settings save

#### Scenario: A run cannot accept a change
- **WHEN** the host is incompatible, the selected run has ended or the command fails
- **THEN** the panel does not claim a successful change or transfer the request to a different run or saved settings

#### Scenario: Stop after an override
- **WHEN** the app stops with a live override different from its launch setting
- **THEN** the switch shows the saved value again and a new run uses that value

#### Scenario: Steppers during a run
- **WHEN** a person sets Render, fps to 45 during a desktop run whose host reports all three stepper values
- **THEN** the same running host confirms 45 fps with the current tracking target and rate step without a relaunch or settings save

#### Scenario: A host without stepper values
- **WHEN** the running host does not report every stepper value
- **THEN** the steppers are disabled with a tooltip saying to stop the app to change them

### Requirement: Standard panel action buttons share a minimum width

Standard labeled buttons in the control panel SHALL use the same minimum width as Cancel in Updating. Their width MAY grow for longer labels. Icon-only controls, explicitly compact controls, navigation, and specialized controls with their own sizing SHALL retain their component geometry. Standard action rows SHALL keep their buttons usable without clipping at narrow sizes.

#### Scenario: An Update fails

- **WHEN** Update needs attention offers Close and Retry
- **THEN** both buttons use the same minimum width as Cancel in Updating, without changing their text or actions

#### Scenario: Standard and compact buttons share a surface

- **WHEN** a panel surface presents standard actions alongside icon-only, compact or specialized controls
- **THEN** the standard actions use the shared minimum and the other controls keep their established sizes

#### Scenario: A narrow recovery footer contains multiple actions

- **WHEN** the Update recovery footer offers Close, Retry and Restart and the buttons cannot fit in one row
- **THEN** the actions remain visible and usable without horizontal clipping

### Requirement: Panel shutdown finishes requests already running

When the panel server closes for Quit, Restart or a test's teardown, it SHALL let changes it already admitted finish before it closes the services they use. It SHALL report closed only after every request handler already running has finished, even when the requesting page has disconnected. Each wait SHALL end at the panel's shutdown limit, after which shutdown continues and the panel log says what did not finish.

#### Scenario: A save outlives its page

- **GIVEN** a Run settings save is running and the page that sent it has disconnected
- **WHEN** the panel server closes
- **THEN** the save is written before the panel closes its services and before close reports the panel closed

#### Scenario: A request does not finish

- **GIVEN** a request is still running when the panel server closes
- **WHEN** the shutdown limit passes before the request finishes
- **THEN** shutdown continues without it and the panel log says that work in progress did not finish

### Requirement: Settings page keeps focus through a redraw

A redraw of the Settings page, such as one a new plugin inventory causes, SHALL put keyboard focus back on the control in the page's content that had it, including the Theme button, with a text field's caret or selection. Focus SHALL NOT move to a control in another Settings module's section.

#### Scenario: Theme chosen before a new plugin inventory
- **GIVEN** a person chose a Theme on the Settings page and keyboard focus is on the Theme button
- **WHEN** a new plugin inventory draws the Settings page again
- **THEN** keyboard focus is on the new Theme button

### Requirement: React Apps shell

The Apps page shell SHALL use React components for its sidebar, header docks, menus and dialogs while preserving existing DOM contracts and user-facing behavior. Imperative extension slots SHALL remain available.

#### Scenario: Project loading fails initially
- **WHEN** the first project list request fails
- **THEN** the sidebar shows the error and a Retry action that reloads the project list

#### Scenario: Project list is available
- **WHEN** the project list loads
- **THEN** the sidebar retains its existing sections, search, archive, reorder and editing interactions

#### Scenario: Extensions mount
- **WHEN** an existing panel extension mounts in its slot
- **THEN** its DOM mount contract remains available

### Requirement: Render has an FPS section

For a Desktop app, Render SHALL show a section headed FPS after its dropdowns: the Sync render with tracking switch, then steppers sharing the column beside it as compact fields, a third each, for Render, fps (20 to 60, default 30), Tracking, fps (20 to 60, default 45) and Rate step, fps (5 to 15, default 15), in that order, each moving by 5. They SHALL be saved with the Desktop Run settings, reach the host config and a package, and be disabled while the switch is off.

#### Scenario: Saved for the next run
- **WHEN** a person sets Render, fps to 45 for an idle desktop app and runs it
- **THEN** it is saved as `general.frameGovernorMinFps` beside `general.frameGovernorTargetHz` and `general.frameGovernorStepFps`, and the run's host config carries `frameGovernorMinFps: 45` in its `plugins.desktop` block

#### Scenario: Switch off
- **WHEN** Sync render with tracking is off
- **THEN** the three steppers are disabled and their tooltip says to turn it on

#### Scenario: Values the steppers cannot hold
- **WHEN** a save, Run preset or live update carries a 47 fps render target, a 65 Hz tracking target, a 7 fps or 20 fps rate step, or a value that is not a number
- **THEN** the panel refuses it and keeps the existing values

#### Scenario: Packaged app
- **WHEN** a desktop app with saved stepper values is built with another display
- **THEN** the packaged host config keeps all three values at its top level

#### Scenario: Labels on one line
- **WHEN** Render shows the FPS row in a 1000 px wide window
- **THEN** each stepper label, Render, fps; Tracking, fps; and Rate step, fps, fits on one line

#### Scenario: The heading
- **WHEN** Render is shown for a desktop app
- **THEN** the section holding Sync render with tracking and its three steppers is headed FPS, and its saved settings keep their names

### Requirement: Apps choose Upscale down to 25% in Render

The Render section of the Runtime card SHALL show an Upscaler section after its other fields and before FPS, holding Resolution (Upscale: Off, 75%, 67%, 50%, 40%, 33%, 25% of each eye's output, default Off) and Type (Upscaler: Linear or FSR1, default FSR1) for non-Headset apps, as per-app choices that are not part of the Low, Medium and High presets. Type SHALL be disabled while Resolution is Off.

#### Scenario: The Upscaler section

- **WHEN** Render is shown for a desktop app
- **THEN** Quality, Ambient Occlusion, Anti-aliasing, Render scale and Eye width come first, then a section headed Upscaler with a divider line above it, as FPS has, holding Resolution and Type, then FPS

#### Scenario: Both fields follow the other Render routes

- **WHEN** Resolution or Type is chosen
- **THEN** it is saved as `rendering.upscale` or `rendering.upscaler` in `app.json`, accepted in `renderingDefaults`, validated, carried as `app-upscale` and `app-upscaler`, stamped as `__APP_RENDERING__`, served by `/api/app-rendering` and stored in a Run preset's render group

#### Scenario: Run changes are temporary

- **WHEN** the user changes either field during a run
- **THEN** only that run changes and nothing is saved
- **AND** Resolution still offers Default for its temporary override

#### Scenario: Upscaler types the app cannot run

- **GIVEN** a running app whose baseline report lists the Upscaler types it runs
- **THEN** a type outside that list is disabled in Type, so an app that runs only Linear disables FSR1

#### Scenario: Upscale round trip

- **WHEN** the user saves Resolution 50% for an idle app and runs it
- **THEN** the run's launch carries `app-upscale=50`

#### Scenario: Shares below half

- **WHEN** the user opens Resolution
- **THEN** it offers Off, 75%, 67%, 50%, 40%, 33% and 25% in that order, and 25% saves as `rendering.upscale` `25`

#### Scenario: Upscaler waits for Upscale

- **WHEN** Resolution is Off
- **THEN** Type shows FSR1 disabled

#### Scenario: A run that does not use Upscale shows no label

- **GIVEN** a running app whose baseline report says Upscale is unused or reports nothing
- **THEN** Render shows Resolution and Type without a label about it

#### Scenario: Invalid values are refused

- **WHEN** a save, live update or Run preset carries an Upscale of 60% or an unknown Upscaler
- **THEN** the panel refuses it and keeps the existing choices

#### Scenario: A saved Linear stays Linear

- **GIVEN** an app whose saved `rendering.upscaler` is `linear`
- **WHEN** it runs, or Type is shown for it
- **THEN** it uses and shows Linear, and choosing FSR1 clears the saved value because FSR1 is the default

#### Scenario: Type has two choices

- **WHEN** Type is opened with Upscale on, before or during a run, and either Linear or FSR1 is selected
- **THEN** the menu contains only Linear and FSR1, with no separate Default option

#### Scenario: Legacy Default reads as FSR1

- **GIVEN** a saved Upscaler Type of `default` in an app manifest or Run settings
- **WHEN** the settings are read
- **THEN** they apply and show FSR1 without a separate Default option

### Requirement: React Plugins and Settings pages

The Plugins page (installed plugin list, plugin detail, switches and configuration fields) and the Settings page (filter sidebar, settings content and Theme) SHALL be drawn by React components that share the sidebar list components of the Apps page, preserving existing DOM ids, classes, data attributes and user-facing behavior. Plugin panel extensions SHALL keep their DOM mount contract and API version.

#### Scenario: Plugins page opens
- **WHEN** the Plugins page opens with installed plugins
- **THEN** the list, sort menu, detail, switches and configuration forms show as before and saving a setting or configuration works as before

#### Scenario: Settings page opens
- **WHEN** the Settings page opens
- **THEN** the filter sidebar, each plugin's settings and Theme show as before and a Theme change applies at once

#### Scenario: Unsaved configuration survives a redraw
- **WHEN** a configuration field is edited and the page is drawn again
- **THEN** the typed value stays and the plugin shows Not saved until saved

#### Scenario: Configuration saves on change
- **WHEN** a configuration field is changed and committed
- **THEN** the plugin saves it at once, showing the saving spinner at the top right of its settings heading, and no Save button is drawn for any configuration group

### Requirement: React status bar and console

The shared status bar, console drawer and rebuild dialog SHALL be drawn with React on every panel page while keeping their DOM ids, classes, data attributes and console API. Contributed console tabs SHALL keep their body, toolbar and strip slots.

#### Scenario: Status bar on any page
- **WHEN** an Apps, Plugins, Settings, Hands, Debug, Calibration or Design page loads
- **THEN** the status bar shows More, the needed maintenance action and the Jobs, Logs and Debug tabs

#### Scenario: Console opens on a tab
- **WHEN** a person selects the Jobs, Logs or Debug tab
- **THEN** the drawer opens on that tab with its filters and clear action, and selecting it again hides the drawer

#### Scenario: Contributed tab
- **WHEN** a panel extension registers a console tab
- **THEN** its tab, body, toolbar and strip slots exist and are removed when it disposes

### Requirement: Modal dialogs stay in front of toasts

A modal dialog and its scrim SHALL always be drawn in front of toasts, whether a toast appeared before the dialog opened or while it was open, so no toast covers a dialog's text or buttons. When the last modal dialog closes, toasts SHALL return in front of the overlay scrollbars and their actions SHALL work.

#### Scenario: Toast while a dialog is open

- **WHEN** a Rebuild needed toast appears while Update needs attention is open
- **THEN** the dialog and its scrim are drawn over the toast, and the toast does not cover Retry

#### Scenario: Dialog opening over a toast

- **WHEN** a modal dialog opens while a toast is showing
- **THEN** the dialog and its scrim are drawn over the toast

#### Scenario: Dialog closes

- **WHEN** the last modal dialog closes while a toast is showing
- **THEN** the toast is drawn in front again and its action works

### Requirement: Publication statuses announced before an Apps page connects

An Apps page SHALL show a publication status that changed after its project list was read, even when the panel announced the change before the page opened its event stream. When the page connects, the panel SHALL announce such a change to it once, and the page SHALL read the project list again. A page whose statuses did not change in between SHALL connect without an extra project list read.

#### Scenario: A status refresh ends before the page connects

- **GIVEN** an Apps page's project list read answered a cached status and started its refresh
- **WHEN** the refresh reads a different status and announces it before the page has opened its event stream
- **THEN** the page shows the refreshed status once its event stream connects, without a reload

#### Scenario: Nothing changed before the page connects

- **GIVEN** no publication status changed between an Apps page's project list read and its event stream connecting
- **WHEN** the page connects
- **THEN** the panel announces no publication status change to it and the page does not read the project list again

### Requirement: Render and Tracking tooltips say what each setting does

The Render, fps and Tracking, fps steppers SHALL each carry a tooltip. Render's SHALL say it is the lowest page frame rate Sync render may cut to, a floor and not a target. Tracking's SHALL say it is the tracking fps below which Sync render acts and that a value above 58 counts as reached at 58 fps. Neither SHALL read as part of one 60 fps budget.

#### Scenario: Render tooltip
- **WHEN** a person hovers Render, fps
- **THEN** the tooltip says Sync render may cut the page frame rate down to it and no lower

#### Scenario: Tracking tooltip
- **WHEN** a person hovers Tracking, fps
- **THEN** the tooltip says Sync render acts only while busy tracking runs below it, and that Render and Tracking do not add up to one 60 fps budget

### Requirement: Apps choose Eye width in Render

Render SHALL show Eye width (Full or Panel) after Render scale for non-Headset apps, listing only those two values and no Default. It SHALL be saved with the app's other Render choices, accepted in Run presets, carried into packaged apps as `app-eye-width`, applied live during a run and stored as an override only while it differs from the value its Quality preset or app gives. The Low, Medium and High presets SHALL set it (Panel, Panel and Full).

#### Scenario: Eye width is saved like the other Render choices

- **WHEN** a person picks Panel while no app runs
- **THEN** the app's Render values hold `eyeWidth: panel`, and picking Full again stores nothing

#### Scenario: Eye width lists no Default

- **GIVEN** Panel is chosen, while no app runs or during a run
- **WHEN** a person opens Eye width
- **THEN** it lists Full and Panel only

#### Scenario: Returning to the preset's value

- **GIVEN** the Low preset is applied and Eye width Full is chosen over its Panel, while no app runs
- **WHEN** a person picks Panel
- **THEN** nothing is saved for Eye width and it follows Low again

#### Scenario: Eye width applies live

- **GIVEN** a running app
- **WHEN** a person picks Panel
- **THEN** that run draws at Panel, nothing is saved, and picking Full returns the run to the app's own value

#### Scenario: A display that squeezes keeps both choices

- **GIVEN** a run that reports a page eye of 3840 pixels shown at 1920, or no run at all
- **WHEN** a person opens Eye width
- **THEN** it offers Full and Panel

#### Scenario: A display that does not squeeze shows one value

- **GIVEN** a run that reports a page eye as wide as the shown eye
- **WHEN** Render is shown
- **THEN** Eye width shows Full and cannot be changed

#### Scenario: Reports and edits are checked

- **WHEN** a run reports an eye width with a missing, zero or extra field, or an edit names a mode other than Full or Panel
- **THEN** the panel refuses it

### Requirement: Quality presets are performance tiers
The Quality presets SHALL apply these complete values: Low sets Eye width Panel, Render scale 75%, Anti-aliasing Off and Ambient Occlusion Off; Medium sets Panel, 100%, MSAA 2x and Half; High sets Full, 100%, MSAA 2x and Full. They SHALL leave Upscale, Upscaler and the FPS section alone, as well as the hand tracking settings.

#### Scenario: Selecting a tier
- **WHEN** the user selects Low in Quality
- **THEN** Eye width, Render scale, Anti-aliasing and Ambient Occlusion show Panel, 75%, Off and Off while Upscale stays as it was

### Requirement: Quality explains its tiers
The Quality tooltip SHALL name each tier's pixel count per frame on a 3840 x 2160 3D display (Low 4.7, Medium 8.3, High 16.6 million). An app saved with a preset SHALL show a one-time notice that the preset's values changed.

#### Scenario: Saved preset notice
- **WHEN** the user first opens an app saved with a preset after the tiers changed
- **THEN** a notice says its Quality values changed and does not return for that app

### Requirement: Presets icons mark Custom values alike

Every presets icon, in the Apps Settings header, on the Hands page and on the Debug page, SHALL mark Custom values (values that match no preset) with the same dot in the theme's accent color.

#### Scenario: Custom values on each page
- **WHEN** the values in use match no preset on the Apps Settings header, the Hands page or the Debug page
- **THEN** that page's presets icon carries a dot in the accent color, the same on all three

### Requirement: The design system defines tiered tokens

`design-system.css` SHALL define every visual value of the control panel as a custom property in primitive, semantic and component tiers. Semantic tokens SHALL be mapped from primitives per light, dark and system theme, and the names used before the tiers SHALL remain as aliases of semantic tokens.

#### Scenario: A theme remaps semantic tokens only

- **WHEN** the dark theme is applied
- **THEN** only semantic tokens differ from the light mapping, every old name resolves to the value it had before, and rules read no palette colour directly

### Requirement: Panel stylesheets use tokens

The panel stylesheets and the shared height transition SHALL use tokens, not literal colours, radii, shadows, z-indexes, durations or font sizes. Rules that name one page's own ids or classes SHALL live in that page's stylesheet; shared chrome such as the panel menu, status bar and console drawer, and components used by several pages, stay in `design-system.css`.

#### Scenario: A literal is added to a panel stylesheet

- **WHEN** a panel stylesheet gains a literal colour, radius, shadow, z-index, duration or font size outside a token definition
- **THEN** the design token test fails and names the file and value

### Requirement: Primitives stay below features

The `ui/design-system/components/` folder SHALL NOT import a store, a feature, a controller or a page module.

#### Scenario: A primitive imports a store
- **WHEN** a file in `ui/design-system/components/` imports a store, feature, controller or page module
- **THEN** the design-system boundary test fails naming the file, line and target

### Requirement: One tab strip draws every React tab bar

The design-system `Tabs` component SHALL draw the workflow card's tabs, the sidebar's Active and Archive tabs and the console's status-bar tabs, with optional icons, counts, status dots, an overflow slot, trailing actions and drag reordering, keeping each bar's ids, classes and data attributes.

#### Scenario: Tabs with counts and icons
- **WHEN** a strip's tabs carry a count or an icon
- **THEN** the tab draws the count in `xrb-tab-count` and the icon in `xrb-tab-icon` beside `xrb-tab-label`, and an icon tab keeps its label as its accessible name

#### Scenario: The console strip keeps its own look
- **WHEN** the status bar draws the Jobs, Logs and Debug tabs
- **THEN** the strip keeps its `xrb-console-tabs` class, its shared saved order and each tab's `activity-<id>-tab` id

### Requirement: Cards, collapsible sections and list rows are shared components

The design-system `Card`, `CardHeading`, `Collapsible` and `Item` components SHALL draw the settings and workflow cards' surface, heading row, folding section and list rows. A fold SHALL be kept in browser storage by one hook, `useStoredFlag` (or `useStoredValue` for a string), built on `readStored` and `writeStored`.

#### Scenario: A section folds
- **WHEN** a person presses the chevron of a Builds or Live section
- **THEN** the section's body hides, `data-collapsed` and `aria-expanded` follow, and the choice is still there after a reload

#### Scenario: A list row
- **WHEN** the workflow card lists a build or the console lists a job
- **THEN** the row is an `Item` with its stripe, title, detail, value, note and body in the shared structure

### Requirement: Layout components compose pages

The design-system folder SHALL offer `Stack`, `Flex`, `Grid`, `Panel`, `Section`, `Header`, `Sidebar`, `Toolbar`, `ScrollArea`, `SplitPane` and `ResizablePanel`, each drawing a class the shared stylesheet lays out. Pages SHALL compose them and keep no layout rules of their own for them: the settings grid's rules live in `design-system.css`.

#### Scenario: A page draws a layout
- **WHEN** the Hands page draws its header, viewer, splitter and side panel
- **THEN** it composes `Header`, `Panel` and `SplitPane`, and keeps the ids and classes its controllers and styles read

### Requirement: One mount helper draws a React root

`createRootMount` in `ui/shared/mount.tsx` SHALL make one React root for a host element, keep it while the same host is shown again, draw before it returns and remove it, with its `data-react-root` mark when asked.

#### Scenario: A view is shown again
- **WHEN** the workflow card, settings card, sidebar recovery, header rates or a page menu is shown again in the same host
- **THEN** its root is kept and only its model changes

### Requirement: Switches and number steppers share a settings column

The panel SHALL lay out switches and number steppers (compact fields) two or three to one column of a settings grid, in equal cells, on every card that has them. Each run of consecutive compact fields SHALL fill as few columns as hold three each, filled evenly. A lone compact field and every dropdown, slider or text field SHALL keep a column of their own, and fields SHALL keep their order.

#### Scenario: Debug
- **WHEN** the person opens Runtime > Debug
- **THEN** Overlay and Close button share the column beside Presets, a half each on one row

#### Scenario: An app's Sound section
- **WHEN** an app's Sound section has Master volume, Sound effects and Ambient sound
- **THEN** Sound effects and Ambient sound share the column beside Master volume, a half each on one row

#### Scenario: Adaptive FPS
- **WHEN** Render shows the FPS section
- **THEN** Render, Tracking and Rate step share the column beside Sync render with tracking, a third each on one row

#### Scenario: Four switches in a row
- **WHEN** a section has four consecutive switches
- **THEN** they fill two columns as two pairs, never three and one alone

#### Scenario: A lone switch
- **WHEN** a switch has a dropdown or another wide field on each side
- **THEN** it keeps a column of its own

#### Scenario: A lone dropdown
- **WHEN** a two-column field grid ends with a dropdown that has no field beside it, such as Debug Tests' App or Desktop Render's Eye width
- **THEN** that dropdown fills one column, as wide as a paired dropdown, and leaves the other column empty

### Requirement: A narrow column wraps its compact fields

A column too narrow for its compact fields SHALL wrap the last onto the next line, as wide as the others, instead of clipping it.

#### Scenario: Three steppers in a narrow column
- **WHEN** the column holding the three FPS steppers is too narrow for three
- **THEN** Render and Tracking stay on one row and Rate step wraps under Render, as wide, with no stepper past the column's edge

### Requirement: Render saves no choice equal to what a field inherits

While no app runs, picking a value for Ambient Occlusion, Anti-aliasing, Render scale, Eye width, Resolution or Type that equals the value the field shows without its saved choice SHALL remove that field's saved choice instead of saving the value. That value SHALL come from the saved Quality preset when one is saved, else from the app's own choice, its `renderingDefaults` or the panel's default.

#### Scenario: Returning a field to the app's value

- **GIVEN** an app whose `renderingDefaults` give Ambient Occlusion Half and whose `app.json` chooses FXAA, with Off saved for both, while no app runs
- **WHEN** a person picks Half for Ambient Occlusion and FXAA for Anti-aliasing
- **THEN** the app's saved Render values hold neither field, and neither list offers Default

#### Scenario: Returning a field to the saved preset's value

- **GIVEN** High is saved with FXAA chosen over its MSAA 2x, while no app runs
- **WHEN** a person picks MSAA 2x
- **THEN** the saved Render values hold only the High preset, and Quality shows High

#### Scenario: Every Render field follows the same rule

- **WHEN** a person picks Render scale, Eye width, Resolution or Type at the value its preset or app gives, while no app runs
- **THEN** nothing is saved for that field

#### Scenario: A value the app does not give is saved

- **GIVEN** an app that gives no Anti-aliasing value while it is not running, with FXAA saved
- **WHEN** a person picks Off
- **THEN** Off is saved, and Default clears it

### Requirement: The status bar shows Exporting while a source export runs

While a source export is queued or running, the status bar SHALL show `Exporting` with a spinner, as it shows
`Rebuilding...` and `Updating...`, whether or not the export's dialog is open, and hide it when the export ends, fails or
is cancelled. It SHALL take no maintenance item's place, and while the export runs it SHALL show instead of the label of a
Rebuild queued behind it.

#### Scenario: The dialog is closed during an export

- **WHEN** a person starts Export ZIP… and closes its progress dialog with its corner X while the job runs
- **THEN** the status bar shows `Exporting` with a spinner until the job ends, and then no label

#### Scenario: A Rebuild waits behind the export

- **GIVEN** a source export is running
- **WHEN** a Rebuild is queued behind it
- **THEN** the status bar shows `Exporting`, and `Rebuilding` once the export ends and the Rebuild runs

### Requirement: Cleanup ledger folder stays private

Only the cleanup ledger SHALL create its folder, always private to the current user. A ledger folder that a completed check finds open to others SHALL be set aside unread and replaced by a new private folder at the next ledger write or retry, and none of its rows SHALL be retried or carried over. A check that could not run, or a link, SHALL stay a refusal.

#### Scenario: Wipe on a home with no ledger folder
- **WHEN** `pnpm panel:dev:clean` completes the one-time test-temp migration on a home with no sandbox result to record
- **THEN** its receipt is written to `<home>/.xrb/state/` and no `.xrb/maintenance` folder is created

#### Scenario: Migration recorded where earlier versions kept the receipt
- **WHEN** a completed receipt exists only at `<home>/.xrb/maintenance/test-temp-migration-v1.json`
- **THEN** the migration reports the pass as already complete and checks no temp folder

#### Scenario: Ledger folder inherited access from a second drive's root
- **GIVEN** `.xrb/maintenance` exists and every signed-in user may modify it
- **WHEN** a cleanup outcome is recorded or pending cleanup is retried
- **THEN** that folder is renamed to `maintenance.not-private-<time>-<id>` unread, a new folder open only to the current user takes its place, no executor runs a row from the old ledger, and the new ledger holds only new outcomes

#### Scenario: The privacy check cannot run
- **WHEN** the check of an existing ledger folder fails without reading it, or the folder is a link
- **THEN** the write or retry is refused with the not-private error and the folder is not moved

#### Scenario: Writers race one recovery
- **WHEN** several writers find the same open ledger folder at once
- **THEN** exactly one set-aside folder results, every writer's outcome is recorded in the new private ledger and no staging folder is left

#### Scenario: Files added to a new folder before it was restricted
- **WHEN** a new ledger folder holds entries once its access list is restricted
- **THEN** it does not become the ledger folder and the write is refused

### Requirement: Composites build on the primitives

The panel's dialogs, progress dialogs, setting fields, menus, search field, empty states and name editor SHALL be drawn by the composites in `ui/design-system/composites/`, which import only their own files, the design-system primitives, React and the shared menu, icon and Autoclose scripts. Composites keep the panel's existing DOM ids, classes and data attributes.

#### Scenario: A composite imports a store
- **WHEN** a file in `ui/design-system/composites/` imports a store, feature, controller or page module
- **THEN** the composites boundary test fails naming the file, line and target

### Requirement: Progress dialogs share one button order and one Autoclose setting

The Rebuild and Update dialog and the job progress dialog SHALL order their buttons Cancel, Retry, Restart, Close and SHALL keep Autoclose on finish in `panel.progressAutoclose`. A value held only under `panel.rebuildAutoclose` SHALL be copied to `panel.progressAutoclose` once and the old key removed; a value already under `panel.progressAutoclose` is kept.

#### Scenario: A person who turned Autoclose on for Rebuild
- **WHEN** only `panel.rebuildAutoclose` is `1` and a progress dialog opens
- **THEN** Autoclose is on, `panel.progressAutoclose` is `1` and `panel.rebuildAutoclose` is gone

### Requirement: A boolean setting is an On/Off switch

A declared boolean setting SHALL draw as a switch that names On and Off, in the plugin settings, the Hands post-processing form and the App and library cards.

#### Scenario: Open a plugin boolean setting
- **WHEN** a plugin declares a boolean setting
- **THEN** the Plugins and Settings pages draw a switch with On and Off, not a bare checkbox

### Requirement: One name editor

The Apps sidebar and `mountNameEditor()` SHALL draw the same name editor, with Apply before Cancel, and `mountNameEditor()` SHALL keep its options and return `{ input, apply, cancel, dispose }`.

#### Scenario: A preset menu renames a preset
- **WHEN** a preset menu mounts a name editor
- **THEN** it draws the shared editor and commits or cancels through its callbacks

### Requirement: A stray error does not end the panel

When panel or plugin code throws an error that nothing catches, or rejects a promise that nothing handles, the panel worker or front SHALL write the error with its stack to the panel log and keep serving. Open pages SHALL keep their session and running jobs SHALL continue. When the worker still exits, the panel log SHALL hold its error output and exit code or signal, and the front SHALL keep its port and start a fresh worker. Quit SHALL end the panel even when a service fails to close.

#### Scenario: Plugin code throws during a package build

- **WHEN** a packager's build throws from a timer callback and leaves a rejected promise unhandled, then finishes
- **THEN** the build ends done, the panel answers from the same instance that started it, and the panel log holds both errors with their stacks

#### Scenario: A stray error inside a package target

- **WHEN** the stray error is raised from a callback the package target started
- **THEN** the log line is written outside the target's file boundary and does not fail the build

#### Scenario: The worker exits

- **WHEN** the panel worker prints to its error output and exits with code 3 during a build while a page is open
- **THEN** the panel log holds the printed line and the front reports `The panel worker exited unexpectedly (3)`
- **AND** requests sent while a fresh worker starts on the same port wait for it and are answered, while the build that worker ran is lost

#### Scenario: A fresh worker fails again

- **WHEN** a worker the front started this way exits within a minute of taking over
- **THEN** the front reports the exit and closes the panel instead of starting another worker

#### Scenario: Quit while a service cannot close

- **WHEN** Quit is confirmed and a plugin service throws while closing
- **THEN** the worker exits and the panel closes

### Requirement: Page reads during a job answer from loaded plugin services

While a job runs, a page read gated on plugin discovery, including the panel extension list, an extension's own reads and its browser files, SHALL answer from the loaded plugin services and extensions without waiting for a running discovery check or re-reading extension declarations. With no job running, such reads SHALL wait for the check as before, and actions needing fresh services SHALL keep their gate.

#### Scenario: A slow check runs during a build
- **GIVEN** a job is running and a plugin discovery check is still in flight
- **WHEN** the page reads the extension list, an extension's state, an extension's browser file or another gated read
- **THEN** each read answers from the loaded services before the check settles
- **AND** the page's own session check reaches the panel and the page does not show Session closed

#### Scenario: Reads with no job running
- **WHEN** no job runs and a plugin discovery check is in flight
- **THEN** an extension read waits for that check and then answers

#### Scenario: An action during a job
- **WHEN** a job runs and an action that needs fresh plugin services is sent while a check is in flight
- **THEN** the action still waits for the check and refuses with retry guidance at the deadline

### Requirement: A run can carry host launch options for that run only

The panel's run call SHALL accept `presentNextRefresh` and `syncRender` booleans and pass them to the host as `--present-next-refresh=on|off` and `--frame-governor=on|off` for that run. A run that names neither SHALL pass neither, so the host keeps its default present path and the saved setting. A value that is not a boolean SHALL be refused, and no saved setting SHALL change.

#### Scenario: Sync off and the option on for one run
- **WHEN** a run is requested with `syncRender` false and `presentNextRefresh` true
- **THEN** the host starts with `--frame-governor=off` and `--present-next-refresh=on`, and the app's saved Sync render with tracking setting is unchanged

#### Scenario: Sync off and the option off for one run
- **WHEN** a run is requested with `syncRender` false and `presentNextRefresh` false
- **THEN** the host starts with `--frame-governor=off` and `--present-next-refresh=off`, so it keeps the blocking Present for that run

#### Scenario: A run that names neither
- **WHEN** a run is requested without `presentNextRefresh` or `syncRender`
- **THEN** the host starts with neither option

#### Scenario: A value that is not a boolean
- **WHEN** a run is requested with `presentNextRefresh` set to a string
- **THEN** the call is refused with a message naming the field

### Requirement: Update merges the fetched default into the workspace branch

Update SHALL bring the fetched default into the workspace's current branch. A branch with no commits of its own SHALL fast-forward. A branch whose commits a merged pull request already carries SHALL move to the fetched commit. Any other branch with its own commits SHALL receive a merge commit (first parent HEAD, second the fetched commit) built by `git merge-tree --write-tree` and advanced through the recoverable checkout.

#### Scenario: Branch behind only
- **WHEN** the workspace branch has uncommitted work and no commits outside the fetched default
- **THEN** the branch moves to the fetched commit, keeps its name and tracking, and the work stays

#### Scenario: Checkpoint commits and uncommitted work
- **WHEN** the branch has its own commits plus staged, unstaged and untracked work and the default gained commits
- **THEN** when no merged pull request carries those commits the branch gets a merge commit whose first parent is HEAD and second the fetched commit, and every piece of local work is unchanged

#### Scenario: Committed merge conflicts
- **WHEN** merging the fetched default into the branch conflicts
- **THEN** HEAD, the index and the working files are unchanged, core updates as usual, Logs and the Update item's tooltip name the conflicting files and the advice that fits (merge, save or undo an unsaved line, or resolve a local commit), and no modal or toast opens; a conflict in the core instead fails Update naming the files

### Requirement: Update never discards work on a workspace branch

Update SHALL NOT stash, reset, rebase, switch or retrack a workspace branch it merges into, and uncommitted, staged and untracked work SHALL survive. A clean branch fully inside the fetched default SHALL still return to the default branch.

#### Scenario: Clean branch inside the default
- **WHEN** the workspace branch is clean and every commit on it is already in the fetched default
- **THEN** Update returns the workspace to the default branch as before

### Requirement: Project files follow incoming changes

During Update, on the default branch and on a live branch, tracked files under `projects/` that the person has not changed SHALL take incoming changes. A file both sides changed SHALL be merged into the working copy with `git merge-file` and kept only when the merge is clean; a same-line clash SHALL hold the workspace like a commit conflict. Untracked projects, deliberate deletions, staged project edits and workspace settings SHALL stay protected.

#### Scenario: Project edited on other lines
- **WHEN** the person edited a tracked project file uncommitted and incoming changes other lines of it
- **THEN** the working copy contains both changes and the edit still shows as uncommitted

#### Scenario: Workspace settings stay protected
- **WHEN** incoming changes touch `xrb-plugins.json`, `xrb-panel.json`, `config/` or the generated `pnpm-lock.yaml`
- **THEN** the local versions stay and Update names them as kept

#### Scenario: Untracked project collides with an incoming one
- **WHEN** an untracked project path matches an incoming project file
- **THEN** the person's file stays and Update names it as kept

### Requirement: Edits outside projects merge with incoming changes

On a workspace branch other than the default, a tracked file outside protected user data that the person edited and incoming also changed SHALL be merged into the working copy with `git merge-file`, kept only when clean. A staged edit SHALL also be merged in the index, so committing it keeps the incoming lines. On the default branch only `projects/` files are planned, and only when Update fast-forwards; other overlaps keep the checkout's refusal.

#### Scenario: Staged edit on other lines
- **WHEN** the person staged an edit to a tracked plugin file and incoming changes other lines of it
- **THEN** the index and the working copy hold both changes, and committing the staged change keeps the incoming lines

#### Scenario: Edit on other lines
- **WHEN** the person edited a tracked plugin file uncommitted and incoming changes other lines of it
- **THEN** the working copy contains both changes, the edit still shows as uncommitted and the Update succeeds

### Requirement: Unmergeable edits hold the workspace

On a workspace branch other than the default, outside `projects/`, a same-line clash, an untracked or ignored file at an incoming path, a deleted file that incoming changes or an edited file whose type incoming changes SHALL hold the workspace like a commit conflict, naming the files, instead of failing the Update.

#### Scenario: Same-line clash, untracked collision or deletion
- **WHEN** the edit clashes on the same lines, or an untracked file sits at an incoming path, or the person deleted a file incoming changes
- **THEN** HEAD, the index and every working file stay as they were, core updates as usual and Logs and the Update tooltip name the files

### Requirement: Owed merges are redone

Merges owed to the working copy SHALL be written before the checkout's recovery journal is retired, so a failed or interrupted write is redone by the next Update, even after the person committed.

#### Scenario: Merge write fails
- **WHEN** writing a merged file fails after the branch moved and the person then commits another file
- **THEN** the next Update finishes the merge, keeps both edits and leaves no recovery journal

#### Scenario: Default branch with unpushed commits
- **WHEN** the default branch has unpushed commits and an uncommitted project edit next to them
- **THEN** Update does not hold the workspace

### Requirement: Update names the merge

A workspace moved by a merge SHALL be named in the Update result, and no "Workspace stayed on its branch" notice SHALL appear for it. A moved workspace SHALL run the usual LFS, dependency and native rebuild steps and the panel SHALL restart by itself.

#### Scenario: Quiet success
- **WHEN** an Update merges the default into a workspace branch with uncommitted work
- **THEN** the result names the merge, the panel restarts by itself and no branch notice, toast or attention dialog appears

### Requirement: Cleanup ledger folder is private on a second drive

The cleanup ledger folder SHALL be created private to the current user wherever the selected home lives, including below the root of a second NTFS drive whose access list lets users modify but not take ownership. Restricting a new private folder SHALL NOT rewrite an owner that is already the current user.

#### Scenario: Home on a second NTFS drive

- **WHEN** staging recovery records kept folders under a home whose drive root lets users only modify
- **THEN** the ledger folder is created owned by and open only to the current user, and the outcomes are recorded without a warning

### Requirement: Advanced runtime settings fold within their section

A plugin's runtime setting MAY set `advanced: true`. Its settings card on the Plugins and Settings pages SHALL draw such settings in a collapsed Advanced disclosure at the end of their own section, after that section's other fields and with no divider line above it, with their fields in the card's columns once opened. A change to a folded field SHALL save at once like any other runtime setting.

#### Scenario: A tracker folds two fields
- **WHEN** a plugin marks its calibration path and interaction area advanced and declares them among its Tracking fields, before its Cameras section
- **THEN** its card shows Tracking's other fields, then a closed Advanced disclosure holding the two fields with no divider line above it, then the Cameras heading, with no Advanced heading

#### Scenario: A folded field is changed
- **WHEN** a person opens Advanced and changes the calibration path
- **THEN** the plugin's runtime settings store the new path, as they would for an unfolded field

### Requirement: A manifest list folds runtime settings under Advanced

A plugin manifest MAY carry a top-level `advancedSettings` list of its runtime setting keys. Each listed setting SHALL fold under the collapsed Advanced at the end of its own section exactly as a runtime setting with `advanced: true` does, and the per-setting flag SHALL keep working. A list that is not distinct keys, or names a key that is not one of the plugin's runtime settings, SHALL refuse the manifest.

#### Scenario: A listed field folds beside a flagged one
- **WHEN** a plugin lists its calibration path in `advancedSettings`, flags its interaction area `advanced: true`, and declares both among its Tracking fields before its Cameras section
- **THEN** its card shows Tracking's other fields, then one closed Advanced disclosure holding both fields, then the Cameras heading

#### Scenario: A list names a panel setting
- **WHEN** a plugin's `advancedSettings` names one of its panel settings, or a key it does not declare
- **THEN** reading its manifest fails with an error naming that key

### Requirement: The Hands page reuses the shared parts

The Hands page SHALL draw its swatches, Retry and Use saved blocks, number rows with sliders, switches and tab strips with the shared `Swatch`, `Recovery`, `NumberSlider`, `Switch` and `Tabs`, and a layer picker or editor SHALL be the same component in the Hands page and the Apps Hands dialog.

#### Scenario: A failed save on the Hands page

- **WHEN** an adjustment fails to save
- **THEN** the Retry block is the shared `Recovery`, with Use saved shown only after a conflict

### Requirement: Status bar tab checkboxes

Each console tab's checkbox in More SHALL show or hide that tab in the status bar on every page, in the bar's tab order. Every tab, a newly contributed one too, SHALL start shown, and the choice SHALL be kept in this browser across reloads. A hidden tab SHALL keep its place in the saved tab order. Hiding the tab the open drawer shows SHALL close the drawer.

#### Scenario: Hiding a tab
- **WHEN** the person opens More and unticks Debug
- **THEN** Debug leaves the status bar while More stays open with Debug unticked
- **AND** after a reload, or on another page, Debug is still hidden and unticked

#### Scenario: Showing it again
- **GIVEN** the person dragged Jobs after Debug and then hid Debug
- **WHEN** they tick Debug again
- **THEN** the bar reads Logs, Debug, Jobs

#### Scenario: A newly contributed tab
- **WHEN** Recordings is contributed for the first time
- **THEN** it shows in the bar and its checkbox in More is ticked

#### Scenario: Hiding the open tab
- **WHEN** the drawer shows Logs and the person unticks Logs
- **THEN** the drawer closes; hiding a tab the drawer does not show leaves it open on its view

#### Scenario: Keyboard with the current tab hidden
- **WHEN** the console's current tab is hidden
- **THEN** the first shown tab is the status-bar tablist's one tab stop

### Requirement: Headset controller sections use the block's Run presets menu

When Headset Controllers apply, the first Settings block SHALL contain their mappings and no controller schema selector. Their bindings SHALL be Headset Run values, chosen with the block's one Run presets menu, with the established run lock. Binding edits and Run presets SHALL NOT change a controller schema or an app's own mapping.

#### Scenario: Headset app
- **WHEN** an app selects Headset and Controllers
- **THEN** the controller subgroup shows, and it disappears when Controllers or the platform no longer applies

#### Scenario: One preset menu for the block
- **WHEN** the person opens the Controllers tab of a Headset app
- **THEN** the Settings header shows only the Headset Run presets menu, and the controller subgroup has no preset menu

#### Scenario: Other preset menus unchanged
- **WHEN** standalone Hands presets are opened
- **THEN** their Custom, Save preset and Reset to defaults behavior remains independent of controller bindings

### Requirement: Product-menu sections switch in place

Apps, Plugins and Settings SHALL be one document. A plain click on one of their product-menu links from another of the three SHALL show that section without a page load or the full-page Loading card, set the address to the link's address with `history.pushState`, and keep the menu label, page title and tab icon those of the section. Back and Forward SHALL show the section the address names. A click with a modifier key, or a non-primary button, SHALL remain a normal link.

#### Scenario: Plain click between sections
- **WHEN** the person opens Settings from the product menu while Apps is shown
- **THEN** Settings shows with the address `/settings/`, the menu label and title read Settings, and the browser makes no document request

#### Scenario: Back and Forward
- **WHEN** the person goes Back after switching from Plugins to Settings
- **THEN** Plugins shows again with the address `/plugins/`

#### Scenario: Modified click
- **WHEN** the person Ctrl-clicks, Shift-clicks or middle-clicks a section link
- **THEN** the panel does not intercept it and the browser opens it as it does any link

### Requirement: Panel browser files are cached by revision

The panel SHALL serve its browser files under `/rev/<revision>/` with immutable caching, where the revision fingerprints the served files, and its documents SHALL name that path. HTML documents and `/api` routes SHALL stay `no-store`. A path of any other revision SHALL answer not found, never the current files.

#### Scenario: Section switch reuses files

- **WHEN** a person switches between panel sections and no served file changed
- **THEN** each page names the same revision path and the browser reuses its files without requests

#### Scenario: An edit is served at once

- **WHEN** a served file is edited, rebuilt or updated
- **THEN** the next document names a new revision path, the new bytes are served under it, and the previous revision path answers not found

### Requirement: Secondary tabs switch the views of one section

The design system SHALL offer secondary tabs for a few views of one section, such as Left and Right: ARIA tabs drawn like the status bar's console tabs, with muted labels, the chosen one on a subtle filled pill, a soft fill on hover and keyboard focus, and no underline. Their order SHALL be the owner's and never dragged. Arrow keys SHALL choose the next or previous tab, and Home and End the first or last. The design gallery SHALL show them.

#### Scenario: Choose a secondary tab
- **WHEN** the person clicks a secondary tab or moves to it with an arrow key
- **THEN** that tab is selected on the filled pill with the primary text colour, the others are muted, and no underline shows

#### Scenario: Secondary tabs keep their order
- **WHEN** the person drags a secondary tab
- **THEN** the tabs keep the order their owner gave

### Requirement: A section rename the panel cannot make says why

A section rename SHALL rename the section's folder. When another program keeps a file in that folder open after the brief held-rename retry, the panel SHALL refuse the rename with a notice naming the cause and what to close, leave the folder and saved layout unchanged, and show the section under its old name.

#### Scenario: A section folder in use

- **WHEN** a person renames a section while a terminal, editor or dev server keeps a file inside its folder open
- **THEN** the section keeps its old name and folder, no error dialog opens, and a Not saved notice says another program is using the section folder and to close it

### Requirement: Core apps take the identity their site serves them under

Once per workspace, the panel SHALL give the embedded Launcher (the destination's root route) and UI Kit (route `ui-kit`) the publication identity that a configured destination's inventory already records for that route, replacing an ID the Publish tab minted earlier and keeping the selected publisher. The panel SHALL NOT adopt again after that, and SHALL change nothing when the destination is unreachable or does not serve the route.

#### Scenario: Both core apps are live

- **WHEN** the production site serves Launcher at its root and UI Kit at `ui-kit`, and the panel starts
- **THEN** each app's Publish tab shows the production publisher with its live version

### Requirement: A publisher chosen during the first save keeps the app's ID

A publication edit made while the app's first publication save is running SHALL be written with the pending publication's ID and SHALL NOT be refused as an invalid publication ID.

#### Scenario: Publisher picked at once

- **WHEN** a person opens Publish on an app with no publication and picks another publisher before the first save ends
- **THEN** the second save carries the same ID and the choice is kept

### Requirement: Not-live reason names a package association difference

When a published app is not live because the site's `assetlinks.json` differs from the workspace's package associations, its reason SHALL say so instead of reporting a version difference.

#### Scenario: Associations missing

- **WHEN** the site serves a package association the workspace does not hold
- **THEN** the status reason names `assetlinks.json` and does not say a different version is served

### Requirement: Design is a component library

`/design` SHALL be one component library of 80 pages with a sidebar tab per section: Components (Tokens, Actions, Forms, Navigation, Overlays, Feedback, Layout, Data) and Samples (Modals, Settings, Apps, Hands, Shell). Page names SHALL be one or two words, and no file, label or heading SHALL contain the word "React". Rows SHALL be compact, show the name only and start at their group heading's left edge. Every page SHALL be one file registered in one list that the sidebar and the tests read.

#### Scenario: Names only
- **WHEN** the sidebar is displayed
- **THEN** its Components and Samples tabs each list only their own pages under their groups, the tokens first under Components, with names of one or two words and no tag

#### Scenario: Rows line up with their heading
- **WHEN** a group of pages is displayed
- **THEN** each row's name starts at the same left edge as the group's heading, with no indentation

### Requirement: A library page shows one component and is addressed by its id

Each library page SHALL show its name, a one-line description and where it is used, and SHALL NOT repeat its group above its name. Its variants and its Usage example SHALL be drawn by the component itself. A page SHALL be addressed as `/design?page=<id>` and open on its section's tab, and an old `/design?case=<case>` link SHALL open the nearest page.

#### Scenario: Open a page
- **WHEN** the person opens `/design?page=tabs`
- **THEN** the Tabs page is shown on the Components tab, selected in the sidebar, starting at its name, with a tile for each tab variant

#### Scenario: Old case link
- **WHEN** the person opens `/design?case=dialogs&state=progress`
- **THEN** the Job progress page is shown

### Requirement: The library search is the Apps search bar

The library sidebar's search SHALL behave as the Apps search: a search button at the end of the tab row opens the field in place of the tabs, the close button or Escape closes it, and Enter opens the first match and closes it. While a query is set, the sidebar SHALL list only the matching pages of every section under their groups, and say so when none match.

#### Scenario: Search and open
- **WHEN** the person opens the search, types `slider` and presses Enter
- **THEN** the Slider page opens on the Components tab and the search closes

#### Scenario: Search across sections
- **WHEN** the person types `dialog`
- **THEN** the sidebar lists Dialog and Progress dialog under Overlays, and Ask dialog and Error dialog under Modals

### Requirement: The library draws mocked blocks in isolated frames

A block that needs mocked requests, such as the dependency checklist, setup views and workflow card, SHALL be drawn from a fixture document under a content security policy that blocks real API requests, so no tile installs, builds or sends anything.

#### Scenario: A fixture attempts a request
- **WHEN** a fixture document tries to reach `/api/host/setup`
- **THEN** the request is blocked and the panel's server receives none

### Requirement: Product menu loads the other sections out of sight

While the product menu is open, or when one of its items is hovered or focused, the panel SHALL ask the browser to prerender the sections a click would open (Apps, Hands, Cameras and Debug, other than the page in view and sections it switches to in place) with a speculation rule, at most four pages, so a click shows a page that is already drawn. The rule SHALL stay a short time after the menu closes and then be removed.

#### Scenario: Menu opened on Apps
- **WHEN** the product menu opens on Apps
- **THEN** the browser loads Hands, Cameras and Debug out of sight, never Apps itself, and a click on Hands shows the already drawn page without the Loading card

### Requirement: A page loaded out of sight holds its side effects until shown

A panel page the browser loads out of sight SHALL send no write, start no repeating timer or poll, open no event stream (page or console), call no Hands session route and stop no Debug session before it is shown. It MAY make plain reads so that it is drawn when shown. Once shown it SHALL work as an ordinary page: it opens its streams, starts its polls and session routes, and reads again what changed meanwhile.

#### Scenario: Hands page loaded out of sight
- **WHEN** the Hands page is loaded out of sight and stays hidden for several seconds
- **THEN** it makes no write, opens no event stream, makes no Hands session request and does not repeat its Hands read

#### Scenario: Hands page shown
- **WHEN** the person clicks the Hands item and the hidden page is shown
- **THEN** the page is shown drawn without a Loading card, opens its event stream, registers with the Hands session routes and reads Hands again

#### Scenario: Hidden Debug page discarded
- **WHEN** the browser discards a hidden Debug page whose session read said the Debug session was owned
- **THEN** that page does not stop the Debug session

### Requirement: Sections loaded ahead stay current and fall back

A write finished in the page in view SHALL load the pages again, except posts the Hands session and the Cameras capture send continuously and log lines, and pages loaded more than 30 seconds ago SHALL load again when the menu opens. Where the browser cannot prerender, or the tab is hidden, a restart is under way or data saver is on, the panel SHALL add no rule and a click SHALL load the section as an ordinary navigation.

#### Scenario: Write in the page in view
- **WHEN** a write finishes in the page in view while the menu is open
- **THEN** the sections are loaded again, and the Hands page's continuous session status posts do not cause that

#### Scenario: Browser without prerendering
- **WHEN** the browser cannot prerender and the menu opens
- **THEN** no speculation rule is added and a click loads the section normally

### Requirement: The design system draws every repeated pattern with a React component

The panel SHALL draw its toggle pills, segmented choices, filter chips, spinners, alerts, disclosures, rate stats, code blocks and logs with the design system's React components, and a view SHALL NOT keep its own markup copy. A component SHALL keep the ids, classes and data attributes of the markup it replaces.

#### Scenario: Dev server toggle
- **WHEN** the Apps workflow card shows a Dev server toggle
- **THEN** it is the `Toggle` component's compact pill, with its checkbox id, `data-run-param` and busy state unchanged

#### Scenario: Header frame-rate badges
- **WHEN** the header shows the page and hands frame rates
- **THEN** each is a `Stat` with its `data-stat`, tone class, icon, value, unit and tooltip unchanged

#### Scenario: Loading spinners in dialogs
- **WHEN** the Hands adjust, Debug overlay or Icon studio dialog is loading
- **THEN** it shows the `Spinner` with the same class, size and place as before, announced as Loading where it was

#### Scenario: Slider hue and Media stage
- **WHEN** the Design library is opened
- **THEN** Slider offers a hue variant and a Media component draws the stage a camera feed uses, though no panel view draws it

#### Scenario: Library page for each component
- **WHEN** the person opens the Toggle, Segmented, Filter chip, Spinner, Alert, Disclosure, Stat, Code block, Log, Media or Slider page
- **THEN** every variant tile is drawn by the component, and the Slider page includes a Hue tile

### Requirement: App browser builds count as current by their inputs

An app's browser build SHALL count as current by a content fingerprint of its build inputs recorded in its build receipt, not by the saved time of its manifest. The inputs SHALL be the app's files except the build output, node_modules, core copy backups and git-ignored state; the manifest without launch-only fields; and the workspace package files. Run, preview, Build, Publish, export and Rebuild SHALL use this one check.

#### Scenario: Launch-only setting saved
- **WHEN** a person changes a Run setting, switches the Platform tab or builds a package, and nothing else changed since the last build
- **THEN** the app's build stays current and Rebuild is not offered for it

#### Scenario: Same bytes rewritten
- **WHEN** app.json is rewritten with the same content, as a git checkout or stash does
- **THEN** the app's build stays current

#### Scenario: Source edited
- **WHEN** an app file that is not git-ignored changes after the build
- **THEN** the build is out of date, and the Rebuild reason names the file

#### Scenario: Bundled setting changed
- **WHEN** componentLibraries, componentSettings or any manifest field not known to be launch-only changes
- **THEN** the build is out of date, and the Rebuild reason names the setting

#### Scenario: Package files changed
- **WHEN** the app's package.json or the workspace's package.json or pnpm-workspace.yaml changes
- **THEN** the build is out of date

#### Scenario: Receipt from before fingerprints
- **WHEN** a receipt records no fingerprint and its entry and output digest still match
- **THEN** the build counts as current and the receipt is rewritten with the fingerprint, so no app rebuilds only because of the upgrade

#### Scenario: Files cannot be opened for now
- **WHEN** the panel cannot open an app's files for the moment, because it is short of file handles or another program holds them
- **THEN** the build check fails and is made again later, and the app is not reported out of date for those files

### Requirement: Launch-only manifest fields

A manifest field SHALL be left out of an app's build inputs only when the code shows it reaches the app at launch, packaging or publication and never the bundler. A field not known to be launch-only SHALL stay an input.

#### Scenario: Unknown field
- **WHEN** a manifest field is not on the launch-only list
- **THEN** changing it makes the build out of date

### Requirement: App Rebuild installs only what changed

An app's Rebuild SHALL run the package install only when the workspace package graph changed, a core copy was refreshed or an app's local `file:` dependency changed since the last install.

#### Scenario: Source-only rebuild
- **WHEN** Rebuild runs for an app whose package files and local dependencies are unchanged
- **THEN** Rebuild runs the app's build without installing packages

#### Scenario: Local dependency changed
- **WHEN** the files of a `file:` dependency of the app changed since the last install
- **THEN** Rebuild installs packages before building

### Requirement: Native plugin freshness compares content

A native plugin SHALL count as current when the content fingerprint of its sources equals the one its last successful build recorded. A plugin whose last build recorded none SHALL be judged by file times until it is built again.

#### Scenario: Plugin source rewritten with the same bytes
- **WHEN** a plugin source file is saved or checked out again with identical content
- **THEN** the plugin stays current

#### Scenario: Plugin source edited
- **WHEN** a plugin source file's content changes after its build
- **THEN** the plugin is outdated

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

### Requirement: Job events sent before a page connects

A panel page SHALL show each job's lines, stage and state as they stand, even when the job wrote a line, changed stage or ended after the page's jobs read and before its event stream opened or reopened. When the page connects, the panel SHALL send it each job that changed since that read, whole with every line it holds. A page whose jobs did not change in between SHALL get no extra job event.

#### Scenario: A job writes before the page's stream opens

- **GIVEN** an Apps page has read its jobs while a package build runs and shows it in the package dialog
- **WHEN** the build writes a line and enters a new pipeline stage before the page has opened its event stream
- **THEN** once the stream connects the dialog shows the new stage and its log the line, without a reload

#### Scenario: A job ends while the stream reconnects

- **GIVEN** an Apps page's event stream dropped while a package build runs
- **WHEN** the build fails before the page's reconnection reaches the panel
- **THEN** once the stream reconnects the dialog shows the failure and its log the failure's line

#### Scenario: Nothing changed before the page connects

- **GIVEN** no job changed or wrote a line since a page's jobs read
- **WHEN** the page opens its event stream naming that read
- **THEN** the panel sends it no job event on connect

#### Scenario: A page's stream connects before its jobs read answers

- **GIVEN** a package build runs and has written lines
- **WHEN** a page opens its event stream before its jobs read has answered, naming no read
- **THEN** the panel sends it every job on connect, each with the lines the jobs read lists

### Requirement: Library pages render the app's own source

Every library page SHALL render the source the app is built on, never a copy of its markup: a Components page draws the design-system components it documents, and a Samples page draws an app view or modal with the call the app makes and sample data. A part of the design system that app views draw SHALL be a component or a component prop the views and the page share. The pages SHALL be type-checked against what they import.

#### Scenario: Controller map follows the Controllers tab
- **WHEN** the person opens the Controller map page
- **THEN** it shows a headset app's Display card Controllers section with Left and Right tabs and one controller at a time, as Apps does, with no controller header band

#### Scenario: A component changes
- **WHEN** a design-system component's markup or props change
- **THEN** the app views and the library page that use it show the change together, and a page that no longer fits the props fails the type check

### Requirement: Samples show each distinct view once

Samples SHALL hold one page per distinct app view or modal, and a variation of the same view SHALL be a tile of its page, not another page.

#### Scenario: Ask dialog sample
- **WHEN** the person opens the Ask dialog page
- **THEN** each tile shows the dialog opened by the code the app runs for it: the confirmation, danger, typed value, address and message forms of `ask()`, and the console's confirm

### Requirement: The library holds every component and token once

Every component that the design system's component and composite modules export SHALL be imported by the Usage of at least one Components page; a second name for the same component counts with the name it repeats. Every custom property that a `:root` rule of the loaded stylesheets declares SHALL be listed on exactly one Tokens page.

#### Scenario: A new component has no page
- **WHEN** a component is added to the design system's exports without a page whose Usage imports it
- **THEN** the library's browser test fails naming the component

#### Scenario: A new token
- **WHEN** a token is declared in `design-system.css`
- **THEN** it appears on exactly one Tokens page without a page edit

### Requirement: Library frames keep browser storage to themselves

A library fixture document SHALL keep browser storage in that document, starting empty, so a frame neither reads nor changes the tabs, folds and orders the person saved in the panel. Frames SHALL still show the panel's theme.

#### Scenario: A tile picks a tab
- **WHEN** the Controller map page's Right tile selects its Right tab
- **THEN** the panel's saved Controllers hand is unchanged, and the Left tile still shows Left

### Requirement: Notices, menus and setup views are drawn by design-system components

The panel SHALL draw its toasts, context menus, preset menu, page Loading card, Desktop setup checklist, error dialog and controller map with the design system's React components, and the Design library SHALL draw those same components with every state. The scripts that own their timing and state SHALL keep their calls, ids, classes and data attributes.

#### Scenario: A toast is raised
- **WHEN** a script calls `toast()` with a tone, a message and an action
- **THEN** the notice is the `Toast` component with its id, tone, role, action and Dismiss button unchanged, and closing it removes it as before

#### Scenario: A preset menu is opened
- **WHEN** a person opens the Run presets, Hands, Debug or Controllers preset menu
- **THEN** its rows, actions and Save dialog are the preset components, and choosing, renaming, deleting and saving behave as before

#### Scenario: Desktop setup lists its prerequisites
- **WHEN** the Desktop setup checklist opens
- **THEN** the `Dependencies` component draws the steps and one build-tools group with a single Install or Repair button

#### Scenario: Library page for each component
- **WHEN** the person opens the Toast, Context menu, Preset menu, Loading, Dependencies or Controller map page, or the Error dialog page
- **THEN** the page draws the component the panel uses, not a copy of its markup

### Requirement: Served files close when the page leaves

The panel SHALL close a file it serves when the page that asked for it goes away before the file is sent, so a page replaced or closed while it loads does not keep one of the panel's file handles open.

#### Scenario: Page leaves while a file is sent
- **WHEN** a page goes away while the panel is still sending it a large file
- **THEN** the panel closes that file without reading the rest of it

### Requirement: The app card keeps its last known values while plugin services reload

While the panel reloads its plugin services, or a problem leaves them empty, the Apps page SHALL keep its last complete platforms and each app's last complete packaging and publication facts, including after the page reloads and while a Rebuild is pending, and SHALL change them only when a complete answer differs. Only Build and Publish SHALL wait, disabled and saying Refreshing, until the services return.

#### Scenario: Plugin services reload
- **GIVEN** a Station app shows Build with Station, Desktop and Headset, Embedded, its package title and version, and two builds
- **WHEN** the panel reloads its plugin services and announces the change
- **THEN** the card keeps the Publish tab, the three platforms, Embedded, the title, version and both builds, and Build is disabled with the tooltip Refreshing until the services return

#### Scenario: Page reopened during a reload
- **GIVEN** the page has shown the app's card once
- **WHEN** the page is reopened while the plugin services are still absent
- **THEN** it shows the same tabs, platforms, title, version and builds as before

#### Scenario: Update restart while a Rebuild is pending
- **GIVEN** a Station app shows its Build tab while the workspace has a Rebuild pending
- **WHEN** an Update restarts the panel, keeping the page's document or reloading it, and the new panel is still loading its plugin services
- **THEN** the page shows the Run, Publish and Build tabs, Desktop and Station with Station chosen, Embedded, the package title and version and Build in the same places as before the Update

### Requirement: A library page holds its blocks in one card of tabs

Under its description a library page SHALL hold its blocks in one card as tabs: Variants, one tile with a short label for each variant; Tokens, the tables of the tokens the page lists; and Usage, the component's import and smallest use. The card SHALL show one block at a time, open on its first tab and leave out a tab the page has no content for.

#### Scenario: Show how to use it
- **WHEN** the person chooses the Usage tab of a page's card
- **THEN** the card shows the import, the code and the live example in place of the tiles

#### Scenario: A page of tokens
- **WHEN** the person opens the Spacing page
- **THEN** its card has Tokens and Usage tabs, with no Variants tab, and shows the token tables

#### Scenario: A page with variants and tokens
- **WHEN** the person opens the Typography page
- **THEN** its card has Variants, Tokens and Usage tabs and shows the variant tiles

### Requirement: Stale parts rebuild in the background while the panel is idle

The control panel SHALL rebuild stale apps, core, native plugins, components and workspace packages by itself while idle, one background job per piece in preparation order, so finished work is ready at Run, Build or Publish; their own preparation covers the rest. Background jobs SHALL carry a background mark and appear in Jobs and Logs. The panel SHALL check about 2 s after the last watched file change, at panel start, when a job, run or Update ends and after a settings save.

#### Scenario: Idle panel with a stale app
- **WHEN** an app's build inputs change and nothing is running
- **THEN** a job marked as background builds it, and the app reads as current afterwards

#### Scenario: Not idle
- **WHEN** an app, Debug scene or Hands session runs or starts, a person's job runs, an Update is queued or desktop setup runs
- **THEN** no background job starts, and the check runs again when that ends

#### Scenario: Quiet gap
- **WHEN** files change repeatedly within 2 s
- **THEN** one check runs after the last change

### Requirement: Background work never blocks a person

A person's action SHALL NOT be refused or delayed by background work. The panel SHALL cancel a running background job when a person starts a job or sends a non-passive request, and SHALL reschedule the check afterwards; passive requests SHALL leave it running, and Cancel in Jobs SHALL cancel and hold only its own job. A cancelled background job SHALL NOT count as a failure.

#### Scenario: Person acts during a background build
- **WHEN** a person starts a job while a background job runs
- **THEN** the background job is cancelled, the person's job runs, and the keeper checks again afterwards

### Requirement: Background failures wait for new inputs

A failed background job SHALL NOT be retried until a watched input of that piece changes.

#### Scenario: Failed build
- **WHEN** a background build fails and later checks run
- **THEN** no new job starts until a file in that piece's area changes

### Requirement: Background refresh keeps edited core copies

Automatic refresh SHALL replace only core copies without changes of their own. A copy with changes SHALL stay as it is, with one log line saying so.

#### Scenario: Edited copy
- **WHEN** an app's core copy has its own changes and a background rebuild runs
- **THEN** the copy is unchanged and one line names it

### Requirement: Background rebuilds are quiet and switchable

A missing desktop prerequisite SHALL skip the native step in the background without a message. A needed panel restart SHALL use the quiet restart, at most once in two minutes. A setting SHALL turn background rebuilds off, and any node:test process, managed or plain, SHALL default to off; a plain node:test process SHALL NOT read the person's saved setting.

#### Scenario: No desktop toolchain
- **WHEN** the native piece is stale and the build tool is missing
- **THEN** no job and no message appear; a person's own Build still reports it

#### Scenario: Setting off
- **WHEN** the setting is off
- **THEN** no background job starts

#### Scenario: Plain node:test run
- **WHEN** a test file runs under plain `node --test` with the person's saved setting on
- **THEN** no background job starts unless `XRB_BACKGROUND_REBUILD=on` is set

### Requirement: Background jobs add no labels, dialogs or locks

A background job SHALL NOT show Rebuilding in the status bar, replace its items, open a dialog, count as maintenance or busy on the Apps page and project tools, or lock any control. It SHALL appear only in Jobs and Logs. The status bar's Rebuild label and rebuild dialog SHALL keep following the jobs a person started.

#### Scenario: Background build runs
- **WHEN** a background job runs and a person looks at the status bar and the Apps page
- **THEN** the status bar shows its usual items, no dialog opens, and Run, Build and Publish stay available

### Requirement: A piece still stale is not rebuilt in a loop

A piece that is still out of date after its own background job ended successfully SHALL NOT be started again until a watched input of that piece changes after that job. A job that only yielded to a person's action is not held this way.

#### Scenario: Never current after its job
- **WHEN** a background job for a piece finishes and the piece still reads as stale
- **THEN** later checks start no new job for it until a file in its area changes

### Requirement: A busy panel is checked again

A check that finds the panel busy SHALL look again shortly, so work waiting for the panel to be idle starts without a click.

#### Scenario: Busy at the check
- **WHEN** a check finds a plugin discovery or a person's request under way
- **THEN** the check repeats within seconds and starts the work once the panel is idle

### Requirement: A restart a background job needs waits for an idle panel

When a background job changes code the running panel has not loaded, the panel SHALL keep the quiet restart owed until a check finds it idle, then start it once.

#### Scenario: Busy when the job ends
- **WHEN** a person's request or plugin discovery is under way as a background job ends needing a restart
- **THEN** no restart starts yet, and the quiet restart starts at the next check that finds the panel idle

### Requirement: A cancelled background job stays cancelled

A background job a person cancels in Jobs SHALL NOT start again until a watched input of its piece changes. A background job stopped by another action of the person SHALL be tried again at the next check.

#### Scenario: Cancel in Jobs
- **WHEN** a person cancels a background build in Jobs
- **THEN** later checks start no new job for that piece until a file in its area changes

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

### Requirement: A failed background build shows one toast and one status bar item

A real background build failure SHALL remain in Jobs and show one dismissible toast with Open logs per distinct diagnostic until repaired. It SHALL NOT create a status bar item. A background job whose inputs change during preparation SHALL be treated as superseded and retried after changes settle, not shown as a build failure.

#### Scenario: Background build fails
- **WHEN** a background build reports a real failure
- **THEN** a toast gives the short diagnostic and Open logs, and the status bar has no Build failed action

#### Scenario: Retry
- **WHEN** watched inputs change after a failure or a background preparation is superseded by newer inputs
- **THEN** the background keeper checks again after the quiet period, and a repeated identical failure is not announced again until repaired

### Requirement: Run platform settings use admitted revisions

The panel SHALL be able to paint a previously read settings block while switching platforms, but only the active platform's admitted current settings may start a Run, Build or Publish. Stale platform responses SHALL NOT reapply an earlier selection or write its settings into the newly selected platform.

#### Scenario: Change platforms during a read
- **WHEN** the person switches platforms while a settings response is pending
- **THEN** the new platform keeps its own values and starts only with its current admitted revision

### Requirement: Hands is listed only where it runs

Run's Input SHALL list Hands only where the app's Hands preset can run hand tracking on the current platform. Elsewhere
Hands SHALL NOT be listed, not even as unavailable, and a saved Hand input SHALL stay saved for a platform that runs it.
Until the plugins answer, a saved Hands SHALL show checked under its own name. A Run started where Hands is hidden SHALL
start without hand input, say why once in its log, and open no error dialog.

#### Scenario: Browser with a native-only tracker
- **WHEN** a Browser app has Hand input saved and its tracker runs natively only
- **THEN** Input lists Mouse and Keyboard without Hands, and Play starts the app without hand input, with one log line naming why

#### Scenario: Editing the shown inputs
- **WHEN** the person changes Mouse or Keyboard while Hands is hidden
- **THEN** the saved Hand input is kept, and Hands shows checked again once the platform can run it

### Requirement: Locked Platform tabs have no tooltip

While an app runs or starts, the Platform tabs SHALL stay disabled and SHALL show no tooltip.

#### Scenario: Hovering a locked Platform tab
- **WHEN** an app is launching and the person hovers Browser, Desktop or Headset
- **THEN** the tab stays disabled and no tooltip appears

### Requirement: A plugin's run controls follow its console tabs

While a plugin has console tabs and the person unticks every one of them under Panels in More, the header run controls
that plugin contributes SHALL be hidden. Ticking one of its tabs again SHALL show them. The choice SHALL hold across
reloads, as the tab choice does.

#### Scenario: Recordings hidden
- **WHEN** the person unticks Recordings under Panels
- **THEN** the Record button beside Pause leaves the header, and it returns when Recordings is ticked again

### Requirement: Job titles start with a capital letter

Every job title the panel starts SHALL begin with a capital letter, so the Jobs list and its log lines read alike.

#### Scenario: Embedded projects refresh after Rebuild
- **WHEN** a Rebuild refreshes the embedded projects
- **THEN** Jobs lists `Update embedded projects (after Rebuild)`

### Requirement: Screenshots panel

The console SHALL offer a Screenshots panel in the Panels list of More. While the panel is hidden, the camera button in the run bar SHALL be hidden too, and it SHALL return with the panel. The camera SHALL be enabled only while an app runs on Browser, Desktop, Station or Headset and no capture is under way. Captures SHALL be kept in the workspace `screenshots` folder, which ignores itself in Git, and SHALL be listed newest first with a platform filter that defaults to All platforms.

#### Scenario: Panel hidden
- **WHEN** the person unchecks Screenshots in Panels
- **THEN** the tab leaves the status bar and the camera leaves the run bar

#### Scenario: Capture while an app runs
- **WHEN** the person presses the camera while an app runs on Station
- **THEN** a card appears in the panel with the left eye as its picture and the app's name and Station under it

### Requirement: Screenshot preview

A tile SHALL open a full-window preview with the title at the left, previous and next arrows, and an n of m count. A stereo capture SHALL offer a Left eye and Right eye switch whose choice is remembered between previews. Copy image SHALL copy the chosen eye. Show in folder and Delete SHALL be in a right-click menu on each tile.

#### Scenario: Stereo capture
- **WHEN** the person opens a Station capture and picks Right eye
- **THEN** the right half of the image shows, and the next preview opens on the right eye

### Requirement: Browser preview screenshots in any browser

The camera SHALL capture a Browser preview in whichever browser the panel is open in. The panel SHALL tell the browser's engine, Chromium or Firefox's Gecko, from its program files and never from its name. The panel SHALL keep the browser process it started, so Stop closes the preview window. When a preview cannot be captured, the camera SHALL show a message that says why and asks to stop and start the preview again.

#### Scenario: Capture a Firefox preview
- **WHEN** the person presses the camera while an app runs in a Firefox preview
- **THEN** a Browser tile appears with the app page as its picture

#### Scenario: Capture in a Firefox-based browser of another name
- **WHEN** the person opens the panel in LibreWolf, starts an app on Browser and presses the camera
- **THEN** the preview opens in LibreWolf and a Browser tile appears with the app page as its picture

#### Scenario: Capture in a Chromium-based browser
- **WHEN** the person presses the camera while an app runs in a Chrome preview
- **THEN** a Browser tile appears with the app page as its picture

#### Scenario: Firefox refuses the capture
- **WHEN** another program already holds the preview's remote session and the person presses the camera
- **THEN** a message says another program holds it and asks to stop and start the preview again

### Requirement: Run bar camera while an app runs

The Screenshots camera SHALL stay in the Apps run bar on every painted frame after Start and while an app launches and runs, through each Headset stage, and SHALL turn on there when the app can be captured. Its icon SHALL be drawn at 90% of the run bar icon size.

#### Scenario: Camera after Start
- **WHEN** the person starts an app on Browser
- **THEN** the camera stays in the run bar and turns on

#### Scenario: Camera through a Headset launch
- **WHEN** a Headset run goes from Launching to Running and the person takes the headset off and on again
- **THEN** the run bar shows the camera on every frame

### Requirement: The shared data folder is a workspace setting

The panel SHALL retain the saved shared-folder configuration for legacy readers but SHALL NOT offer it as the setting for new Windows packages. The Other tab of the Desktop Runtime block SHALL instead expose the Domain, and App General SHALL NOT.

#### Scenario: Name saved
- **WHEN** a workspace has a previously saved shared folder name and a new Windows package is built
- **THEN** the saved configuration remains unchanged and the new package uses the domain its admitted Run values give, else its app's domain assignment

### Requirement: Logs are kept in the workspace

The panel SHALL write each app's host log to `<workspace>\logs\apps\<app id>\` and its own log to `<workspace>\logs\panel\`, keeping browser caches in its local data folder.

#### Scenario: Two apps run in turn
- **WHEN** a second app runs after the first
- **THEN** the first app's host log is still in its own folder

### Requirement: Headset Render tab shows a live preview

A Headset app's Render tab SHALL show Anti-aliasing, Render scale and Foveation in a first column and a live 16:9 preview in a second column, or in one column with the preview under Foveation when the card is narrower than 560 px. The preview SHALL follow each choice before it is saved and SHALL show Foveation 0 while pressed.

#### Scenario: A choice before it is saved
- **WHEN** the user drags the Foveation slider, types a value, uses the arrows or picks Anti-aliasing or Render scale
- **THEN** the preview redraws at once with that value, before anything is saved

#### Scenario: Press to compare
- **WHEN** the user presses and holds the preview
- **THEN** it shows Foveation 0 until release

#### Scenario: The headset browser cannot change foveation
- **WHEN** the Foveation field is disabled because the headset browser cannot change foveation
- **THEN** the preview shows the pixel inset, draws no coarser edges, ignores presses and shows its own tooltip

#### Scenario: Other apps
- **WHEN** the app is not a Headset app
- **THEN** its Render tab has no preview

#### Scenario: Foveation hint
- **WHEN** the user reads the Foveation hint
- **THEN** it explains that reducing detail at the far edges saves GPU time, gives the 0 and 1 extremes, identifies fine detail and text near edges as the most visible places, and says changes apply to the running app at once

### Requirement: The preview draws Foveation's edges and Render scale pixels

The preview SHALL draw one eye of a flat plain room, with no UI Kit panel or input devices. Render scale SHALL NOT move or resize the view; it SHALL change the pixel inset and the detail of Foveation tiles. The centre SHALL stay at full detail.

#### Scenario: Foveation coarsens the edges
- **WHEN** the user moves Foveation from 0 to 1
- **THEN** a tile at the edge of the preview is drawn coarser and the centre does not change

#### Scenario: Share of full detail
- **WHEN** a 432 by 243 view is drawn at 100% Render scale and Foveation 0, 0.3, 0.5 and 1
- **THEN** 100, 84, 62 and 19% of its tiles are at full detail

#### Scenario: Render scale moves the outline
- **WHEN** the user picks Render scale 50%
- **THEN** the scene remains fixed and the inset shows six pixels across the violet ball's edge, labelled 0.25× pixels

#### Scenario: Render scale above 100%
- **WHEN** the user picks Render scale 200%
- **THEN** the scene remains fixed, the inset shows 24 pixels across the edge labelled 4× pixels, and Foveation tiles are half as wide as at 100%

#### Scenario: Anti-aliasing in the inset
- **WHEN** Anti-aliasing is Auto or On
- **THEN** the inset uses four samples per pixel; Off uses one

#### Scenario: Coarse tile boundaries
- **WHEN** Foveation draws a coarse tile
- **THEN** it clears the tile first and aligns its edges to whole device pixels

### Requirement: Update adopts local commits that a merged pull request carries

Before refusing or merging a live branch, Update SHALL find merged pull request heads with Git alone: the `(#N)` in an incoming squash subject, else the newest 20 origin heads without a `/merge` ref. A pull request SHALL count only when an incoming commit S has `git merge-tree --write-tree S^1 <head>` equal to S's tree. Local non-merge commits inside such a head SHALL be adopted. With none found, Update SHALL adopt when merging HEAD into the fetched commit changes nothing.

#### Scenario: Squash tree differs from the pull request head

- **WHEN** no incoming commit's tree equals the merge of its parent with the pull request head
- **THEN** that pull request is not used; the identical-work check may still adopt the change, otherwise the default branch takes a merge commit, or holds naming the files when that merge conflicts, and no backup ref is written

#### Scenario: Live branch

- **WHEN** a live branch has commits that a merged pull request carries
- **THEN** it moves to the fetched commit, replaying only the commits the pull request lacks, instead of receiving a merge commit that repeats the same lines

### Requirement: An adopted move is backed up, journaled and quiet

When every local commit is adopted, Update SHALL write `refs/xrb-update/backup/<branch>-<sha12>` at the old HEAD, then move the branch to the fetched commit through the journaled recoverable checkout, from the command line too. The journal SHALL carry the backup ref, which is the only non-fast-forward a resume accepts. Logs SHALL name the pull request, the backup ref and the undo command, and no notice appears.

#### Scenario: Squash-merged commits with unsaved edits

- **WHEN** main has local commits that a squash-merged pull request carries and the person has unsaved edits on other lines
- **THEN** main moves to the fetched commit, the unsaved edits stay merged with the pull request's later lines, the backup ref holds the old HEAD and Logs name the pull request, the ref and the undo command

#### Scenario: Unsaved edit on a line the pull request changed later

- **WHEN** an unsaved edit touches a line that a later pull request commit changed
- **THEN** the branch stays as it was, no ref is written, and Logs name the file and say to save or undo that line

#### Scenario: Interrupted adopted checkout

- **WHEN** an adopted move is interrupted after its journal is published
- **THEN** the next Update resumes it, writes the backup ref once and ends on the fetched commit

### Requirement: Commits outside a merged pull request are replayed or merged

When a pull request is proven, Update SHALL replay each commit outside it onto the fetched commit, holding on a clash. When none is proven, the default branch SHALL take a merge commit. A local merge commit outside a proven pull request SHALL stop Update naming it. A hold SHALL say why: merge, save or undo an unsaved line, or resolve a local commit. The core SHALL fail naming the files instead of holding.

#### Scenario: Commit outside a proven pull request

- **WHEN** a pull request is proven and a local commit is not in it
- **THEN** Update replays it onto the fetched commit, or holds naming the files when it clashes

#### Scenario: No pull request is proven

- **WHEN** no pull request carries any local commit and the fetched default has commits the branch lacks
- **THEN** the default branch takes a merge commit and keeps its history, and its unsaved edits stay

#### Scenario: Local merge commit outside a proven pull request

- **WHEN** a pull request is proven and a local merge commit is not carried by it
- **THEN** Update refuses naming the merge, and moves nothing

#### Scenario: Unsaved clash after a merge in a checkout that is both core and workspace

- **WHEN** Update made a merge commit and an unsaved edit clashes with the incoming change on the same line
- **THEN** the core refusal names the file and asks to save or undo that line, and no merge commit is kept

#### Scenario: Unsaved lines in a separate core

- **WHEN** a separate core moves past merged commits or takes a merge commit and an unsaved edit sits on other lines of a changed file
- **THEN** the edit is merged with the incoming lines

#### Scenario: Unsaved clash in a separate core

- **WHEN** a separate core moves past merged commits or takes a merge commit and an unsaved edit clashes on the same line, or an untracked or deleted file meets an incoming path
- **THEN** the core refusal names the file and asks to save or undo that line, and nothing moves; an ordinary fast-forward keeps the checkout's own refusal

#### Scenario: A link in the way during recovery

- **WHEN** a resumed move finds an owed file, or a folder above it, replaced by a link
- **THEN** that file is left as it is, what the link points to is not written, and the other owed files still merge

#### Scenario: Unsaved lines on an adopted move

- **WHEN** an adopted move meets unsaved or staged edits
- **THEN** other lines merge, and a same-line clash holds the branch without writing, names the file and asks the person to save or undo that line

#### Scenario: Replay is counted apart

- **WHEN** commits were replayed rather than already in the pull request
- **THEN** Logs say how many were replayed, and a commit the fetched commit already holds is not counted

#### Scenario: Unfinished backup write

- **WHEN** an interruption leaves the backup written and the branch unmoved
- **THEN** the next Update completes the move and keeps one backup

### Requirement: Plugin runtime fields support conditional visibility

A plugin runtime setting MAY declare `shownWhen: { key, equals }` to show only when another runtime setting in the same manifest has that effective value. The panel SHALL compare without coercion and draw visible fields in their existing section and control style on Plugins and Settings. Visibility SHALL NOT change stored or effective runtime values. The existing config-only string shorthand SHALL retain its behavior.

#### Scenario: An engine selection opens its related setting
- **GIVEN** a tracker declares a fallback switch that depends on one option of its engine select
- **WHEN** a person chooses the matching engine in the normal settings form
- **THEN** the panel shows the ordinary fallback switch in its declared section with its current value

#### Scenario: A switch remains enabled while hidden
- **GIVEN** the person has enabled the switch for the matching engine
- **WHEN** they select the other engine and then return to the matching engine
- **THEN** the switch disappears for the other engine without changing its stored value and reappears enabled

#### Scenario: The manifest declares an invalid condition
- **WHEN** a runtime condition names itself, names no other runtime setting in the plugin, or specifies a value invalid for its controller
- **THEN** the manifest is refused with a diagnostic identifying the dependent field

### Requirement: Update offers a safe choice for held workspace files

When workspace files conflict with an update, the control panel SHALL show the affected files and full Update log in a dialog with Cancel and Update actions. Cancel SHALL leave local files and the workspace update unchanged. Update SHALL save the affected copies in a hidden Git backup before replacing them and continuing the update. A clean update SHALL require no conflict choice.

#### Scenario: Cancel a held update
- **WHEN** Update encounters conflicting workspace files and the person chooses Cancel
- **THEN** the local files remain unchanged and the workspace is not updated

#### Scenario: Update held files
- **WHEN** the person chooses Update for held files
- **THEN** their copies are saved in a hidden Git backup before the files change and the update continues

#### Scenario: Files change before confirmation
- **WHEN** a held file changes after the dialog is shown
- **THEN** Update replans the conflict and shows the revised choice rather than replacing that file

#### Scenario: Inspect a held result
- **WHEN** a person opens a held Update result
- **THEN** they can inspect each affected file's changes and the full log in separate fixed-height tabs

### Requirement: Update records held planning diagnostics

When fastForward returns a held result, the Update log SHALL identify the before commit, attempted landing, behind count and working-copy planner's edited-file set.

#### Scenario: Held result is logged
- **WHEN** a workspace Update returns held
- **THEN** one diagnostic log line contains those planning values

### Requirement: Plugins can declare conditional runtime fields without requiring a new core

A plugin manifest MAY declare `conditionalSettings` as a top-level list of conditional runtime fields. Current core SHALL validate and save those fields as runtime settings and place them in their ordinary controller's existing section. A legacy core that ignores the list SHALL discover the plugin without exposing or applying those fields.

#### Scenario: An older panel loads a forward-compatible declaration

- **WHEN** a legacy core reads a manifest that keeps its opt-in field only in `conditionalSettings`
- **THEN** the plugin and its ordinary settings remain discoverable without that field

#### Scenario: The current panel hides a saved opt-in without clearing it

- **GIVEN** a conditional runtime field is enabled and its controller has the matching value
- **WHEN** a person chooses a different controller value and then restores the matching value
- **THEN** the panel hides the field while it does not apply and restores it in the controller's original section, with its previously enabled value

#### Scenario: The additive list has an invalid runtime field

- **WHEN** the combined runtime settings exceed their bound, a field has no valid condition on an ordinary runtime setting, its section disagrees with that controller's section, or its key collides with another runtime or panel field
- **THEN** current core refuses the manifest with a declaration diagnostic

### Requirement: Play wakes a sleeping headset before opening the app

Before opening the app, Play over the cable or Wi-Fi SHALL read the headset's power over adb without changing it. An awake or unreadable headset SHALL start as before with no added wait. A headset read as asleep or in standby SHALL be sent Meta's simulated put-on, read about once a second, and the app SHALL open once after it is awake. Run SHALL keep its ordinary starting status and show no new message. Stop while waiting SHALL open nothing.

#### Scenario: Sleeping headset

- **WHEN** a person presses Play and the headset reads as asleep, then awake
- **THEN** the app opens once, after the awake reading

#### Scenario: Sleeping headset over Wi-Fi

- **WHEN** a person presses Play with Wi-Fi chosen and the remembered Quest answers after a wait, then reads as asleep
- **THEN** that Quest is sent the put-on and the app opens once, after the awake reading

#### Scenario: Awake or unreadable headset

- **WHEN** the headset reads as awake, or its power cannot be read
- **THEN** no put-on is sent and the app starts without waiting

#### Scenario: Stop while waiting

- **WHEN** a person presses Stop while Play waits for the headset
- **THEN** nothing opens and the proximity sensor is handed back

#### Scenario: XR Build Dev reload

- **WHEN** an XR Build Dev page reloads after the app opened
- **THEN** the headset is not woken again

### Requirement: The proximity sensor is handed back

Play SHALL hand the proximity sensor back to the headset once the app's page has loaded in Meta Browser, once XR Build Dev draws its first immersive frame or gives way to Meta Browser, at Stop, and after a failed start. When the headset cannot be reached then, the hand-back SHALL be sent at the next connect to the same headset or at the next panel start, never to a different headset and never clearing a hold another live panel owns.

#### Scenario: Hand-back unreachable

- **WHEN** the headset cannot be reached at Stop and a later Play connects to the same headset
- **THEN** the hand-back is sent then, and a different headset receives none

#### Scenario: Page never loads

- **WHEN** the browser accepts the launch and no page loads within 60 s
- **THEN** the sensor is handed back, no retry or fallback takes it again, and the run is otherwise untouched

#### Scenario: XR Build Dev enters XR on a woken headset

- **GIVEN** Play woke a sleeping headset and opened XR Build Dev
- **WHEN** its page loads and asks for XR
- **THEN** the sensor stays held until the first immersive frame, and is handed back then

#### Scenario: XR Build Dev gives way to Meta Browser

- **GIVEN** Play woke a sleeping headset and XR Build Dev's page loaded
- **WHEN** XR Build Dev cannot enter XR and Meta Browser opens the app instead
- **THEN** the sensor is handed back and Meta Browser opens without another put-on

### Requirement: One owner holds the sensor per headset

One owner per verified headset SHALL hold the sensor through a cross-process lock. Its record SHALL hold no serial or address, be published whole before any put-on and be read and removed only under that lock.

#### Scenario: Two panels share a headset

- **WHEN** two panels recover the same abandoned hold
- **THEN** exactly one becomes the owner and the other leaves the sensor alone

### Requirement: Wi-Fi Play waits for its remembered Quest

With Wi-Fi chosen, Play SHALL wait for the Quest this PC last reached over Wi-Fi while its link is offline, listed but not ready, or drops before the run holds the Quest. It SHALL try connect, the browser and XR Build Dev lookups and the first reverse mappings again about once a second until Stop, at that address and on that same Quest only. A refused authorization, any other refusal or a different Quest at the address SHALL end Play at once.

#### Scenario: Quest answers later

- **WHEN** a person presses Play while the remembered Quest is offline, and it answers later
- **THEN** Play connects to that Quest and opens the app once, keeping the XR Build Dev lane when the Quest has it

#### Scenario: Link drops during Play's first steps

- **WHEN** a package lookup or a first reverse mapping finds the link dropped
- **THEN** Play waits and tries the same Quest again rather than ending or changing lane

#### Scenario: Refusal

- **WHEN** the Quest refuses authorization, or a step fails for any other reason
- **THEN** Play ends at once with that reason and retries nothing

#### Scenario: Different Quest at the address

- **WHEN** a different Quest answers at the address Play is waiting on
- **THEN** Play ends before sending that Quest anything and asks for Play to be pressed again

#### Scenario: Another Quest on the network

- **WHEN** another Quest is ready over Wi-Fi while Play waits
- **THEN** Play does not use it

#### Scenario: Stop while the link is down

- **WHEN** a person presses Stop while Play waits for the Quest to answer
- **THEN** the run ends and nothing is sent to the Quest

#### Scenario: Link drops after the run holds the Quest

- **WHEN** the link drops after the run holds the Quest
- **THEN** the run ends as before

### Requirement: Headset Render changes the running app

While a Headset app runs, its Render tab SHALL keep Anti-aliasing, Render scale and Foveation enabled, and each change SHALL apply to that run only and SHALL NOT be saved. Foveation SHALL change at once. A changed Anti-aliasing or Render scale SHALL disable only that control and show Refreshing until the headset reports a layer drawn with the new value, the run ends, or 10 seconds pass.

#### Scenario: The controls during a run
- **WHEN** a Headset app runs
- **THEN** Anti-aliasing and Render scale are enabled and their tooltips say they change the running app

#### Scenario: A Render scale picked during a run
- **WHEN** the person picks Render scale 150% while a Headset app runs
- **THEN** the running app reads 150%, Render scale shows Refreshing and is disabled, Anti-aliasing stays enabled, and nothing is saved

#### Scenario: The headset reports the new layer
- **WHEN** the headset reports a layer drawn with the picked value
- **THEN** the control shows that value and is enabled again

#### Scenario: No report arrives
- **WHEN** no report with the picked value arrives within 10 seconds, as with an app built with an older runtime
- **THEN** the control shows the picked value and is enabled again

### Requirement: Dropdown options stay on one line
Shared dropdown lists SHALL keep each option on one line and grow to the longest label with its check mark, up to the window width less its margins. The list SHALL stay inside the window. A label wider than the window SHALL end in an ellipsis. An option MAY show a small icon before its label, in the list and the closed button, without changing row height or spacing.

#### Scenario: Narrow window
- **WHEN** a person opens a dropdown in a 390px-wide window
- **THEN** each option's label occupies one line and the list lies within the window

#### Scenario: Option icons
- **WHEN** a dropdown's options carry icons
- **THEN** each icon appears before its label at a reserved size, so the list opens at once and labels do not shift when an icon loads

### Requirement: Folding sidebar list groups
A sidebar list section MAY fold. Its header SHALL then be a button with the shared collapse chevron at its end, aligned with the counts at the right of the rows, that hides or shows the section's items and reports its state to assistive technology.

#### Scenario: Fold by keyboard
- **WHEN** a person focuses a folding header and presses Enter or Space
- **THEN** the section's items hide or show and the chevron turns

### Requirement: Locked segmented choice and tab strip actions
A segmented choice MAY be locked; a locked choice SHALL disable all its buttons while the selected one keeps its full selected look. A tab strip MAY carry trailing actions, such as a more-actions menu, placed at its end in the shared card header action position.

#### Scenario: Locked selection
- **WHEN** a segmented choice is locked
- **THEN** no button can be pressed and the selected button is drawn at full strength

#### Scenario: Tab strip menu
- **WHEN** a tab strip carries a more-actions menu
- **THEN** the menu sits vertically centred with the tabs and inset from the card edge like other card header icons

### Requirement: Review what Update brings

Choosing Update SHALL open its dialog on a plain list of what Update would apply, read with Git alone, grouped Core then Workspace, each change with its pull request number, name and folded details. Only a checkout with changes, or one that could not be read, SHALL be listed. A primary Update, with no tooltip, SHALL start the update, and Cancel SHALL appear only while it runs. Update in the status bar SHALL open on the list read before it showed, at once.

#### Scenario: Opening from the status bar

- **WHEN** the person clicks Update in the status bar
- **THEN** the dialog opens at once on the list read before Update showed, with no checking step, titled with the count over "Checked origin" and how long ago that read was
- **AND** it reads origin again behind the list and redraws it from that read, and a read that fails leaves the list as it was

#### Scenario: Changes are coming

- **WHEN** the person chooses Update with no list read, such as from a maintenance link, and either checkout is behind origin's default branch
- **THEN** while it checks the dialog is the small progress dialog with a spinner, "Checking for updates", one line and the corner close, and no list or button
- **AND** it then grows into the new list without a jump, titled with the count over "Checked origin just now.", and its only button is the primary Update

#### Scenario: One checkout has nothing new

- **WHEN** only one checkout is behind origin's default branch
- **THEN** the other checkout is not listed, heading included

#### Scenario: Reading a change's details

- **WHEN** the person opens a change's details
- **THEN** its description shows in the inset block a job's output uses in Jobs, with its copy button, and a long description scrolls inside that block

#### Scenario: Closing the review

- **WHEN** the person uses the corner close or Escape before pressing Update, while it checks or on the list
- **THEN** the read stops, no update job starts and no checkout, index or file changes
- **AND** the panel log records no error for the read it stopped, while a read that fails on its own is still logged

#### Scenario: Nothing new

- **WHEN** both checkouts match origin's default branch and no earlier update is unfinished
- **THEN** the dialog says it is already up to date, lists no checkout and offers only Close

#### Scenario: Origin cannot be read

- **WHEN** neither checkout can be read
- **THEN** the dialog says it could not check, keeps the last list's changes under a warning and offers only a primary Retry
- **AND** when only one checkout cannot be read, it keeps Update, adds Retry, lists that checkout with its warning and does not pin it

### Requirement: Update applies the reviewed commits

Update SHALL land exactly the commit each checkout's review listed. A change merged to origin after the review SHALL wait for the next Update, and the job log SHALL name it. A reviewed commit that origin's fetched history no longer holds SHALL fail the update with the message for a rewritten remote branch.

#### Scenario: A change merges after the review

- **WHEN** origin gains a commit between the review and the press of Update
- **THEN** the checkout ends at the reviewed commit, the log says origin is past the list that was reviewed, and the next review lists the later commit

#### Scenario: Reading changes nothing

- **WHEN** the list is read
- **THEN** no branch, index, working file or update marker changes in either checkout

### Requirement: A saving dropdown keeps its width

While a dropdown's choice is being saved, its spinner SHALL take the chevron's place, centred where the chevron is, and the dropdown SHALL keep the width it has before and after the save; the chevron SHALL return when the save ends. The dropdown SHALL stay busy for assistive technology, and a list still loading SHALL keep showing its own label, such as Refreshing.

#### Scenario: Choosing Published on Build

- **GIVEN** the Build package mode pill shows Embedded on Desktop, Station or Headset
- **WHEN** the person chooses Published and its save is still in progress
- **THEN** the spinner shows where the chevron was and the pill is as wide as before, and after the save the chevron returns at the same width

### Requirement: Dropdown lists line up with an edge of their trigger

An open dropdown list SHALL line up with its trigger's left edge, or with its right edge where the left alignment would run past the card or panel around the trigger or the window. It SHALL NOT sit at an offset matching neither edge while either alignment fits. A dropdown that asks for end alignment SHALL try its right edge first. A list too wide for either alignment SHALL stay inside the window.

#### Scenario: A pill with room to its right

- **WHEN** the person opens a pill dropdown with room to its right inside its card
- **THEN** the list's left edge lines up with the pill's left edge

#### Scenario: Build's pill at the card's right edge

- **GIVEN** Build's Embedded pill sits at the right edge of the Build card on Desktop, Station or Headset
- **WHEN** the person opens it, in a wide or a narrow window
- **THEN** the list's right edge lines up with the pill's right edge and the list stays inside the card

### Requirement: Labeled rows share one height

A labeled field row SHALL take the same height whatever control it holds, at every display scale, including fractional scales such as 125% and 150%: segmented tabs in a labeled field SHALL be as tall as an input or dropdown. Controls beside the app card's Platform tabs, such as the package mode pill, SHALL stay centred on the tabs.

#### Scenario: Build and Publish with two rows

- **GIVEN** Build shows Platform and the package title and version, and Publish shows Publisher and App slug, then Live and Next version
- **WHEN** the person switches between Build and Publish on Desktop, Station or Headset
- **THEN** the Build and Publish buttons sit at the same place in the card
- **AND** the Embedded pill's centre lines up with the Platform tabs' centre

#### Scenario: Build and Publish at a fractional display scale

- **GIVEN** the panel shows at a display scale of 125% or 150%, and neither tab lists builds or live publications under its button
- **WHEN** the person switches between Build and Publish
- **THEN** the second row, the button and the card's bottom edge stay at the same place, within a fraction of a screen pixel
- **AND** the Embedded pill's centre still lines up with the Platform tabs' centre

### Requirement: A waiting header run button is grey and inert

A header run button that cannot act, whether disabled or waiting while the panel reloads, SHALL show the same grey as the disabled Pause beside it, SHALL show no hover or press fill and SHALL keep the default cursor. A waiting button SHALL keep its tooltip with the reason. An enabled Play SHALL keep the interactive blue.

#### Scenario: Play while the panel reloads

- **GIVEN** the header shows Play, Pause and Ready, and the panel reloads
- **WHEN** the person points at or presses Play
- **THEN** Play stays the grey of the disabled Pause with no fill and the default cursor
- **AND** its tooltip reads Waiting for the panel to reload
- **AND** once the panel is back, Play is blue again

### Requirement: A Debug test holds maintenance as a running app does
From a Debug test's preparation to its end, failure or stop, the control panel SHALL treat it as a running app on every page. The status bar SHALL keep Restart and Rebuild unavailable with the reason Stop the running app first. Update SHALL open its review as usual; the review's Update press SHALL be queued, not refused, SHALL close the review with no progress dialog and SHALL run by itself once the test ends.

#### Scenario: Test preparing
- **WHEN** a Debug test prepares before its app launches and the person opens More on any page
- **THEN** Restart and Rebuild are disabled with the reason Stop the running app first

#### Scenario: Update during a test
- **WHEN** a Debug test prepares or runs and the person presses Update in its review
- **THEN** the review closes and the panel accepts the press with no other dialog, and moves neither repository while the test runs
- **AND** when the test ends, fails or is stopped, Update runs by itself

#### Scenario: Test ends
- **WHEN** the Debug test ends, fails or is stopped
- **THEN** Restart and Rebuild become available again on every page

### Requirement: A Desktop run is running only once its host reports

On Desktop, a run SHALL read Launching until the host's first status line and Running from it. Until then the launch SHALL end at the first of that line, the host's exit, Stop or a limit of 60 s.

#### Scenario: A host that never reports
- **WHEN** the host prints no status line within the limit
- **THEN** the host is closed gently, forced after 20 s, and the launch says it reported no status

#### Scenario: A main page that cannot load
- **WHEN** the host reports that its main page could not load, before or within 15 s after its first status line
- **THEN** the launch ends with that reason and the host is closed

### Requirement: A host that ends before it reports fails the launch with its own reason

A host that ends before its first status line SHALL fail the launch at once with its own error line or, without one, its exit code in plain words: another host is running (code 3, whenever it exits), the app's storage cannot be used (code 4), a crash code, or a program that could not start.

#### Scenario: A host that exits at once
- **WHEN** the host process ends before its first status line
- **THEN** Play fails with the host's reason, the run bar returns to Play with that message and no host is left

#### Scenario: Another host blocks the launch
- **WHEN** the host ends with code 3
- **THEN** the message names each other host and its Stop button asks it to close first and ends it by force after 20 s

### Requirement: A held host window is shown although the panel started the host hidden

The host SHALL show its window when it is told to, also when the panel started it with a hidden window and the window was held until its monitor was checked.

#### Scenario: A windowed app on a chosen monitor
- **WHEN** a windowed app runs on a chosen monitor and the host has proved its monitor
- **THEN** the app's window is visible on that monitor

### Requirement: Apps stacks in a narrow window

Apps, Debug Tests, Settings, Plugins and Design SHALL stack their sidebar above their content below 758 px instead of scrolling sideways, and use 12 px inline padding on stacked cards. The stacked sidebar SHALL end above the content whether the console drawer is open or closed. While side by side, Apps SHALL fit the displayed sidebar to the space left by the details minimum, gap and padding on load and on window resize, without changing the saved width.

#### Scenario: Desktop Render in a 390px window
- **WHEN** a person opens Desktop Render in a 390px-wide window
- **THEN** the app list sits above the app's cards, the page does not scroll sideways, and every Render dropdown, its arrow included, lies inside the window

#### Scenario: Between the narrow and the full layout
- **WHEN** the Apps window is 700px wide
- **THEN** the app list sits above the app's cards and the page does not scroll sideways, while the header keeps its run control centred

#### Scenario: Wide enough for both
- **WHEN** the Apps window is 758px wide or wider
- **THEN** the app list stays beside the app's cards

#### Scenario: Settings and Plugins below the workspace breakpoint
- **WHEN** a person opens Settings or Plugins at 757 px or narrower
- **THEN** the sidebar is above the details, both lie inside the viewport, and the page does not scroll sideways

#### Scenario: Settings and Plugins at the workspace breakpoint
- **WHEN** a person opens Settings or Plugins at 758 px
- **THEN** the sidebar and details are side by side and the page does not scroll sideways

#### Scenario: Narrow and widen after dragging the Apps sidebar
- **GIVEN** a person drags the Apps sidebar to 400 px in a window wide enough to show it
- **WHEN** the person narrows the window to 800 px without reloading
- **THEN** the sidebar gets narrower, the details stay beside it, and the page does not scroll sideways
- **AND** when the window returns to its former width the sidebar returns to 400 px without another drag

#### Scenario: Design below the workspace breakpoint
- **WHEN** a person opens the Design section in a 390 px window
- **THEN** the component list sits above the page, both lie inside the window, and the page does not scroll sideways

#### Scenario: A stacked page with the console drawer open
- **GIVEN** a window 420 px wide
- **WHEN** a person opens the console drawer on Apps with an app selected, Settings, Plugins, Debug Tests or Design
- **THEN** the sidebar ends above the content instead of covering it

### Requirement: Browser launch removes its preview profiles

Each Browser launch SHALL start its browser with a fresh profile and remove that profile after the browser exits, once every process naming the profile has exited. A profile that still cannot be removed SHALL be named in one panel log line and removed by a later launch. A launch SHALL NOT remove a profile that a running process names or that belongs to one of this panel's running previews.

#### Scenario: A helper outlives the browser
- **WHEN** the preview browser exits while a process that names its profile still runs
- **THEN** the panel ends that process, waits for it to exit and only then removes the profile

#### Scenario: A profile cannot be removed
- **WHEN** the profile still cannot be removed after that wait
- **THEN** one panel log line names the profile folder, and the next Browser launch removes it once nothing holds it

#### Scenario: Another preview still runs
- **WHEN** a Browser launch finds old preview profiles while another preview's browser still runs
- **THEN** the running browser's profile stays, and the profiles no running process names are removed

### Requirement: An Update's new page shows the last known apps

After an Update's restart reloads the Apps page, the new page SHALL show at once, drawn from the apps, run, selected app's settings, Debug settings, app icons and Output and Input lists the page before it knew, while the new panel's first reads run. Until those reads answer, Start, Build, Publish, Output and Input SHALL be disabled and say Refreshing. Until the restart, the page SHALL keep the apps and plugins it last read.

#### Scenario: The new panel is still reading
- **GIVEN** the Apps page shows an app and its settings, and an Update has restarted the panel with new page files
- **WHEN** the new panel has not yet answered the new page's read of the apps
- **THEN** the new page shows with the same app, settings, Debug settings and icon, Restarting stays, and Start is disabled and says Refreshing
- **AND** once the new panel has answered, Start is ready again and Restarting goes

#### Scenario: Output and Input on the new page
- **GIVEN** the Apps page shows an app's Output and Input, and an Update has restarted the panel with new page files
- **WHEN** the new panel has not yet answered the new page's read of the screens or the plugins
- **THEN** Output and Input show the values the page before knew, disabled, with Refreshing beside them
- **AND** once the new panel has answered both, they are ready again

#### Scenario: A change notice before the restart
- **GIVEN** an Update changed the files and the panel has not restarted yet
- **WHEN** a change notice arrives from the panel that still runs the code from before the Update
- **THEN** the page reads no apps or plugins from it and keeps showing them as it last read them

#### Scenario: A plugin change notice before the restart
- **GIVEN** an Update changed the files and the panel has not restarted yet
- **WHEN** a plugin change notice arrives from the panel that still runs the code from before the Update
- **THEN** the page reads no run settings, Debug presets or navigation from it until the restart

#### Scenario: An Update that ends without a restart
- **WHEN** an Update fails, is cancelled or needs no restart
- **THEN** the page reads the apps again for any change notice it held

#### Scenario: A restart that waits for an app or fails
- **GIVEN** an Update changed the files and its restart waits for a running app, or has failed
- **WHEN** a change notice arrives, or the page held one
- **THEN** the page reads the apps, the plugins and what the notice asks for from the panel that still answers

### Requirement: A Browser launch starts only a browser

The panel SHALL start a Browser launch only in a program it recognizes as a browser from its engine files beside the program or in its version folder. A launch asked for by any other program SHALL start nothing and SHALL be refused with that program's file name.

#### Scenario: Play from the panel page

- **WHEN** the person presses Play on Browser in the panel open in a Chromium or Gecko browser
- **THEN** the app opens in that browser as before

#### Scenario: A program that is not a browser asks

- **WHEN** a program that is not a browser asks the panel for a Browser launch
- **THEN** nothing starts and the refusal says that program asked for the Browser preview, but it is not a browser, so nothing was started

### Requirement: Run presets cover every setting of the Run settings tabs

Every control in the tabs of an app's Run settings block (Display, Render, Debug and Other; on Headset also Pointer, Hands and Controller) SHALL be saved in the current platform's Run values, so a change shows Custom, Save preset keeps it, choosing a preset applies it and Reset to defaults clears it. Dev server, the Run platform and the App card SHALL stay outside Run presets.

#### Scenario: Desktop's Debug switches follow a preset
- **GIVEN** a Desktop Run preset saved with Overlay On and Close button Off
- **WHEN** the person switches Close button On
- **THEN** the menu shows Custom, and choosing the preset again turns Close button Off with Overlay On for the next Run and Build

#### Scenario: Desktop's Output follows a preset
- **WHEN** the person chooses a Desktop Run preset saved with another Output and screen
- **THEN** Output shows that display and screen, and a screen that is not connected shows as not available and Run refuses until another is chosen
- **AND** a connected screen first chosen after the page listed the screens, on this page or another, shows by its name while the page reads the list again, never as not available

#### Scenario: A preset saved before
- **GIVEN** a Run preset saved before Overlay and Close button were Run values
- **WHEN** the person chooses it
- **THEN** the app's own Overlay and Close button apply, and the preset still matches the values it was saved from

#### Scenario: A new setting in a tab
- **WHEN** a control is added to a tab of the block without a Run value on a platform that draws it
- **THEN** the coverage test fails and names the control

### Requirement: Secondary tabs can show a status dot

A secondary tab MAY carry the same status dot as the card tabs, drawn after its label, with a label that assistive technology reads as the tab's description. The design gallery SHALL show a secondary tab with a warning dot.

#### Scenario: A small tab needs a look
- **WHEN** an owner gives a secondary tab a warning dot with a label
- **THEN** the tab shows the warning dot after its label and its description reads that label, whether or not it is selected

### Requirement: Saved settings guard during browser Build

A browser Build SHALL compare the saved project settings before and after the build independently of the admitted Run settings. An actual saved edit SHALL prevent recording a successful build.

#### Scenario: Run settings differ from saved app
- **WHEN** a Headset Build uses Run settings different from the saved app and the saved app settings do not change during the build
- **THEN** the browser build succeeds and records the admitted inputs

#### Scenario: Saved settings change while building
- **WHEN** a saved project setting changes during the browser build
- **THEN** the build fails rather than recording a successful receipt

### Requirement: Headset toolchain installs are not workspace packages

The workspace package graph SHALL exclude the headset toolchain installation subtree while continuing to detect changes to actual workspace packages.

#### Scenario: Packaging library installation
- **WHEN** a Packaging library install adds its own package manifest under the headset toolchains folder
- **THEN** the next Headset Build does not require Rebuild on account of that install

### Requirement: Install windows read alike

Every window that installs something SHALL take its titles from one shared place: Installing while it runs, then Installed, Install failed or Cancelled; a result that asks for more, such as Restart required, SHALL keep its own title. The line below SHALL name only what is installed, while the job keeps its own name in Jobs. An install that logs counted steps SHALL show them after the title, as Updating does, with a total that stays fixed; one without steps SHALL read Installing alone.

#### Scenario: Installing the Packaging library
- **WHEN** a person installs the Packaging library from the headset checklist
- **THEN** the window reads Installing (1/3) over Packaging library (headset)…, counting its library, Gradle cache and toolchain steps, and Installed when it ends

#### Scenario: An install without steps
- **WHEN** a person installs the desktop build tools
- **THEN** the window reads Installing with no counter over Desktop build tools…, then Installed, Install failed or Restart required

#### Scenario: XR Build Dev on the Quest
- **WHEN** a person installs XR Build Dev on the selected Quest
- **THEN** the window reads Installing (1/2) while it prepares the app and Installing (2/2) while it installs it, over XR Build Dev on the selected Quest…

#### Scenario: Cancelling an install
- **WHEN** a person cancels any install
- **THEN** its window's title reads Cancelled

### Requirement: A cancelled job reads Cancelled

A job that Cancel stopped SHALL never show a success title. Rebuild, Update, Run, build, export, publish and install windows, and the pop-up a closing Rebuild or Update window leaves, SHALL read one shared Cancelled, with a line below on how to start the work again, such as Stopped. Build again when ready. A job still stopping SHALL keep its running title until its commands have stopped.

#### Scenario: Cancelling a Rebuild or an Update
- **WHEN** a person cancels a running Rebuild or Update
- **THEN** its window closes once the commands have stopped and its pop-up reads Cancelled over how to retry

#### Scenario: Cancelling a build or an export
- **WHEN** a person cancels a running package build or source export
- **THEN** its window reads Cancelled over Stopped. Build again when ready. or Stopped. Export again when ready., never Package built or Source exported

### Requirement: A chosen value looks the same in menus and dropdowns

A menu item that is a current choice SHALL look as a dropdown's chosen option does: the accent colour and the same check, at the same inset from the row's right edge. A menu where several items can be chosen SHALL show the dropdown's checkbox. Menus and dropdowns SHALL share one design-system rule for it. Action items and disabled items SHALL keep their own look.

#### Scenario: A single choice in a menu
- **WHEN** the capture menu, the plugin sort menu, a Run presets menu, the fullscreen screens menu or the product menu shows its current choice
- **THEN** that item is in the accent colour with the dropdown's check at the dropdown's inset, and no other tick or check mark

#### Scenario: Several choices in a menu
- **WHEN** the status bar's More menu lists the panels it can show
- **THEN** each panel has the multiple-choice dropdown's checkbox, filled and checked where it shows

#### Scenario: A disabled choice
- **WHEN** a chosen menu item is disabled
- **THEN** it keeps the disabled look and does not take the accent colour

### Requirement: The Update label matches the Update dialog

The status bar's Update label SHALL use the Update dialog's soft blue, the accent on its subtle fill, and its tooltip SHALL read the title the dialog's header shows for the offered changes, such as 1 new change or 3 new changes, taken from the same source. A blocked Update SHALL keep its grey look and its reason.

#### Scenario: Update is offered
- **WHEN** Update shows in the status bar and the person points at it
- **THEN** it is drawn in the soft blue and its tooltip reads the dialog's header, such as 3 new changes

#### Scenario: Update is blocked
- **WHEN** a rebuild or another job blocks Update
- **THEN** the label is grey and its tooltip gives the reason, such as Rebuild in progress

### Requirement: Content under the drawer keeps its closed look

While the drawer is open, the main scrollbar SHALL keep the gaps below the header and above its bottom edge that it has with the drawer closed, at every drawer height and while the drawer is dragged. While the Apps list has no scrolling of its own, its section headings SHALL scroll with their cards; while it is pinned and scrolls, they SHALL stick at its top.

#### Scenario: Main scrollbar with the drawer open
- **WHEN** Jobs, Logs or Recordings is open at any height on a page whose workspace scrolls
- **THEN** the main scrollbar starts as far below the header, and ends as far above the drawer, as it starts below the header and ends above the status bar with the drawer closed, at both ends of the scroll

#### Scenario: Apps list under a tall drawer
- **WHEN** the drawer is tall enough that the Apps list is no longer pinned, and the workspace scrolls
- **THEN** each section heading stays at the top of its section and never covers a card

#### Scenario: Pinned Apps list
- **WHEN** the Apps list is pinned and scrolls
- **THEN** its section headings stick at its top as before

### Requirement: The render rate is named Rendering

The header's render-rate widget on Apps and Hands SHALL have the tooltip Rendering. On Hands a second line SHALL keep giving the frame time, or No frames yet. The widget's own text SHALL keep its value and fps, and the hand-tracking widget's tooltip SHALL stay as it is.

#### Scenario: Apps render rate
- **WHEN** the person points at the render rate in the Apps header
- **THEN** its tooltip reads Rendering, and a screen reader reads its value and fps with Rendering as its description

#### Scenario: Hands render rate
- **WHEN** the person points at the render rate in the Hands header
- **THEN** its tooltip's first line reads Rendering and its second line the frame time or No frames yet

### Requirement: The capture menu shows each kind's icon

The run bar's capture menu SHALL start each kind's row with the icon the capture button shows for that kind, a camera for Photo and a hand for Hands, in the row's own colour. The chosen row SHALL keep its check at the right. The icons SHALL leave the menu as wide as it was, with no name cut.

#### Scenario: Opening the capture menu
- **WHEN** a person opens the capture button's menu with Photo chosen and Hands unavailable
- **THEN** Photo shows the camera and Hands the hand at the start of the row, Photo in the accent colour with its check at the right and Hands dimmed with its icon

#### Scenario: The menu's width
- **WHEN** the capture menu opens
- **THEN** it is as wide as before the icons, and every name shows whole

### Requirement: An archived project is marked in grey

An archived project SHALL be marked with a grey label, the neutral badge's grey text on a pill that shows against the surface under it: its Archived badge on the Apps list's row and the archived tag on its card. Amber SHALL stay for states that need attention, such as an icon changed since the last package.

#### Scenario: Searching the Apps list
- **WHEN** a person searches the Apps list and an archived project matches
- **THEN** its row shows Archived as a grey label, not amber, whose pill shows on the row whether or not it is selected

#### Scenario: An archived project's card
- **WHEN** a person opens an archived project
- **THEN** its card's archived tag is the same grey label, its pill showing on the card

### Requirement: A full restart answers the presses it holds

When a full restart closes the front, each press the front still holds and never sent to a panel SHALL be answered as not started before the port closes, and neither the front nor the page SHALL send it again. Reads, event streams and upgrades SHALL close as before. The page SHALL say that the action was not started and can be tried again once XR Build is back.

#### Scenario: A press held when the front closes
- **WHEN** a page sends a press after a full restart has locked the transfer and before the front closes
- **THEN** the front answers it as not started, the action does not run on any panel, and the page shows an XR Build restarted notice saying to try it again once XR Build is back

#### Scenario: Rebuild's Restart request held
- **WHEN** the Restart request Rebuild sends is held when a full restart closes the front
- **THEN** Rebuild follows that restart and resumes on the new panel without sending Restart again

#### Scenario: A read held when the front closes
- **WHEN** a read or event stream is held or open when a full restart closes the front
- **THEN** it closes without an answer and the page reads again or reconnects once the panel is back

### Requirement: One small opener

Every small opener with a chevron, such as Output, Report, Details and Advanced, SHALL be the shared Disclosure component: a capitalised word after one chevron, with the same size, colour and spacing.

#### Scenario: An opener
- **WHEN** a row offers Output, Report or Details
- **THEN** it draws the shared chevron and a capitalised word, closed pointing right and open pointing down

### Requirement: Headset VR Environment control

For a Headset app with Output VR, Build Display SHALL show an Environment section directly under Output with a Color swatch and no View type select. Output MR SHALL hide Environment without discarding the choice. An app saved with an HDR choice by a test build SHALL open as Color.

#### Scenario: Choose a color

- **WHEN** the person picks a color
- **THEN** it is saved with the app's Headset choices and applies to Run, Build and Publish

#### Scenario: Output MR

- **WHEN** Output is MR
- **THEN** Environment is hidden and the saved color is kept

### Requirement: Live Environment during a Headset Run

During an eligible Headset Run the panel SHALL apply a Color change from Display without restarting the session, keep the last confirmed color visible, and disable only the swatch with "Refreshing" until a drawn frame confirms it or a concise warning says it could not be confirmed. Build's copy SHALL stay locked while the app runs.

#### Scenario: Stop

- **WHEN** the Run stops
- **THEN** the saved color applies again

### Requirement: Host status reads do not hold Update handoff

During a warm restart after Update, unfinished host status reads SHALL NOT delay transfer of the old worker's services. Other requests SHALL retain the existing warm-handoff drain and ownership rules.

#### Scenario: An old host status read is still running
- **WHEN** a warm transfer begins while an old-worker GET /api/host has not committed its response
- **THEN** the front stops that upstream read and holds the client request until a worker is selected
- **AND** it reissues the read to the selected worker and sends at most one response

#### Scenario: Transfer does not proceed
- **WHEN** the handoff returns to the old worker after holding a host status read
- **THEN** the front reissues the held read to the old worker without dropping or duplicating its response

#### Scenario: Other requests remain protected
- **WHEN** an admitted request is not an unfinished GET /api/host
- **THEN** the existing request drain and exclusive service ownership rules continue to apply

#### Scenario: A held client disconnects
- **WHEN** a client disconnects while its host status read is held for handoff
- **THEN** the front releases the held request without reissuing it or affecting the transfer

### Requirement: Plugin controls stay usable during a background redraw

On Settings and Plugins, a background redraw SHALL keep a control that is in use, including its open dropdown, menu or dialog. A pending read SHALL leave the normal controls drawn with their last known values. After the interaction, the view SHALL show the latest saved values without losing the choice the person made.

#### Scenario: An inventory read answers while a dropdown is open
- **GIVEN** a person has opened a dropdown on a plugin card
- **WHEN** a background read requests a redraw and a different saved value has changed
- **THEN** the same dropdown stays open and the person can pick an item
- **AND** the changed value is shown after the dropdown closes, without overwriting it with the old value

### Requirement: Header run controls follow the running app

While an app runs, the Apps header's Stop, Pause, capture and status SHALL belong to that app and act on it, whichever app, tab or nothing is selected; when nothing runs they SHALL belong to the selected app. Stop's tooltip and the status tooltip SHALL name the running app, without adding header text. Stop SHALL stay disabled while the app launches and SHALL be enabled once it runs. A selected app's Start blocker SHALL disable only its own Start while nothing runs, never the running app's Stop.

#### Scenario: Another app is selected while one runs
- **WHEN** UI Kit runs and Voice Assistant is selected, on any of its tabs
- **THEN** the header shows an enabled Stop with the tooltip Stop UI Kit, an enabled Pause, the capture button and UI Kit's status, and the green dot stays on UI Kit in the list

#### Scenario: Stop from another app
- **WHEN** the person presses Stop with another app selected
- **THEN** the running app stops, the selection stays where it is, and the header shows the selected app's Start with its own blocker if it has one

#### Scenario: The running app is launching
- **WHEN** an app launches while another app is selected
- **THEN** its Stop stays disabled until the app runs

### Requirement: Input keeps a saved Hands while plugins rebuild

When the plugin facts read while a Rebuild or Update ran would hide a saved Hands choice that the plugins read before the rebuild listed, Input SHALL keep Hands checked, disabled and reading Refreshing until the plugins are read again after the rebuild. A Hands hidden before the rebuild too SHALL stay hidden, with Input enabled. The saved choice SHALL NOT change meanwhile.

#### Scenario: Hand availability read during a rebuild
- **WHEN** plugins rebuild and the hand availability read meanwhile says Hands does not run on the app's platform
- **THEN** Input keeps Hands checked, is disabled and reads Refreshing, and once the plugins are read after the rebuild it lists Hands again or leaves it out where it really cannot run

#### Scenario: Hands hidden before the rebuild
- **WHEN** plugins rebuild for a Browser app with Hand input saved whose tracker runs natively only
- **THEN** Input keeps listing Mouse and Keyboard without Hands, enabled, during and after the rebuild

### Requirement: The Hands tab stays as it was while plugins rebuild

While a Rebuild or Update runs, and until the plugins are read again after it, the Apps page SHALL show or leave out an app's Hands tab as the plugins read before the rebuild decided, even when the hand availability read meanwhile lacks the tracker being rebuilt. The tab's controls SHALL stay as they were unless their own data is missing.

#### Scenario: Desktop app during a rebuild
- **WHEN** plugins rebuild and the hand availability read meanwhile lacks a Desktop app's tracker
- **THEN** the Hands tab stays where it was, with its preset menu as before

#### Scenario: Browser app with a native-only tracker during a rebuild
- **WHEN** plugins rebuild for a Browser app with Hand input saved whose tracker runs natively only
- **THEN** no Hands tab appears during or after the rebuild

### Requirement: The Hands preset status reads Refreshing while plugins rebuild

When the Hands preset status read while a Rebuild or Update ran finds the preset's hand mesh plugin missing (Unavailable or Prerequisite), the Hands tab SHALL show the status as Refreshing, in a neutral tone, unless the status read before the rebuild said the same. The status SHALL be read again as soon as the rebuild ends, and then show what that read says.

#### Scenario: Hand mesh plugin rebuilt
- **WHEN** plugins rebuild and the preset status read meanwhile cannot find the preset's hand mesh program
- **THEN** the status reads Refreshing, never Unavailable, and once the rebuild ends it reads Ready again, or Unavailable where the plugin is really gone

### Requirement: A download's status bar label is short

While a voice model download runs, the status bar SHALL read `Downloading` and its percent, such as `Downloading 71%`. Its tooltip and the Jobs drawer SHALL keep the job's full name.

#### Scenario: Voice models download
- **WHEN** a voice model download is at 71%
- **THEN** the status bar reads Downloading 71% and its tooltip names the voice models

### Requirement: Questions that accept terms are one sentence

A question that downloads or installs and accepts terms SHALL say what it does and which terms it accepts in one sentence with the terms linked in it, show further detail in a log block, and name its primary button for the action, such as Download or Install, beside Cancel. It SHALL accept and install nothing until that button is pressed. The Android platform-tools question SHALL keep its own wording.

#### Scenario: Package tools
- **WHEN** a Build needs the package tools and their terms
- **THEN** the question reads Install the package tools and accept their terms., with terms linked, the reason in a log block, and Install and Cancel

#### Scenario: The development runtime
- **WHEN** a headset run needs XR Build Dev on the Quest
- **THEN** the question names the runtime and its licence in one linked sentence, says in a log block that running in the headset's browser needs no install, and offers Install and Cancel

### Requirement: One launch at a time, locked at the door

A Play press on Browser, Desktop or Headset SHALL take the launch lock before run settings or screens are read. A press while a launch holds the lock SHALL be answered at once with the reason `launch-in-progress`, start nothing and show no dialog. The one exception is the same Play repeated while its launch waits in the job queue, which attaches to that job.

#### Scenario: A double click on Play
- **WHEN** Play is pressed twice 60 to 150 ms apart while admission is still reading screens
- **THEN** one app launches, the page sends one request and no dialog appears

#### Scenario: The same Play repeated while its launch waits in the job queue
- **WHEN** the same Play (same app, platform and options) is pressed again while its launch waits in the job queue
- **THEN** the press attaches to that job without reading settings, and a press with other options is refused with `launch-in-progress`; options are compared as the request states them, except the Desktop eye marker, which counts only as admitted, and a Headset Play that names an attempt is one-use, so it is never attached as a repeat

#### Scenario: A refused launch is pressed again
- **WHEN** a launch is refused before it acquired anything, or is stopped and its cleanup was shown complete
- **THEN** the lock is free at once and the next press starts a launch

### Requirement: Stop ends a launch at any step

Stop SHALL end a launch during admission, the job queue, the Dev server wait and the browser window or host wait, and free the lock once the work the launch started and the run's shutdown have ended. A process Stop could not show ended SHALL make Stop fail and name it; a refusal that acquired nothing, or a cleanup shown complete, leaves Play ready at once.

#### Scenario: Stop during admission
- **WHEN** Stop is pressed while the press is still in admission
- **THEN** Stop answers, the app never opens and the press ends as stopped

#### Scenario: Stop before the press reaches its door
- **WHEN** Stop is pressed after a Play request reached the panel but before it took the lock
- **THEN** that request starts nothing and ends as stopped

#### Scenario: A process that could not be shown ended
- **WHEN** Stop ends a launch but a Dev server, browser or mesh process could not be shown ended
- **THEN** Stop fails naming it; a Dev server failure from an earlier retirement is reported by one later Stop and not repeated, and a launch whose cleanup is unconfirmed is not promised a clean retry

#### Scenario: Stop during a wait for the window
- **WHEN** Stop is pressed while the browser window is being waited for
- **THEN** the browser is ended and the run reads idle

### Requirement: A failed launch writes one log line

A failed launch SHALL write one panel log line naming the app, platform, failing step, the time in each step and the failing step's evidence. A stopped launch is not a failure.

#### Scenario: A launch whose browser window never appears
- **WHEN** the browser window does not appear
- **THEN** one line names Browser, the app, the step, each step's milliseconds and the reason

### Requirement: Stop's reach and the run bar

Stop SHALL cancel a Play that has not reached its door and SHALL NOT cancel a build the launch did not start. Cancel in Jobs on a launch job SHALL do the same.

#### Scenario: A build the launch did not start
- **WHEN** Stop is pressed while a build the launch only joined is running
- **THEN** that build keeps running and the launch ends as stopped

### Requirement: The run bar and a stopped launch

The run bar's Stop control SHALL keep the rules it has on main (disabled while the bar reads Launching except where the runner already started, as Headset and a Desktop host that is running before its caption changes do); Stop by request and Cancel in Jobs SHALL end a launch at any step whatever the bar shows. A stopped launch SHALL show no dialog and SHALL say "The launch was stopped" on every platform.

#### Scenario: A stopped launch
- **WHEN** a launch is stopped on any platform
- **THEN** no dialog appears and the reason reads "The launch was stopped"
