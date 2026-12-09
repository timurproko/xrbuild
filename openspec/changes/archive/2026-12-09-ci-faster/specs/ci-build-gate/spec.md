## ADDED Requirements

### Requirement: The Node suite runs in parallel jobs

CI SHALL run the control-panel tests in four shard jobs and the other packages' tests in Node tests, so every test that ran in one job still runs once. `CI required` SHALL fail when a selected shard job failed, was cancelled or was skipped.

#### Scenario: One shard fails
- **WHEN** a test in one control-panel shard fails on a ready pull request
- **THEN** the other shards still finish and `CI required` fails

#### Scenario: Shard job skipped although selected
- **WHEN** the Node selection is true but the shard job reports skipped
- **THEN** `CI required` fails and names the job

### Requirement: The embedded suite runs once

CI SHALL run `pnpm test:embedded` only in Embedded public boundaries, and SHALL select that job for every path that selects Node tests.

#### Scenario: Runtime-only change
- **WHEN** a pull request changes only `packages/runtime/`
- **THEN** Embedded public boundaries runs the embedded suite
