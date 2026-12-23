## Why

A person who works on apps on a live workspace branch (uncommitted edits, checkpoint commits) never received new commits from origin's default branch: Update left such a branch untouched, so every default-branch merge had to be brought in by hand with a stash or an app merge first.

## What Changes

- Update brings the freshly fetched default branch into the workspace's current branch. A branch with no commits of its own fast-forwards itself, keeping its name and tracking. A branch with its own commits gets a merge commit (`Merge origin/<default> into <branch>`) built with `git merge-tree --write-tree`, advanced through the existing recoverable checkout. Uncommitted, staged and untracked work stays; nothing is stashed, reset, rebased, switched or retracked.
- A clean branch fully inside the default keeps returning to the default branch.
- A committed-merge conflict writes nothing to the workspace. Core still updates; Logs and the Update item's tooltip name the files, with no modal or toast.
- Tracked files under `projects/` that the person has not changed take incoming changes; a file both sides changed is merged into the working copy with `git merge-file` and kept only when clean; a same-line clash holds the workspace like a commit conflict. Untracked projects, deliberate deletions, staged project edits, `xrb-plugins.json`, `xrb-panel.json`, `config/` and the generated `pnpm-lock.yaml` stay protected.
- The success line names the merge and no "Workspace stayed on its branch" notice appears for these cases.

## Capabilities

### Modified Capabilities

- `control-panel`: Update merges the fetched default branch into the workspace's current branch.

## Impact

The workspace branch gains merge commits that the person did not write; they push or squash them like any other. Crew changes under `projects/` now reach a workspace that has not edited them. A default branch that has commits of its own and no default tracking is still left in place as before.
