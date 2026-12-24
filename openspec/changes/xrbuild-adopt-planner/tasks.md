## 1. Adopt the shared planner

- [x] 1.1 Add `.delivery/ci.json` with the jobs, globs, smoke list and caps.
- [x] 1.2 Call `actions/ci-plan` and `actions/ci-required` from `ci.yml`; run control-panel groups through `actions/ci-record` with the repository runner.
- [x] 1.3 Remove the Changes job, `required.mjs` and the tree-skip step.

## 2. Docs and tests

- [x] 2.1 Re-type `ci-policy.test.mjs` to the planner wiring; keep each intent.
- [x] 2.2 Update `docs/ci-build-gates.md` and `docs/development.md`.
- [x] 2.3 Delete the dead tree-skip module and its test.
- [x] 2.4 Replace the local nightly triage with the shared reusable workflow, with its bisect setup and command in `.delivery/ci.json`.

## 3. Proof on CI (after review)

- [ ] 3.1 Docs-only, test-only, panel-page and global-input pull requests select what the spec says.
- [ ] 3.2 A forced failure then a fix push runs only the expected files.
- [ ] 3.3 Three clean rounds; report Windows minutes per week and time to green before and after.
