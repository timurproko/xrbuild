## MODIFIED Requirements

### Requirement: Explicit cleanup includes repository-owned scratch runs

The development wipe command SHALL also list and remove eligible xrbuild-owned run children below the documented fallback and current workflow scratch, with the same containment, size accounting and lock refusal or skip rules. It SHALL preserve workflow task roots/markers, foreign or unknown ownership and unmarked historical scratch folders.

#### Scenario: Idle owned test output remains
- **WHEN** explicit cleanup finds an idle marked xrbuild run in an authorized scratch parent
- **THEN** it lists its size and removes only that child, including kept debugging output when explicitly wiped

#### Scenario: A scratch child is live or ownership is uncertain
- **WHEN** a selected run remains live or its ownership/process evidence is uncertain
- **THEN** default cleanup refuses before deletion or skip mode leaves the whole child with a named diagnostic

#### Scenario: Historical unmanaged drive-root output exists
- **WHEN** old drive-root or personal scratch lacks the new run ownership marker
- **THEN** this command does not adopt or delete it; one-off recovery requires separate named-path authorization

#### Scenario: Exited process id that Windows will not open
- **WHEN** explicit cleanup finds a run whose recorded process id Windows refuses to open and the running processes do not list that id
- **THEN** it removes the run when the running processes do not list the id, keeps it when they do, and keeps it when the process listing fails
