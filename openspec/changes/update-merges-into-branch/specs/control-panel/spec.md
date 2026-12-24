## MODIFIED Requirements

### Requirement: Update a Git workspace

Update SHALL freshly fetch origin's advertised default and bring it into the current branch, preserving local work and downloading required LFS content first. Unsuitable tracking MAY be recovered only in a clean independent workspace with no commits outside that history. Dirty state alone SHALL NOT block Update. Detached and diverged checkouts SHALL remain refused. Update SHALL NOT stash, reset, force or rebase. Rebuild SHALL remain independent of Git advancement.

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

## ADDED Requirements

### Requirement: Update merges the fetched default into the workspace branch

Update SHALL bring the freshly fetched default into the workspace's current branch when it has uncommitted work or commits missing from the default. A branch with no commits of its own SHALL fast-forward, keeping its name and tracking. A branch with its own commits SHALL receive a merge commit (first parent HEAD, second the fetched commit, message `Merge origin/<default> into <branch>`) built by `git merge-tree --write-tree` and advanced through the recoverable checkout.

#### Scenario: Branch behind only
- **WHEN** the workspace branch has uncommitted work and no commits outside the fetched default
- **THEN** the branch moves to the fetched commit, keeps its name and tracking, and the work stays

#### Scenario: Checkpoint commits and uncommitted work
- **WHEN** the branch has its own commits plus staged, unstaged and untracked work and the default gained commits
- **THEN** the branch gets a merge commit whose first parent is HEAD and second the fetched commit, and every piece of local work is unchanged

#### Scenario: Committed merge conflicts
- **WHEN** merging the fetched default into the branch conflicts
- **THEN** HEAD, the index and the working files are unchanged, core updates as usual, Logs and the Update item's tooltip name the conflicting files, and no modal or toast opens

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
