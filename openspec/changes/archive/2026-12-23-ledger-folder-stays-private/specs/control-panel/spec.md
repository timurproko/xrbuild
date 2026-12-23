## ADDED Requirements

### Requirement: Cleanup ledger folder stays private

Only the cleanup ledger SHALL create its folder, always private to the current user. A ledger folder that a completed check finds open to others SHALL be set aside unread and replaced by a new private folder at the next ledger write or retry, and none of its rows SHALL be retried or carried over. A check that could not run, or a link, SHALL stay a refusal.

#### Scenario: Wipe on a home with no ledger folder
- **WHEN** `pnpm panel:dev:clean` completes the one-time test-temp migration on a home with no sandbox result to record
- **THEN** its receipt is written to `<home>/.xrb/state/` and no `.xrb/maintenance` folder is created

#### Scenario: Migration recorded where earlier versions kept the receipt
- **WHEN** a completed receipt exists only at `<home>/.xrb/maintenance/test-temp-migration-v1.json`
- **THEN** the migration reports the pass as already complete and checks no temp folder

#### Scenario: Ledger folder inherited access from a second drive's root
- **GIVEN** `.xrb/maintenance` exists and every signed-in user may modify it
- **WHEN** a cleanup outcome is recorded or pending cleanup is retried
- **THEN** that folder is renamed to `maintenance.not-private-<time>-<id>` unread, a new folder open only to the current user takes its place, no executor runs a row from the old ledger, and the new ledger holds only new outcomes

#### Scenario: The privacy check cannot run
- **WHEN** the check of an existing ledger folder fails without reading it, or the folder is a link
- **THEN** the write or retry is refused with the not-private error and the folder is not moved

#### Scenario: Writers race one recovery
- **WHEN** several writers find the same open ledger folder at once
- **THEN** exactly one set-aside folder results, every writer's outcome is recorded in the new private ledger and no staging folder is left

#### Scenario: Files added to a new folder before it was restricted
- **WHEN** a new ledger folder holds entries once its access list is restricted
- **THEN** it does not become the ledger folder and the write is refused
