# Tasks

## 1. Six control-panel shard jobs

- [ ] 1.1 Set the control-panel shard matrix to `[1, 2, 3, 4, 5, 6]`, the job name to `Node tests (control-panel N/6)` and the command to `--test-shard=N/6`.
- [ ] 1.2 Derive the shard count in the policy test from the matrix length and require the matrix to list shards 1 to N.
- [ ] 1.3 Update `docs/ci-build-gates.md`, `docs/development.md` and the README CI section to say six shards.

## 2. Prove the layout on CI

- [ ] 2.1 The six shards run the same test names as the four shards on the same base.
- [ ] 2.2 Three clean CI rounds pass with the new file groups.
