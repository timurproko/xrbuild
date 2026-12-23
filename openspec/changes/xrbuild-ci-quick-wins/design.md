## Context

`openspec/changes/xrbuild-batch/` is an active change on main that no pull request finalizes. A hold keyed on "the head has an unarchived change directory" would therefore hold every pull request, so the hold counts only the change directories a pull request adds over its base.

## Decisions

- **Hold by added directories.** The Changes job compares `openspec/changes/` at the merge base and the head and holds a ready pull request when it adds a directory other than `archive`. The merge base, not the base tip: a branch cut before main archived a change still has that change at its branch point, and the bot archives only the change the pull request links. The delivery bot's finalization reads OpenSpec state, not CI check runs (checked in MyWorkflows `scripts/openspec-finalization-publication.mjs`), so the hold cannot block the finalization that lifts it.
- **Tree skip compares trees, not commits.** A squash merge creates a new commit, so commit ids never match. The tree of the merge commit is what the heavy jobs tested; equality of trees is the evidence. A main that moved past the pull request's base yields a different tree and runs everything.
- **Newest qualifying run decides.** The skip looks at pull request runs on the merged head, newest first. A run qualifies when `CI required` and every heavy job succeeded and its artifact exists. The first qualifying run decides: an equal tree skips, a different tree runs everything.
- **Lane duplication with a guard.** The native lane repeats the nightly host job's commands, because a reusable workflow would rename the step and job display names that the test-name check compares. The policy test compares the lane's native steps with the host job's steps in both directions, comments and the lane's own `if` aside, and compares their job env.
- **Rounds on the files lane only.** The native lane runs once; a rounds value other than 1 fails it.

## Not in this change

Choosing the reached tests for a fix (the planner in MyWorkflows) and the nightly triage are separate changes.
