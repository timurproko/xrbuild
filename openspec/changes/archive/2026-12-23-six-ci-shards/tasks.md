# Tasks

## 1. Six control-panel shard jobs

- [x] 1.1 Set the control-panel shard matrix to `[1, 2, 3, 4, 5, 6]` and the job name to `Node tests (control-panel N/6)`.
- [x] 1.2 Derive the shard count in the policy test from the matrix length and require the matrix to list shards 1 to N.
- [x] 1.3 Balance the shards by measured per-file duration in `tools/pr-automation/control-panel-shards.json`, read by `control-panel-shards.mjs`, which refuses a map that lists a file twice or names a missing one; unlisted files run in a hashed shard, and `refresh-control-panel-shards.mjs` rebuilds the map from a run's logs.
- [x] 1.4 Update `docs/ci-build-gates.md`, `docs/development.md` and the README CI section to say six shards.

## 2. Prove the layout on CI

- [x] 2.1 The six shards run the same test names as the four shards on the same base, apart from the three main commits rebased in.
- [x] 2.2 One clean CI run passes with the new file groups.
