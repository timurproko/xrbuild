## REMOVED Requirements

### Requirement: Drafts run no control-panel shard job

### Requirement: A ready pull request that adds an unarchived change runs only the light jobs

### Requirement: A push to main skips the heavy jobs when its tree already passed

## ADDED Requirements

### Requirement: The shared planner selects the control-panel tests of each run

The control-panel tests SHALL be selected by the shared planner from `.delivery/ci.json`. A draft SHALL run none of them. A ready pull request SHALL run the test files its change reaches, the failed files of its previous completed run, and the smoke list. A global input SHALL select the full set. Each group SHALL run at most the configured number of groups per run: 4 on a pull request and 6 on the nightly.

#### Scenario: A docs-only pull request
- **WHEN** a ready pull request changes only `docs/`
- **THEN** no control-panel group runs and `CI required` passes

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

### Requirement: The Host build runs only in a full plan

The Host build and tests job SHALL run only when the plan selects every job: the scheduled run, a manual dispatch or a change to a global input.

#### Scenario: A reached pull request
- **WHEN** a pull request changes only `packages/` sources
- **THEN** the Host build and tests job is skipped
