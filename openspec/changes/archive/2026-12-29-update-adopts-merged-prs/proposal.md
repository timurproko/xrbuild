## Why

Update refuses a diverged default branch and merges a live branch with a Git merge, so local commits that a squash-merged pull request already carries collide with their own squash. The person edits apps directly, merges the pull request, and Update then reports conflicts between the person's commits and their own squash.

## What Changes

- Before the diverged refusal and before a live-branch merge, Update proves with Git alone that local commits are already merged by a pull request and moves the branch to the fetched commit, keeping a hidden backup ref and the person's unsaved edits.
- Local commits outside a proven merged pull request are replayed on top of the fetched commit; with no pull request proven, the default branch takes a merge commit as a live branch does.
- The Update tooltip explains histories that differ.

## Impact

`packages/control-panel/src/update.ts`, `update-adopt.ts`, `update-checkout.ts`, the Update tooltip, the control-panel spec, `docs/private-workspace.md` and `README.md`.
