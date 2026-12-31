## ADDED Requirements

### Requirement: Name guard runs the quick repository-wide checks

The shared planner SHALL treat Name guard as an always and light job. After a full frozen workspace install it SHALL run TypeScript, temporary-folder usage, file size and module-boundary checks, in addition to the name guard, vendored verification and OpenSpec validation.

#### Scenario: An unrelated pull request exceeds the file-size budget
- **WHEN** a ready pull request exceeds a core file's size limit but reaches no Node, Embedded or control-panel test
- **THEN** Name guard runs the file-size check, names the file and blocks `CI required`

#### Scenario: A draft reaches no tests
- **WHEN** the planner produces a light plan for a draft pull request
- **THEN** Name guard still runs, without selecting Node, Embedded or control-panel tests

## MODIFIED Requirements

### Requirement: The embedded suite runs once

CI SHALL run `pnpm test:embedded` and its fixtures only in Embedded public boundaries. On a first pull request run the shared planner SHALL select the job only for a changed or directly reached embedded test, or its `native-build.fixture.ts` or `embedded-workflows.fixture.ts` fixture. Embedded public boundaries names no control-panel `*.test.ts` file; the control-panel job runs those.

#### Scenario: Runtime-only change
- **WHEN** a pull request changes only `packages/runtime/` and reaches no test or fixture covered by Embedded public boundaries
- **THEN** its first run skips Embedded public boundaries, even when it selects Node tests

#### Scenario: An embedded fixture changes
- **WHEN** a pull request edits either of the two Embedded public boundaries fixtures
- **THEN** the first run selects Embedded public boundaries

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
