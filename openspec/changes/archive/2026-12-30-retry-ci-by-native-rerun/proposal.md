## Why

The CI workflow's manual dispatch still offers a failed run ID, and the contributor guide tells maintainers to retry failed control-panel files that way. The shared planner now refuses that dispatch, because a separate run on the default branch cannot replace a pull request's own failed `CI required`. The supported retry is GitHub's **Re-run all jobs** on the failed pull request run.

## What Changes

- Remove the obsolete `retry_run` dispatch input and the workflow wiring that only it used, so a manual dispatch is always the full run.
- Document the native retry: the unchanged head, the reported-file selection, the verified merge with current `main`, the job-log fallback for lost first-attempt evidence and the refusal conditions.
- Keep the required `CI required` check, the independent Delivery check and the branch rules unchanged.

## Capabilities

### New Capabilities

### Modified Capabilities

- `ci-build-gate`: Failed-file retries come from re-running all jobs of the failed pull request run, and a manual dispatch takes no retry input.

## Impact

The CI workflow, its policy tests, `docs/ci-build-gates.md` and the README's CI summary. Application behavior, the shared planner and branch protection are unchanged.
