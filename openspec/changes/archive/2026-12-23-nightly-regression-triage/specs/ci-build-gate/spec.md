## ADDED Requirements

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
