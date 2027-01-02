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

### Requirement: The embedded suite runs once

CI SHALL run `pnpm test:embedded` and its fixtures only in Embedded public boundaries. On a first pull request run the shared planner SHALL select the job only for a changed or directly reached embedded test, or its `native-build.fixture.ts` or `embedded-workflows.fixture.ts` fixture. Embedded public boundaries names no control-panel `*.test.ts` file; the control-panel job runs those.

#### Scenario: Runtime-only change
- **WHEN** a pull request changes only `packages/runtime/` and reaches no test or fixture covered by Embedded public boundaries
- **THEN** its first run skips Embedded public boundaries, even when it selects Node tests

#### Scenario: An embedded fixture changes
- **WHEN** a pull request edits either of the two Embedded public boundaries fixtures
- **THEN** the first run selects Embedded public boundaries

### Requirement: Each control-panel test file has one CI owner

CI SHALL name no control-panel `*.test.ts` file outside the control-panel job, except in the native lane and the two guard files `prerequisite-producer.test.ts` and `user-prerequisite.test.ts`, which the public build job runs ungated. Every test file named in the workflow SHALL exist.

#### Scenario: Moved file named in the public build job
- **WHEN** a pull request names a control-panel `*.test.ts` file in the public build job other than the guard files
- **THEN** the CI policy ownership test fails and names the file

### Requirement: A ready pull request that adds an unarchived change plans no test job

A ready pull request whose head adds a directory under `openspec/changes/` other than `archive` SHALL plan no test job until the delivery bot archives that change. `CI required` SHALL fail while the hold stands. A change already active on the base SHALL NOT hold a pull request.

#### Scenario: Pull request adds an active change
- **WHEN** a ready pull request adds `openspec/changes/<name>/`
- **THEN** no test job runs and `CI required` fails

#### Scenario: Finalization archives the change
- **WHEN** the delivery bot archives the change and pushes its finalization commit
- **THEN** the new head runs its planned jobs and `CI required` reports their result

### Requirement: A push to main skips the heavy jobs when its tree already passed

The shared planner SHALL skip a push to main whose tree already passed in a qualifying green pull request run. When no tested tree matches but a green run tested the merged pull request's change, the checks-only plan SHALL run only always jobs. Otherwise the planner SHALL select reached tests or a full run using its normal main-push policy.

#### Scenario: Merged tree equals the tested tree
- **WHEN** a push to main has the tree of a qualifying green pull request run
- **THEN** the jobs are skipped and `CI required` reports the skip

#### Scenario: Lookup fails
- **WHEN** the merged pull request or its run cannot be read
- **THEN** the planner falls back to the normal main-push plan without treating the merge as already tested

#### Scenario: Green pull request without a tested-tree match
- **WHEN** the planner finds a green run of the merged pull request's change but not a qualifying green run of the same tree
- **THEN** the checks-only plan selects Name guard and skips the other jobs

### Requirement: Manual lanes run one lane and publish no required check

`ci-lanes.yml` SHALL run only on manual dispatch, SHALL take `lane` (native or files), `files` and `rounds` (1 to 10), and SHALL NOT publish a `CI required` check. The files lane SHALL run the named files back to back for the given rounds in one job.

#### Scenario: Native lane dispatched
- **WHEN** a maintainer dispatches `ci-lanes.yml` with `lane` set to native
- **THEN** only the native host steps run and no `CI required` check is published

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

### Requirement: CI scans each produced archive

The public build CI job SHALL extract each ZIP a desktop or source target produced and scan every file in it with the
package check's marker rule, after the target wrote it, and SHALL fail the pull request when any file in it carries the
build tool's name.

#### Scenario: A target writes a marked file after verification
- **WHEN** a produced ZIP holds a file that carries the build tool's name
- **THEN** the public build job fails and names that file

### Requirement: The control-panel and Node suites run in planned jobs

CI SHALL run the selected control-panel test files once across the planned groups and other workspace package tests in Node tests. The shared planner SHALL select Node on a first run only when a configured package or tool test is changed or directly reached, excluding `packages/control-panel/test/`. `CI required` SHALL fail when a planned job failed, was cancelled or was skipped.

#### Scenario: One group fails
- **WHEN** a test in one control-panel group fails on a ready pull request
- **THEN** the other groups still finish and `CI required` fails

#### Scenario: Planned job skipped
- **WHEN** the planner plans the control-panel job to run but it reports skipped
- **THEN** `CI required` fails and names the job

#### Scenario: A panel-only test changes
- **WHEN** a pull request edits an eligible control-panel test without reaching any covered Node test
- **THEN** the first run selects the panel test without starting Node tests

### Requirement: The shared planner selects the control-panel tests of each run

The shared planner SHALL select the control-panel files from `.delivery/ci.json`. A draft SHALL run none. On a normal ready pull request's first run, changed and directly reached test files SHALL fit the shared first-run budget; no smoke list or global input SHALL fill the suite. A conflict merge SHALL run the full control-panel suite, as SHALL the nightly run.

#### Scenario: A docs-only pull request
- **WHEN** a ready pull request changes only documentation that no test reaches
- **THEN** no control-panel group runs, and `CI required` passes if the planned checks pass

#### Scenario: A global input changes
- **WHEN** a ready pull request changes `package.json`
- **THEN** the shared planner reports the global input as left for the nightly without using it to select every test

### Requirement: A failed run reruns only its failed test files

On a fix push, the shared planner SHALL select the prior failed control-panel files and those directly reached by the fix, without adding smoke files. A failed group without a file report SHALL use the previous selection or fall back to the pull request's first-run selection.

#### Scenario: A forced failure is fixed
- **WHEN** a pull request's run fails in one control-panel file and a fix is pushed
- **THEN** the fix run runs that file and the files the fix directly reaches, without any unrelated smoke files

### Requirement: The nightly run records footprints and runs every job

The scheduled run and a manual dispatch SHALL plan every job, including the Host build and tests. In both, each control-panel group, the Node tests and the embedded owner tests SHALL record their test files' footprints, and a browser test's footprint SHALL include the repository files its page was served. The parts SHALL be merged whenever the plan succeeded, even when a test failed; the merged map is the planner's input for later runs.

#### Scenario: Nightly footprints
- **WHEN** the scheduled run completes
- **THEN** a merged footprint map is uploaded for the planner to read

#### Scenario: Dispatched footprints
- **WHEN** a manual dispatch of CI on `main` completes
- **THEN** a merged footprint map is uploaded for the planner to read

#### Scenario: A test group fails
- **WHEN** one control-panel group fails in a scheduled or dispatched run whose plan succeeded
- **THEN** that group's footprint part is still merged and the merged map is uploaded

#### Scenario: Pull request and push runs
- **WHEN** CI runs for a pull request or a push to `main`
- **THEN** no footprints are recorded and no map is merged

#### Scenario: Browser-served modules
- **WHEN** the nightly runs a browser test whose page the panel serves a UI module to
- **THEN** that module's path is in the browser test's footprint, so a change to it reaches the test

#### Scenario: Node and embedded tests
- **WHEN** the nightly runs the Node tests and the embedded owner tests
- **THEN** each of their test files has a footprint of repository paths, with embedded sources named by their repository path rather than their copy

### Requirement: The Host build runs only in the nightly and dispatched runs

The Host build and tests job SHALL be `nightly_only` in `.delivery/ci.json`: it runs in the scheduled run and a manual dispatch, and SHALL be skipped for every pull request and push to `main`.

#### Scenario: A reached pull request
- **WHEN** a pull request changes only `packages/` sources
- **THEN** the Host build and tests job is skipped

#### Scenario: A global input changes
- **WHEN** a pull request changes `package.json`
- **THEN** the Host build and tests job is skipped

#### Scenario: A push to main
- **WHEN** a push to `main` changes any file
- **THEN** the Host build and tests job is skipped

### Requirement: Control-panel groups are balanced by a measured duration map

The planner SHALL balance the control-panel groups by the committed map of measured seconds per test file, and every control-panel group SHALL upload the duration it measured for each file it ran, so the map can be refreshed from any run that ran every file.

#### Scenario: A full plan
- **WHEN** a plan runs every control-panel file
- **THEN** each group's files are balanced by the committed durations, and a file missing from the map counts as the median

#### Scenario: Refreshing the map
- **WHEN** the group duration artifacts of a full run are merged
- **THEN** the committed map lists every file once, with the longer time for a file measured twice

### Requirement: Control-panel test worker stalls fail by name

The control-panel test runner SHALL enforce a deadline for each test file outside the file's event loop, from its worker's start until Node's test runner has finished with the file. If the file exceeds its deadline, the runner SHALL report the file, end its stalled worker or the processes it left holding its output, name them, and record a failure before relying on the CI job deadline. Each group's test step SHALL end before the job limit.

#### Scenario: An active test stops making progress
- **WHEN** a control-panel test worker is still executing at its deadline
- **THEN** the CI log names the stalled file and the failed-file artifact lists it

#### Scenario: A test leaves a resource open after reporting its result
- **WHEN** the worker reaches the deadline without exiting
- **THEN** the group reports a failure for that file instead of waiting for job cancellation

#### Scenario: A file waits for a slot
- **WHEN** every control-panel test slot is occupied
- **THEN** a queued file's deadline does not begin until its worker starts

#### Scenario: A process the file started holds its output
- **WHEN** a file's worker has exited but a process it started still holds its output at the deadline
- **THEN** the runner ends that process, the CI log and the failed-file artifact name the file and the ended process,
  and the files queued after it run

#### Scenario: A group runs past its step limit
- **WHEN** a control-panel group's test step reaches its limit
- **THEN** the step fails before the job limit, the job uploads its failed tests and GitHub keeps its log

### Requirement: Failed-file retries use the current default branch without moving the pull request

A ready pull request's failed CI run SHALL be retried by re-running all jobs of that same pull request run, not by a manual dispatch. The shared planner SHALL select only the failed files recorded in the configured control-panel test step and test them on a verified merge of the unchanged head with the live default branch. That attempt's own `CI required` job SHALL pass only after those files pass and the snapshot is still current.

#### Scenario: An eligible control-panel file failed
- **WHEN** all jobs of a pull request run are re-run and its completed first attempt failed only in the configured control-panel test step
- **THEN** the new attempt runs only the files in the failed group reports, on a merge of the unchanged head with the live default branch, and publishes no footprints
- **AND** a passing attempt satisfies `CI required` through its own native job without changing the branch or protection

#### Scenario: The first attempt's artifacts are no longer served
- **WHEN** GitHub no longer serves the first attempt's plan or a failed group's report
- **THEN** the planner reads them from the first attempt's verified `CI required` job log and holds them to the same checks as artifacts
- **AND** evidence missing or incomplete in both places refuses the retry

#### Scenario: The retry cannot certify the pull request
- **WHEN** the shared planner refuses the retry, a selected test fails again, or the head or base changes before `CI required` verifies the attempt
- **THEN** that attempt's `CI required` fails and no separate run replaces it

#### Scenario: Manual CI runs without a retry request
- **WHEN** the CI workflow is dispatched manually
- **THEN** it takes no failed run ID and retains the existing full plan, footprint recording, and aggregate check

### Requirement: Name guard runs the quick repository-wide checks

The shared planner SHALL treat Name guard as an always and light job. After a full frozen workspace install it SHALL run TypeScript, temporary-folder usage, file size and module-boundary checks, in addition to the name guard, vendored verification and OpenSpec validation.

#### Scenario: An unrelated pull request exceeds the file-size budget
- **WHEN** a ready pull request exceeds a core file's size limit but reaches no Node, Embedded or control-panel test
- **THEN** Name guard runs the file-size check, names the file and blocks `CI required`

#### Scenario: A draft reaches no tests
- **WHEN** the planner produces a light plan for a draft pull request
- **THEN** Name guard still runs, without selecting Node, Embedded or control-panel tests

### Requirement: Branch dispatches cannot cancel pull-request runs
CI SHALL place pull-request runs in `ci-branch-<branch>` groups and manual dispatches on non-default branches in `ci-dispatch-<branch>` groups. A first attempt SHALL cancel an in-progress run in its group; a rerun SHALL NOT. Default-branch events SHALL use per-run groups.

#### Scenario: Dispatch on a branch with a pull request
- **WHEN** a maintainer dispatches CI on a non-default branch that also has a pull request
- **THEN** the dispatch uses `ci-dispatch-<branch>` and cannot cancel the pull-request run in `ci-branch-<branch>`
- **AND** a later dispatch on the same branch can replace the earlier dispatch

#### Scenario: A rerun starts while another run is active
- **WHEN** a run has `run_attempt` greater than 1
- **THEN** it does not cancel an in-progress run in its group

#### Scenario: Default-branch runs remain independent
- **WHEN** CI runs on the default branch or on a schedule
- **THEN** each run uses a unique `ci-run-<run_id>` group

### Requirement: The Dev launcher is built only where its test runs

CI SHALL compile `native/dev-launcher` only for a control-panel group or named-files dispatch that runs `dev-launcher.test.ts`, and nightly bisect SHALL build it inside the bisect command for that test, leaving setup failures distinct. The test SHALL name the launcher's sources in literal `new URL(..., import.meta.url)` calls so that a native-only change selects it.

#### Scenario: A launcher-only change
- **WHEN** a pull request changes only `native/dev-launcher/main.cpp`
- **THEN** the planner selects `dev-launcher.test.ts` and its group builds the launcher

### Requirement: Folder-reading tests declare the paths they read

The planner SHALL read `reads` from `.delivery/ci.json`, mapping each test file or glob to the repository path globs it reads without importing them. A changed file that one of those globs matches SHALL select that test in a first run and its fix rounds, within the first-run minute limit. Once `reads` exists, every test file that calls `readdir`, `opendir` or `glob` SHALL match an entry, and an empty list SHALL mean it lists only its own scratch folders.

#### Scenario: A changed folder a test walks

- **WHEN** a pull request changes a file under a folder that a test declares in `reads`
- **THEN** the first run selects that test, and it runs whole when it is a whole job

#### Scenario: A folder-listing test with no entry

- **WHEN** a test file calls `readdir` and matches no `reads` key
- **THEN** the plan fails before any test runs

### Requirement: A whole job reached only through reads counts its measured duration

A whole job with `covers` that a first run reaches only through `reads` SHALL count against the first-run minute limit, using `jobs.<id>.duration_seconds` when the job declares it and the sum of its covered files otherwise.

#### Scenario: The Node tests job reached through reads

- **WHEN** a pull request changes a path that a Node test declares in `reads`
- **THEN** the plan counts the Node tests job at its declared duration against the limit

### Requirement: Folder-reading tests that a whole job would cover run in the always job

A test with a `reads` entry that the Node tests job would otherwise cover SHALL be excluded from that job's covers and run in the Name guard job on every pull request, so a change to what it reads never runs the whole job. The test SHALL keep its rule and limits.

#### Scenario: A change under a folder that a Node test reads

- **WHEN** a pull request changes a file under a folder that a Node test declares in `reads`
- **THEN** the Name guard job runs that test, and the Node tests job does not run for it alone
