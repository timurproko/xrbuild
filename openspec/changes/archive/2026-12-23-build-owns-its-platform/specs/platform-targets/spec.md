## RENAMED Requirements

- FROM: `### Requirement: Run and Build share the selected platform slot`
- TO: `### Requirement: Run and Build choose their platform separately`

## MODIFIED Requirements

### Requirement: Run and Build choose their platform separately

Run SHALL keep the selected slot (Desktop, Headset, or Browser). Build SHALL keep the app's own build target (Desktop, Station, Headset). Neither choice SHALL change the other. Lower Settings SHALL read the Run platform on Run and Publish, and on Build the platform the build target runs as. Preset operations SHALL NOT select a platform.

#### Scenario: Switch surface after choosing a platform
- **WHEN** the person selects Browser on Run and Station on Build, then switches surface and reloads
- **THEN** Run still shows Browser and Build still shows Station
- **AND** the Run platform is not saved by the Build choice, and the build target is not saved by the Run choice

#### Scenario: Build shows the Desktop tabs for Station
- **WHEN** Station or Desktop is the build target while Run is on Browser
- **THEN** the Runtime card on Build shows Desktop's tabs, including Debug, Render and Hands, from its first frame and after reload
- **AND** an edit there is saved to Desktop's values, and Build and Export package them with the Debug overlay

#### Scenario: A surface does not offer the slot's platform
- **WHEN** the saved build target is not offered on Build
- **THEN** Build shows its first platform without changing the saved Run platform or the Run preset list

#### Scenario: Saving the platform fails
- **WHEN** a platform save is refused
- **THEN** cards and Settings return to the accepted platform and do not leave a menu bound to the refused choice

#### Scenario: Browser settings with a Station target
- **WHEN** the active Run slot is Browser and the build target is Station, including after reload
- **THEN** Run shows and starts Browser's values and presets, and Build and Export admit Desktop's values as their own Build view shows them

#### Scenario: Headset slot on Publish
- **WHEN** Headset is the saved active Run platform and the person switches to Publish or publishes from a second client
- **THEN** lower Settings shows Headset's values and the admitted settings are Headset's, without a temporary Browser choice replacing them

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
- **THEN** their data-only transition trace retains one consistent shared order and ignores stale receipts without affecting selected-slot state

#### Scenario: Presses on both surfaces
- **WHEN** a Run press is followed by a Build press while the first save is pending
- **THEN** the Build press is saved after the first lands, and neither choice replaces the other
