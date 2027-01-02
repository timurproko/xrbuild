## ADDED Requirements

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
