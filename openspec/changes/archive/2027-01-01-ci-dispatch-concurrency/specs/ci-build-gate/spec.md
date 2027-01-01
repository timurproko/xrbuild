# CI Build Gate Specification

## ADDED Requirements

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
