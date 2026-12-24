# Proposal

## Why

The nightly CI run already runs every job, including the Host build and tests lane and the control-panel shards. It failed in six of seven recent nights, but a failure only appeared in the Actions list, and its evidence had to be collected by hand before anyone could start a fix. Nightly triage, which opens a fix pull request from a failure, exists but has never run.

## What Changes

- Enable the Nightly triage workflow after merge, so each failed scheduled run on main opens or comments on one draft `fix/nightly-<date>` pull request labelled `nightly-failure`. It never merges, marks ready or arms auto-merge.
- The triage summary names every failing test file and test name per failing job, the last 40 log lines of each failing job, links to the run and job logs, and the merges on main since the last green nightly. The pull request body carries the same evidence.
- A bisect job, on Windows and bounded to 40 minutes, bisects up to five failing test files between the last green nightly and the failing commit, running each file alone. It comments the first failing merge, or that the bisect was inconclusive.
- Every failing test job uploads a `failed-tests-<job>` artifact with `failed-tests.json` (file, test name and job) for later automation.
- Update `docs/ci-build-gates.md`, the README CI section and the `ci-build-gate` spec.

Nothing changes for people using xrbuild: this changes only how the project is checked and how its nightly failures are triaged.

## Capabilities

### Modified Capabilities

- `ci-build-gate`: the scheduled run is the full regression, and each of its failures starts a triage pull request with its failing tests, log lines and bisect result.
