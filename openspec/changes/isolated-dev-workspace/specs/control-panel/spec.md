## ADDED Requirements

### Requirement: Isolated development workspace launch

An explicit development command SHALL run the current core against an isolated copy of an existing workspace's plugins, settings, built native assets, declared installed hand-processing runtimes and projects. It SHALL NOT change the source installation, its Git state or an existing panel. Update SHALL be refused in this mode. Development settings and generated state SHALL stay local, without automatic write-back.

#### Scenario: Existing workspace with installed integrations

- **WHEN** a developer launches an isolated panel from a worktree using an existing workspace
- **THEN** its plugin and project catalogs include the copied workspace entries, compatible installed assets remain discoverable, and its settings writes affect only the snapshot

#### Scenario: Unsafe destination or links

- **WHEN** the snapshot overlaps its source or contains links escaping the copied storage
- **THEN** preparation refuses without changing the source or replacing an existing snapshot

#### Scenario: Another panel is running

- **WHEN** the selected port is occupied
- **THEN** the development command refuses without stopping, switching or opening that panel

#### Scenario: Update requested

- **WHEN** Update is requested from a snapshot panel
- **THEN** it refuses before fetching, pulling or rebuilding either repository and directs the developer to explicit snapshot refresh

### Requirement: Development snapshot freshness and reuse

Ordinary development launches SHALL reuse existing snapshot files and development settings without recopying assets. The command SHALL warn when source plugins differ from the captured snapshot. One explicit refresh flag SHALL replace the snapshot from the source while retaining the previous development state as a backup. Refresh SHALL refuse while that snapshot's panel is running.

#### Scenario: Relaunch unchanged snapshot

- **WHEN** a prepared snapshot is launched again without refresh
- **THEN** existing settings and asset files remain unchanged and no workspace or runtime payload is recopied

#### Scenario: Source plugin changes

- **WHEN** source plugin files are added, removed or changed since preparation
- **THEN** the command prints a stale-snapshot warning naming the refresh flag, without automatically replacing development edits

#### Scenario: Explicit refresh

- **WHEN** the developer supplies the refresh flag while the snapshot is idle
- **THEN** the command prepares current source content, retains the old snapshot at a reported backup path and starts the refreshed copy
