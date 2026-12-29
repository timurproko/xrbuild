## RENAMED Requirements

- FROM: `### Requirement: Platform order uses shared position slots`
- TO: `### Requirement: Run and Build own their platform tab orders`

## MODIFIED Requirements

### Requirement: Run and Build own their platform tab orders

The panel SHALL keep separate platform tab orders for Run and Build in the workspace layout. Dragging SHALL change only the originating surface's order, not the selected platforms. An unranked platform SHALL follow ranked platforms in declaration order. A saved platform's position SHALL be retained while it is unavailable.

#### Scenario: Drag across paired surfaces
- **WHEN** the person moves Station first on Build after putting Desktop first on Run
- **THEN** Station is first on Build while Desktop remains first on Run
- **AND** moving a tab on Run does not change the order on Build

#### Scenario: Quick drags and failed save
- **WHEN** two cross-surface drags overlap and the newest save fails
- **THEN** the successful save remains on its own surface and only the unsuccessful edit rolls back to its saved order
- **AND** both last saved orders survive a fresh browser

#### Scenario: Existing workspace without separate orders
- **GIVEN** a workspace with a shared order or older platform-order preferences
- **WHEN** the person opens Run or Build before first reordering that surface
- **THEN** that surface shows the same order as before the upgrade without writing a layout file

### Requirement: Deterministic queued Run and platform transitions

Run save and platform-slot state SHALL expose deterministic data/event transitions with explicit effects. Selected-slot and order queues SHALL preserve confirmed state, pending intent, press/surface-switch identity and rollback ownership. Stale completions SHALL NOT replace newer choices or another project's state. No-op order changes SHALL emit no write.

#### Scenario: Failed press followed by a surface switch
- **WHEN** a Run platform press is followed by a surface switch and its save fails without a newer platform press
- **THEN** the Run slot rolls back to the last confirmed choice and the failed choice cannot be saved again merely by returning to Run
- **AND** a failed Build press puts back no Run slot

#### Scenario: Newer press and stale failure
- **WHEN** a newer platform press occurs before an older save failure completes
- **THEN** the older failure cannot undo the newer intent, and a table-driven event trace produces the same result without real delays

#### Scenario: A press during a conflict rebase
- **WHEN** a platform save gets a conflict, is rebased, and a different platform is pressed before the rebase completes
- **THEN** the rebase settles only the presses it carried, and the newer choice is written afterwards and settled by its own write

#### Scenario: Parent and child field edits
- **WHEN** removing a default deletes a parent object and queued edits subsequently set its child or sibling while a write is pending
- **THEN** the final intended subtree survives merge and acknowledgement rebasing, with rollback affecting only the still-owned failed intent

#### Scenario: Cross-surface order saves
- **WHEN** quick order changes occur across Run and Build with interleaved success, failure and refreshed layout events
- **THEN** their data-only transition trace retains independent orders and ignores stale receipts without affecting selected-slot state

#### Scenario: Presses on both surfaces
- **WHEN** a Run press is followed by a Build press while the first save is pending
- **THEN** the Build press is saved after the first lands, and neither choice replaces the other
