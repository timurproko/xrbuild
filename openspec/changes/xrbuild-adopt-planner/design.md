## Context

xrbuild ran every control-panel test in six shards on every ready pull request, and a merge re-tested a tree its pull request had already passed. The shared planner in MyWorkflows (`actions/ci-plan`) already selects the tests a change reaches, reruns only the failed files after a failure, and skips a merge whose tree already passed. The design adopts that planner instead of keeping a repository-local selection.

## Decisions

- **Selection lives in `.delivery/ci.json`.** The file names the jobs (node, control-panel, embedded, public build, name guard and the host build), each job's inputs, the control-panel test globs and smoke list, the global inputs and the job caps (4 control-panel groups on a pull request, 6 at night). The shared planner reads it; the repository supplies only this config.
- **`ci.yml` calls the shared actions.** `actions/ci-plan` decides the plan, `actions/ci-required` gives the `CI required` result, and `actions/ci-record` records the control-panel groups with the repository's own test runner (`node tools/test-runner/run.mjs --`).
- **The host build is `nightly_only`.** It runs in the scheduled run and a manual dispatch, and is skipped for a pull request, a global-input change and a push to main.
- **The local selection is removed.** The Changes job, `tools/pr-automation/required.mjs`, the tree-skip module and its test, and the control-panel shard tooling are deleted; the planner's hold, skip and reruns replace them.
- **The nightly triage is shared.** The local triage script and its bisect are replaced by the shared reusable workflow, with its bisect setup and command in `.delivery/ci.json`.

## Risks and open items

- Control-panel selection needs a footprint map. Until the nightly run produces one, the planner runs every control-panel file in each group, so a pull request does not yet narrow the control-panel tests.
- Proof on CI, run after merge on small pull requests into main (the planner is on main only after this change merges):
  - [ ] Docs-only, test-only, panel-page and global-input pull requests select what the spec says.
  - [ ] A forced failure then a fix push runs only the expected files.
  - [ ] Three clean rounds; report Windows minutes per week and time to green before and after.
