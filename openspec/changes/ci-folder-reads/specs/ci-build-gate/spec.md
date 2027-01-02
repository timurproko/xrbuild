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
