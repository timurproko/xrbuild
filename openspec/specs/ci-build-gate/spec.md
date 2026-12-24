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

CI SHALL include fixtures that plant a marker, the build tool's short name on its own, an absolute path and an
undeclared file, and SHALL expect each to be refused.

#### Scenario: Gate regression
- **WHEN** a change stops the gate from refusing a planted marker
- **THEN** the negative fixture test fails

#### Scenario: Short name planted
- **WHEN** a fixture plants the short name as a library export or as a JSON key
- **THEN** the gate refuses it and names the file

### Requirement: The Node suite runs in parallel jobs

CI SHALL run every control-panel test file once, in six shard jobs, and the other packages' tests in Node tests. The shard jobs SHALL run for a Node selection, as the Node tests job does. `CI required` SHALL fail when a selected shard job failed, was cancelled or was skipped.

#### Scenario: One shard fails
- **WHEN** a test in one control-panel shard fails on a ready pull request
- **THEN** the other shards still finish and `CI required` fails

#### Scenario: Shard job skipped although selected
- **WHEN** the Node selection is true but the shard job reports skipped
- **THEN** `CI required` fails and names the job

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

### Requirement: Drafts run no control-panel shard job

A draft pull request SHALL run the public build job with only its producer pin, user-prerequisite contract and public-build fixture, and SHALL run no control-panel shard job.

#### Scenario: Draft pull request
- **WHEN** a draft pull request changes packages in the Node selection
- **THEN** the control-panel shard jobs are skipped and the public build job still runs

### Requirement: A ready pull request that adds an unarchived change runs only the light jobs

A ready pull request whose head adds a directory under `openspec/changes/` other than `archive` SHALL run only Changes, Name guard and Public build until the delivery bot archives that change. `CI required` SHALL fail with `waiting for OpenSpec finalization` while the hold stands. A change already active on the base SHALL NOT hold a pull request.

#### Scenario: Pull request adds an active change
- **WHEN** a ready pull request adds `openspec/changes/<name>/`
- **THEN** the Node, control-panel and embedded jobs are skipped and `CI required` fails with `waiting for OpenSpec finalization`

#### Scenario: Finalization archives the change
- **WHEN** the delivery bot archives the change and pushes its finalization commit
- **THEN** the new head runs the heavy jobs and `CI required` reports their result

### Requirement: A push to main skips the heavy jobs when its tree already passed

A pull request SHALL upload the tree of its checked-out merge commit. A push to main SHALL skip the Node, control-panel and embedded jobs only when the tree of its merged pull request's newest qualifying run equals the tree of the push. A qualifying run is one whose `CI required` and every heavy job succeeded and whose tree was uploaded. A failed lookup SHALL run every job.

#### Scenario: Merged tree equals the tested tree
- **WHEN** a push to main has the tree the pull request run passed
- **THEN** the heavy jobs are skipped and `CI required` reports `tree passed in run N`

#### Scenario: Lookup fails
- **WHEN** the merged pull request or its run cannot be read
- **THEN** every heavy job runs

### Requirement: Manual lanes run one lane and publish no required check

`ci-lanes.yml` SHALL run only on manual dispatch, SHALL take `lane` (native or files), `files` and `rounds` (1 to 10), and SHALL NOT publish a `CI required` check. The files lane SHALL run the named files back to back for the given rounds in one job.

#### Scenario: Native lane dispatched
- **WHEN** a maintainer dispatches `ci-lanes.yml` with `lane` set to native
- **THEN** only the native host steps run and no `CI required` check is published

### Requirement: The mesh supervisor build is cached on its inputs

Each control-panel shard SHALL restore the mesh supervisor build with `actions/cache`, keyed on `native/mesh-supervisor/**` and `native/cmake/**`, and SHALL run the configure and build steps only on a cache miss.

#### Scenario: Supervisor source changes
- **WHEN** a file under `native/mesh-supervisor/` or `native/cmake/` changes
- **THEN** the cache key changes and the shards build the supervisor again

### Requirement: The scheduled run is the full regression and each failure opens a fix pull request

The scheduled CI run on main SHALL run every job, including the Host build and tests lane and the control-panel shards. A failed scheduled run SHALL open or comment on one draft pull request `fix/nightly-<date>` labelled `nightly-failure`, whose evidence names each failing test file and test name per job and carries the last 40 log lines of each failing job. Nightly triage SHALL never merge, mark ready or arm auto-merge.

#### Scenario: A failed night opens a draft with its failing tests
- **WHEN** a scheduled run on main fails in a job that names a failing test
- **THEN** a draft pull request labelled `nightly-failure` names that test file, line and test, and carries the job's last 40 log lines

#### Scenario: A repeat failure comments on the open pull request
- **WHEN** a scheduled run fails while a `nightly-failure` pull request is open
- **THEN** the evidence is posted as a comment on that pull request, and no second pull request opens

### Requirement: A new nightly failure bisects its failing test files

A newly opened nightly fix pull request SHALL bisect up to five failing test files between the last green scheduled run and the failing commit, running only each file, in one Windows job bounded to 40 minutes. The comment SHALL name the first failing merge for each file, or say that the bisect was inconclusive and why. A file that does not fail at the failing commit, or does not pass at the green one, SHALL be reported inconclusive without bisecting.

#### Scenario: A file breaks at one merge
- **WHEN** a failing test file passes at the green commit and fails at the failing commit
- **THEN** the comment names the first failing merge for that file

#### Scenario: The deadline passes
- **WHEN** the shared 40-minute bound passes before a file's bisect ends
- **THEN** the comment says that file's bisect was inconclusive

### Requirement: Failing test jobs upload failed-tests.json

Every test job that fails SHALL upload an artifact `failed-tests-<job>` containing `failed-tests.json`, which lists for each record the job and the failing test's file, line and name. A job whose failure names no node test SHALL upload one record naming the job.

#### Scenario: A failing node test
- **WHEN** a node test named in the test runner's failing tests block fails in a job
- **THEN** that job's artifact lists the test's file, line and name

### Requirement: CI scans each produced archive

The public build CI job SHALL extract each ZIP a desktop or source target produced and scan every file in it with the
package check's marker rule, after the target wrote it, and SHALL fail the pull request when any file in it carries the
build tool's name.

#### Scenario: A target writes a marked file after verification
- **WHEN** a produced ZIP holds a file that carries the build tool's name
- **THEN** the public build job fails and names that file
