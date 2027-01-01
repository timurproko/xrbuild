# Proposal

## Why
A branch dispatch shares its concurrency group with that branch's pull request and can cancel the pull request's required run. Reruns also need to avoid cancelling another active run.

## What Changes
- Give manual dispatches on non-default branches their own `ci-dispatch-<branch>` group and allow only first attempts to cancel an in-progress run.
- Update the CI policy test to cover dispatch isolation and rerun cancellation.

## Capabilities

### Modified Capabilities
- `ci-build-gate`: CI run concurrency groups and cancellation behavior.

## Impact
`.github/workflows/ci.yml`, `tools/pr-automation/ci-policy.test.mjs`, and the `ci-build-gate` specification.
