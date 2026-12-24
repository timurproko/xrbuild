## RENAMED Requirements

- FROM: `### Requirement: A ready pull request that adds an unarchived change runs only the light jobs`
- TO: `### Requirement: A ready pull request that adds an unarchived change plans no test job`

## MODIFIED Requirements

### Requirement: The embedded suite runs once

CI SHALL run `pnpm test:embedded` and the embedded fixtures only in Embedded public boundaries, and SHALL select that job for every path that selects Node tests. Embedded public boundaries names no control-panel `*.test.ts` file; the control-panel job runs those.

#### Scenario: Runtime-only change
- **WHEN** a pull request changes only `packages/runtime/`
- **THEN** Embedded public boundaries runs the embedded suite

### Requirement: Each control-panel test file has one CI owner

CI SHALL name no control-panel `*.test.ts` file outside the control-panel job, except in the native lane and the two guard files `prerequisite-producer.test.ts` and `user-prerequisite.test.ts`, which the public build job runs ungated. Every test file named in the workflow SHALL exist.

#### Scenario: Moved file named in the public build job
- **WHEN** a pull request names a control-panel `*.test.ts` file in the public build job other than the guard files
- **THEN** the CI policy ownership test fails and names the file

### Requirement: The mesh supervisor build is cached on its inputs

Each control-panel group SHALL restore the mesh supervisor build with `actions/cache`, keyed on `native/mesh-supervisor/**` and `native/cmake/**`, and SHALL run the configure and build steps only on a cache miss.

#### Scenario: Supervisor source changes
- **WHEN** a file under `native/mesh-supervisor/` or `native/cmake/` changes
- **THEN** the cache key changes and the control-panel groups build the supervisor again

### Requirement: The scheduled run is the full regression and each failure opens a fix pull request

The scheduled CI run on main SHALL plan every job, including the Host build and tests lane and every control-panel group. A failed scheduled run SHALL open or comment on one draft pull request `fix/nightly-<date>` labelled `nightly-failure`, whose evidence names each failing test per job, carries the failed steps and the last 40 log lines of each failing job, and lists the merges since the last green night. Nightly triage SHALL never merge, mark ready or arm auto-merge.

#### Scenario: A failed night opens a draft with its failing tests
- **WHEN** a scheduled run on main fails in a job that names a failing test
- **THEN** a draft pull request labelled `nightly-failure` names that test, and carries the job's failed steps and last 40 log lines

#### Scenario: A repeat failure comments on the open pull request
- **WHEN** a scheduled run fails while a `nightly-failure` pull request is open
- **THEN** the evidence is posted as a comment on that pull request, and no second pull request opens

### Requirement: Failing test jobs upload failed-tests.json

Every test job that fails SHALL upload `failed-tests.json` as an artifact `failed-tests-<job>`, with the failing files for the nightly bisect and one record per failing test. Each control-panel group SHALL upload its records under its own name.

#### Scenario: A failing node test
- **WHEN** a node test named in the test runner's failing tests block fails in a job
- **THEN** the job uploads `failed-tests.json` listing that test's file once in `files` and its file, line and name in `records`

#### Scenario: A job names no node test
- **WHEN** a job fails without a named node test
- **THEN** the job lists no file and uploads one record naming the job

#### Scenario: Two control-panel groups fail
- **WHEN** two control-panel groups fail in one run
- **THEN** each group's failed-test record uploads under its own artifact name, `failed-test-names-control-panel-<group>`, and the planner's rerun record under `failed-tests-<job>-<group>`

### Requirement: A push to main skips the heavy jobs when its tree already passed

A push to main SHALL plan with the shared planner's `main_push` mode: the tests its merge reaches, or every test when configured so. It SHALL skip the heavy jobs only when the merged pull request's newest qualifying run tested the same tree. A failed lookup SHALL plan more tests, never fewer.

#### Scenario: Merged tree equals the tested tree
- **WHEN** a push to main has the tree the pull request run passed
- **THEN** the heavy jobs are skipped and `CI required` reports the skip

#### Scenario: Lookup fails
- **WHEN** the merged pull request or its run cannot be read
- **THEN** the planner plans more tests and the heavy jobs are not skipped

### Requirement: A ready pull request that adds an unarchived change plans no test job

A ready pull request whose head adds a directory under `openspec/changes/` other than `archive` SHALL plan no test job until the delivery bot archives that change. `CI required` SHALL fail while the hold stands. A change already active on the base SHALL NOT hold a pull request.

#### Scenario: Pull request adds an active change
- **WHEN** a ready pull request adds `openspec/changes/<name>/`
- **THEN** no test job runs and `CI required` fails

#### Scenario: Finalization archives the change
- **WHEN** the delivery bot archives the change and pushes its finalization commit
- **THEN** the new head runs its planned jobs and `CI required` reports their result

### Requirement: A new nightly failure bisects its failing test files

Every failed scheduled run on main that has an earlier green scheduled run SHALL bisect up to five failing test files between that green run and the failing commit, running only each file, in the Windows triage job, bounded to 40 minutes. The triage comment SHALL name the first failing merge for each file, or say that the bisect was inconclusive and why. A file that does not fail at the failing commit, or does not pass at the green one, SHALL be reported inconclusive without bisecting.

#### Scenario: A file breaks at one merge
- **WHEN** a failing test file passes at the green commit and fails at the failing commit
- **THEN** the comment names the first failing merge for that file

#### Scenario: A repeat failure is bisected
- **WHEN** a scheduled run fails while a `nightly-failure` pull request is open
- **THEN** the triage comment on that pull request bisects the failing files the same way

#### Scenario: The deadline passes
- **WHEN** the shared 40-minute bound passes before a file's bisect ends
- **THEN** the comment says that file's bisect was inconclusive

## REMOVED Requirements

### Requirement: Drafts run no control-panel shard job

### Requirement: The Node suite runs in parallel jobs

## ADDED Requirements

### Requirement: The control-panel and Node suites run in planned jobs

CI SHALL run every control-panel test file once, across the planned groups of the control-panel job, and the other packages' tests in Node tests. The shared planner SHALL plan both jobs from `.delivery/ci.json`. `CI required` SHALL fail when a planned job failed, was cancelled or was skipped.

#### Scenario: One group fails
- **WHEN** a test in one control-panel group fails on a ready pull request
- **THEN** the other groups still finish and `CI required` fails

#### Scenario: Planned job skipped
- **WHEN** the planner plans the control-panel job to run but it reports skipped
- **THEN** `CI required` fails and names the job

### Requirement: The shared planner selects the control-panel tests of each run

The control-panel tests SHALL be selected by the shared planner from `.delivery/ci.json`. A draft SHALL run none of them. A ready pull request SHALL run the test files its change reaches, the failed files of its previous completed run and the smoke list. The smoke list SHALL run only with a control-panel job the plan runs. A global input SHALL select the full set of every job a pull request plans. The control-panel job SHALL run at most 4 groups on a pull request and at most 6 on the nightly.

#### Scenario: A docs-only pull request
- **WHEN** a ready pull request changes only `docs/`
- **THEN** no control-panel group runs, the smoke list does not run, and `CI required` passes

#### Scenario: A global input changes
- **WHEN** a ready pull request changes `package.json`
- **THEN** every planned job runs its full set

### Requirement: A failed run reruns only its failed test files

A pull request whose previous completed run failed SHALL run that run's failed test files (from its `failed-tests-<job>-<group>` artifacts), the files its fix reaches and the smoke list.

#### Scenario: A forced failure is fixed
- **WHEN** a pull request's run fails in one control-panel file and a fix is pushed
- **THEN** the fix run runs that file, the files the fix reaches and the smoke list

### Requirement: The nightly run records footprints and runs every job

The scheduled run SHALL plan every job, including the Host build and tests, and each control-panel group SHALL record its test files' footprints; the merged map is the planner's input for the next run. A manual dispatch SHALL plan every job and record no footprints.

#### Scenario: Nightly footprints
- **WHEN** the scheduled run completes
- **THEN** a merged footprint map is uploaded for the planner to read

### Requirement: The Host build runs only in the nightly and dispatched runs

The Host build and tests job SHALL be `nightly_only` in `.delivery/ci.json`: it runs in the scheduled run and a manual dispatch, and SHALL be skipped for a pull request, for a change to a global input and for a push to `main`.

#### Scenario: A reached pull request
- **WHEN** a pull request changes only `packages/` sources
- **THEN** the Host build and tests job is skipped

#### Scenario: A global input changes
- **WHEN** a pull request changes `package.json`
- **THEN** the Host build and tests job is skipped and the other planned jobs run their full set

#### Scenario: A push to main
- **WHEN** a push to `main` changes any file
- **THEN** the Host build and tests job is skipped
