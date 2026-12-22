## MODIFIED Requirements

### Requirement: Update a Git workspace

Update SHALL freshly fetch origin's advertised default and fast-forward only to that commit, preserving local work and downloading required LFS content first. Unsuitable tracking MAY be recovered only in a clean independent workspace with no commits outside that history. Dirty state alone SHALL NOT block ordinary Update. Detached and diverged checkouts SHALL remain refused. Update SHALL NOT stash, reset, force, rebase or create merge commits. Rebuild SHALL remain independent of Git advancement.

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

- **WHEN** incoming source changes conflict with a locally modified or staged tracked source file, or would overwrite an untracked source file outside protected user data
- **THEN** Update refuses that repository, preserves its HEAD, index and files, and names the first few blocking files in one actionable sentence

#### Scenario: Diverged branch

- **WHEN** the workspace has local-only commits and the remote default branch has new commits
- **THEN** Update refuses before checkout and asks the person to reconcile the branch by hand before retrying

#### Scenario: Local-ahead branch

- **WHEN** a fresh fetch proves a matching local default branch has unpublished commits but already contains every remote commit
- **THEN** Update succeeds for that repository without changing its local branch, index or files, and eligible follow-up remains enabled
- **AND** Update does not push, ask for a push or show warning or error styling for that state; any mention of unpublished commits stays in the detailed job log, not the Update tooltip
- **AND** the tooltip still identifies cached divergence as requiring manual reconciliation when both sides have commits the other lacks

#### Scenario: Detached checkout

- **WHEN** the workspace has a detached HEAD
- **THEN** Update leaves it untouched and asks the person to switch safely to the remote default branch before retrying

#### Scenario: Removed or unsuitable upstream

- **WHEN** the workspace tracks a deleted upstream, another branch or another remote instead of origin's current default branch
- **THEN** if the workspace is clean and current history belongs to the freshly fetched default, Update safely selects or repairs tracking for the default and completes the ordinary update without rewriting the prior branch
- **AND** if the active branch or local default contains commits absent from the fetched history, Update keeps the workspace on its branch, unchanged, and reports it as a notice rather than a failure
- **AND** if switching would overwrite local files, a Git operation is in progress, or the target branch is in use elsewhere, Update refuses without discarding local work

#### Scenario: Unsuitable upstream with uncommitted work

- **WHEN** recovering the workspace branch would require switching branches or changing tracking while staged, unstaged, or untracked work exists
- **THEN** Update leaves the workspace branch, tracking configuration, index and files unchanged and does not fail for it
- **AND** the panel explains the uncommitted work in a dismissible notice with Details and in Logs, not in the attention dialog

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

### Requirement: Update reports the core checkout

The control panel SHALL independently update the running core checkout and selected workspace to freshly fetched origin default-branch commits, report each outcome and update an identical repository only once. A refusal SHALL NOT prevent the other repository's attempt or independent follow-up. The overall job SHALL fail when either repository needs attention without hiding partial success. A workspace kept on its branch to protect local work SHALL be reported, not counted as a failure.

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

- **WHEN** the core can update and the workspace is kept on its branch because it holds uncommitted changes or commits missing from the remote default branch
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
- **THEN** the Update dialog closes, the `Reloading...` label shows in the status bar, and the panel restarts in place and swaps the page without asking for a Restart click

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
