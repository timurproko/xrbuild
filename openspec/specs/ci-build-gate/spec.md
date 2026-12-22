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

CI SHALL run every control-panel test file once, in four shard jobs, and the other packages' tests in Node tests. The shard jobs SHALL run for a Node selection or an Embedded selection, because a native-host-only change selects Embedded without Node tests. `CI required` SHALL fail when a selected shard job failed, was cancelled or was skipped.

#### Scenario: One shard fails
- **WHEN** a test in one control-panel shard fails on a ready pull request
- **THEN** the other shards still finish and `CI required` fails

#### Scenario: Shard job skipped although selected
- **WHEN** the Node selection is true but the shard job reports skipped
- **THEN** `CI required` fails and names the job

#### Scenario: Native-host-only change
- **WHEN** a pull request changes only `native/host/` sources
- **THEN** the Embedded selection runs, the four control-panel shards run, and `CI required` requires them

### Requirement: The embedded suite runs once

CI SHALL run `pnpm test:embedded` and the embedded fixtures only in Embedded public boundaries, and SHALL select that job for every path that selects Node tests. Embedded public boundaries names no control-panel `*.test.ts` file; the shards run those.

#### Scenario: Runtime-only change
- **WHEN** a pull request changes only `packages/runtime/`
- **THEN** Embedded public boundaries runs the embedded suite

### Requirement: Each control-panel test file has one CI owner

CI SHALL name no control-panel `*.test.ts` file outside the shard jobs, except in the native lane and the two guard files `prerequisite-producer.test.ts` and `user-prerequisite.test.ts`, which the public build job runs ungated. Every test file named in the workflow SHALL exist.

#### Scenario: Moved file named in the public build job
- **WHEN** a pull request names a control-panel `*.test.ts` file in the public build job other than the guard files
- **THEN** the CI policy ownership test fails and names the file

### Requirement: Drafts run no control-panel browser test

A draft pull request SHALL run the public build job with only its producer pin, user-prerequisite contract and public-build fixture, and SHALL run no control-panel shard job.

#### Scenario: Draft pull request
- **WHEN** a draft pull request changes packages in the Node selection
- **THEN** the control-panel shard jobs are skipped and the public build job still runs
