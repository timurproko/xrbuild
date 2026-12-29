# Control-panel spec delta

## MODIFIED Requirements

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

## ADDED Requirements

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
