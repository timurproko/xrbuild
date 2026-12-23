## ADDED Requirements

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
