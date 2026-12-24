## Why

Every ready pull request and every push to main runs every CI test, on hosted Windows runners that queue behind the account's 20-job cap. A ready run takes about 14 jobs and about 100 Windows minutes, and a merge re-tests a tree its pull request already passed. Most of that spend buys no coverage: the tests still run on the same tree, and a pull request whose OpenSpec change is not yet archived runs heavy jobs that the finalization commit then repeats.

## What Changes

- A ready pull request that adds an unarchived OpenSpec change under `openspec/changes/<name>/` runs only the light jobs (Changes, Name guard, Public build) until the delivery bot archives it. `CI required` fails with `waiting for OpenSpec finalization` in the meantime.
- Each pull request uploads `tested-tree.txt` (the tree of its checked-out merge commit). A push to main whose tree equals the tree of its merged pull request's newest passing run (`CI required` and every heavy job succeeded) skips node, control-panel and embedded and reports `tree passed in run N`. Any lookup failure runs every job.
- `ci-lanes.yml` is a manual workflow that runs the native lane or the named test files back to back for 1 to 10 rounds. It publishes no `CI required` check.
- Readiness folds into Changes, and OpenSpec validation folds into Name guard.
- Each control-panel shard restores the mesh supervisor build from `actions/cache`, keyed on its sources and the CMake modules it includes.

No test is removed from any run that reaches it. The held pull request and the skipped main push are the only runs that name fewer jobs, and each is named on the run.

## Impact

- `.github/workflows/ci.yml`, `.github/workflows/ci-lanes.yml` (new), `tools/pr-automation/` (`required.mjs`, `tested-tree.mjs` new, tests), `docs/ci-build-gates.md`, `docs/development.md`, and the `ci-build-gate` spec.
- The `CI required` check name and the job names that the required aggregate reads are unchanged.
