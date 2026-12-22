# ci-build-gate Specification

## Purpose

Defines CI coverage of the public app-delivery targets and negative fixtures that keep completeness and leak verification blocking before artifacts are published.

## Requirements

### Requirement: CI runs public build targets with gates

CI SHALL build the desktop and source targets for the app template and an embedded project on every pull request, without private credentials, and fail on any completeness or leak finding.

#### Scenario: Core change adds a marker to the runtime
- **WHEN** a pull request adds a build-tool marker to a staged runtime file
- **THEN** CI fails and names the file

### Requirement: Gates are proven by negative fixtures

CI SHALL include fixtures that plant a marker, an absolute path and an undeclared file, and SHALL expect each to be refused.

#### Scenario: Gate regression
- **WHEN** a change stops the gate from refusing a planted marker
- **THEN** the negative fixture test fails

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
