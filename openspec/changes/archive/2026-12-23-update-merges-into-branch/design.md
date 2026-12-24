## Context

Update used to fast-forward only. A workspace branch with uncommitted work or its own commits was kept in place with a notice, so people merged by hand or stashed before every Update.

## Decision

1. `fastForward` in `update.ts` fetches the default branch, then for a workspace branch that is dirty or not inside the default calls `bringIntoBranch`: a branch with no commits of its own moves to the fetched commit, and a branch with its own commits gets a merge commit built with `git merge-tree --write-tree` and `git commit-tree`, so the workspace is never touched while building it.
2. `planWorkingCopy` in `update-live.ts` decides per changed file how the incoming change reaches the working copy: unchanged tracked `projects/` files follow, edited files are dry-run merged with `git merge-file`, and a clash, an untracked collision or a deleted file holds the workspace instead of failing. Staged project edits and workspace settings stay protected.
3. The recoverable checkout in `update-checkout.ts` moves the branch and writes the merges (working copy and, for a staged edit, the index entry) before it retires its journal. A resume whose branch and index already moved only redoes those merges.
4. A hold writes a marker under the Git folder; status reads it, so the Update tooltip names the files and Logs carry them across the automatic restart. No modal or toast opens.
5. On the default branch only `projects/` files are planned, and only when Update fast-forwards, so a default branch with unpushed commits behaves as before.

## Alternatives

Stashing and re-applying, or rebasing the branch, were rejected because they rewrite or hide the person's work. Holding every overlap outside `projects/` was rejected in favor of merging and holding only on a same-line clash.
