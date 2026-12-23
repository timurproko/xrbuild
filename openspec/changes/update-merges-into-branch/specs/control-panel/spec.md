## ADDED Requirements

### Requirement: Update merges the fetched default into the workspace branch

Update SHALL bring the freshly fetched default branch into the workspace's current branch when that branch has uncommitted work or commits missing from the default. A branch with no commits missing from the fetched default SHALL fast-forward itself, keeping its name and tracking. A branch with its own commits SHALL receive a merge commit built without touching the workspace (`git merge-tree --write-tree`), whose first parent is HEAD, second parent the fetched commit and message `Merge origin/<default> into <branch>`, and the branch SHALL advance through the recoverable checkout so uncommitted, staged and untracked work survives. Update SHALL NOT stash, reset, rebase, switch or retrack such a branch. A clean branch fully inside the fetched default SHALL still return to the default branch.

#### Scenario: Branch behind only
- **WHEN** the workspace branch has uncommitted work and no commits outside the fetched default
- **THEN** the branch moves to the fetched commit, keeps its name and tracking, and the work stays

#### Scenario: Checkpoint commits and uncommitted work
- **WHEN** the branch has its own commits plus staged, unstaged and untracked work and the default gained commits
- **THEN** the branch gets a merge commit with parents HEAD and the fetched commit, and every piece of local work is unchanged

#### Scenario: Committed merge conflicts
- **WHEN** merging the fetched default into the branch conflicts
- **THEN** HEAD, the index and the working files are unchanged, core updates as usual, Logs and the Update item's tooltip name the conflicting files, and no modal or toast opens

### Requirement: Project files follow incoming changes

During Update, tracked files under `projects/` that the person has not changed SHALL take incoming changes. A file both sides changed SHALL be merged into the working copy with `git merge-file` and kept only when the merge is clean; a same-line clash SHALL hold the workspace like a commit conflict. Untracked projects, deliberate deletions, staged project edits, `xrb-plugins.json`, `xrb-panel.json`, `config/` and the generated `pnpm-lock.yaml` SHALL stay protected.

#### Scenario: Project edited on other lines
- **WHEN** the person edited a tracked project file uncommitted and incoming changes other lines of it
- **THEN** the working copy contains both changes and the edit still shows as uncommitted

#### Scenario: Untracked project collides with an incoming one
- **WHEN** an untracked project path matches an incoming project file
- **THEN** the person's file stays and Update names it as kept

### Requirement: Update names the merge

A workspace moved by a merge SHALL be named in the Update result, and no "Workspace stayed on its branch" notice SHALL appear for it. A moved workspace SHALL run the usual LFS, dependency and native rebuild steps and the panel SHALL restart by itself.

#### Scenario: Quiet success
- **WHEN** an Update merges the default into a workspace branch with uncommitted work
- **THEN** the result names the merge, the panel restarts by itself and no branch notice, toast or attention dialog appears
