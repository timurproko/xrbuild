# Proposal

## Why

The control-panel tests run in four shard jobs, and the slowest shard takes about 20 minutes on a busy run. Each test file already runs in exactly one shard, so splitting the same files across six shards shortens the slowest job without changing which tests run.

## What Changes

- Set the control-panel shard matrix to 1 to 6, with job names `Node tests (control-panel N/6)`. Concurrency and each shard's setup stay as they are.
- Balance the six shards by measured per-file duration instead of by file count. Node's `--test-shard` splits by index only, so each shard runs the files listed for it in `tools/pr-automation/control-panel-shards.json`, and `tools/pr-automation/control-panel-shards.mjs` refuses a map that lists a file twice or names a missing one. A test file the map does not list runs once in a hashed shard, so new files never fail the shards.
- Derive the shard count in the policy test from the matrix length, so a job name or command that names a different count fails the policy test.
- Update the CI documentation (`docs/ci-build-gates.md`, `docs/development.md`, README CI section) to say six shards.

Nothing changes for people using xrbuild: this changes only how the project is checked.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: the control-panel test files run in six shard jobs instead of four.

## Impact

`.github/workflows/ci.yml`, `tools/pr-automation/ci-policy.test.mjs`, `tools/pr-automation/required.mjs` (comment only), and the three documents above.
