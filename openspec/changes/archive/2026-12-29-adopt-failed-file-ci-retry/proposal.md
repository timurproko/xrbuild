## Why

Re-running failed Actions jobs reuses the original checkout, and the manual files lane does not satisfy the required CI check. The shared planner now offers a retry that tests reported failures against the current default branch without pushing to the pull request.

## What Changes

- Opt the existing CI workflow into the shared failed-file retry, limited to recorded control-panel shard failures.
- Keep normal CI, the independent Delivery check, and the existing branch protection unchanged.
- Document the dispatch and verify GitHub's protected-check decision on a disposable pull request after rollout.

## Capabilities

### New Capabilities

### Modified Capabilities

- `ci-build-gate`: Add a failed-file dispatch for a ready pull request's unchanged head.

## Impact

The change affects the CI workflow, its shared planner configuration, and contributor guidance. It does not change application behavior or introduce a repository-specific planner or check publisher.
