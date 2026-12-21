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
- **AND** if the active branch or local default contains commits absent from the fetched history, switching would overwrite local files, a Git operation is in progress, or the target branch is in use elsewhere, Update refuses without discarding local work

#### Scenario: Unsuitable upstream with uncommitted work

- **WHEN** recovering the workspace branch would require switching branches or changing tracking while staged, unstaged, or untracked work exists
- **THEN** Update leaves the workspace branch, tracking configuration, index and files unchanged and explains the uncommitted work in the attention dialog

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

#### Scenario: Start immediately after successful Update
- **WHEN** an explicit Update proves the advertised commits are included locally and the person starts an app before another passive check succeeds
- **THEN** the previous offer does not reappear for those commits and an unverified repository's offer is not cleared by the other repository's success

#### Scenario: A new remote commit after Update
- **WHEN** the next successful passive check finds a new default-branch commit after Update
- **THEN** the shared status bar can offer Update again under the normal maintenance priority
