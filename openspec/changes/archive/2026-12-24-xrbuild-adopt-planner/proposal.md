## Why

Every ready pull request runs every control-panel test in six shards, and a merge re-tests a tree its pull request already passed. The planner in MyWorkflows (`actions/ci-plan`) selects the tests a change reaches, reruns only the failed files after a failure, and skips a merge whose tree already passed. xrbuild adopts it through `.delivery/ci.json` so the selection rules live in one shared place.

## What Changes

- `.github/workflows/ci.yml` calls the shared planner (`actions/ci-plan`) and the shared required check (`actions/ci-required`), and runs control-panel tests through the shared record step (`actions/ci-record`) with the repository's own test runner.
- `.delivery/ci.json` names the jobs (node, control-panel, embedded, public build, name guard, host build), their inputs, the control-panel test globs and smoke list, the global inputs, the `nightly_only` host build job and the job caps (4 control-panel groups on a pull request, 6 at night).
- A pull request runs the tests its change reaches, plus the failed files of its previous run and the smoke list. A global input selects the full set. The nightly schedule runs every job and records footprints; a manual dispatch runs every job and records none.
- The Changes job, `tools/pr-automation/required.mjs` and the tree-skip step are removed. The OpenSpec hold, the tree skip and the reruns are the planner's.

## Impact

- `.github/workflows/ci.yml`, `.delivery/ci.json` (new), `tools/pr-automation/required.mjs` (removed), `tools/pr-automation/ci-policy.test.mjs`, `docs/ci-build-gates.md`, `docs/development.md`, and the `ci-build-gate` spec.
- The `CI required` check name is unchanged.
- The host build runs only in the scheduled run and a manual dispatch (`nightly_only`), never on a pull request or a push to `main`, including a pull request that changes a global input.
