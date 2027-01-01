# Design

## Context

GitHub Actions uses the workflow's concurrency group to decide which in-progress run can be cancelled. A pull-request run and a manual dispatch on the same branch must not share that group, while two dispatches on the same branch should still replace one another. A rerun must not cancel a newer run in the group.

## Decisions

### Group identity

Keep pull-request runs in `ci-branch-<branch>`. Use `ci-dispatch-<branch>` for a manual dispatch on a non-default branch. Keep a unique `ci-run-<run_id>` group for runs on the default branch and scheduled runs.

### Cancellation

Set `cancel-in-progress` from `github.run_attempt == '1'`. New first attempts can replace an older run in their own group; reruns cannot cancel another active run.

### Verification

Evaluate the workflow's actual group and cancellation expressions in `ci-policy.test.mjs`. Cover a pull request and a dispatch on the same non-default branch, a second dispatch on that branch, first and later attempts, and default-branch run groups.

## Non-goals

Do not change planner job selection, retry handling, required checks, nightly coverage, or the private `.xrbuild/.delivery/ci.json` file.
