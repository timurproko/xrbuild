# Spec Delta

## ADDED Requirements

### Requirement: Plugin setup byte counts keep one line per step

A plugin setup's byte count SHALL be logged once per whole percent, and the job log SHALL keep it as one line of its step that updates in place: the next count of the same step, bytes or items, SHALL replace it. Item counts after an item count, and every other line, SHALL be kept as they came. The job and its open pages SHALL apply the same rule.

#### Scenario: A download reported per chunk
- **WHEN** a setup reports a 53.3 MB download in 64 KiB chunks
- **THEN** core logs one byte count per whole percent, at most 101
- **AND** the setup dialog and the Jobs drawer show one download line that ends as `download: 53.3 MB of 53.3 MB (100%)`

#### Scenario: A package step closed by its item count
- **WHEN** the package step reports polled byte counts and then `packages: 12 of 12 (100%)`
- **THEN** the log keeps one packages line, which reads `packages: 12 of 12 (100%)`

#### Scenario: A self-check names each module
- **WHEN** a self-check reports one item count per module it imports
- **THEN** each module keeps its own line

#### Scenario: Another step or line in between
- **WHEN** a byte count follows a byte count of another step, or any other line
- **THEN** it starts a new line, and the earlier line stays as it was
