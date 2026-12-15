# Spec Delta

## MODIFIED Requirements

### Requirement: Development snapshot freshness and reuse

Ordinary launches SHALL reuse snapshot files and settings without recopying assets, adopt changed source plugin code, warn only on changed plugin settings, and exactly copy only new or re-prepared runtime generations. First launch and refresh SHALL prepare a uniquely named generation at its final path and select it atomically only after successful preparation. Preparation and running launches SHALL exclude concurrent refresh, including through an in-panel restart.

#### Scenario: Relaunch unchanged snapshot
- **WHEN** a prepared snapshot launches without refresh
- **THEN** settings and asset files remain unchanged and no workspace or runtime payload is recopied

#### Scenario: Runtime prepared after the snapshot
- **WHEN** a runtime generation is prepared or re-prepared in the regular user root and the snapshot launches without refresh
- **THEN** that generation is copied into the snapshot and development settings stay unchanged

#### Scenario: Source plugin changes
- **WHEN** source plugin files are added, removed or changed and the snapshot launches without refresh
- **THEN** the snapshot's plugin code is replaced by the source plugin code, its native builds are rebound, and development settings stay unchanged

#### Scenario: Source plugin settings change
- **WHEN** the source plugin settings file differs from the one the snapshot was prepared from
- **THEN** the command warns that the snapshot settings are stale and names the refresh flag without replacing development edits

#### Scenario: Runtime copied exactly
- **WHEN** a prepared runtime generation contains lock-named or other transient-looking files
- **THEN** the snapshot copy contains every one of its files, so its recorded inputs still match

#### Scenario: Explicit refresh
- **WHEN** explicit refresh is requested while the snapshot is idle, even if an external directory handle denies renaming its root
- **THEN** current source content is prepared under a new final path, the old snapshot remains at its existing path as a reported backup and the refreshed copy starts without renaming either tree

#### Scenario: Preparation fails before selection
- **WHEN** copying, path rebasing or required application or native preparation fails on first launch or refresh
- **THEN** no incomplete generation becomes current and any previously selected copy remains selected

#### Scenario: Legacy snapshot at the plain path
- **WHEN** a launch finds a validated existing snapshot in the old layout without a generation receipt
- **THEN** a non-refresh launch reuses it at the same path without a full copy, and a refresh can retain it in place as the previous snapshot

#### Scenario: Repository shortcut matches the selected generation
- **WHEN** a linked checkout starts its first isolated panel through the repository shortcut or reopens that running panel
- **THEN** the shortcut accepts the serving child for the exact checkout and selected workspace and projects, without offering to switch away from that child or accepting another group as the target

#### Scenario: Legacy migration metadata is held open
- **WHEN** a refresh preserves the legacy development identity durably but the old copy's diagnostic migration receipt cannot be replaced
- **THEN** the new generation can become current without modifying that receipt, and destructive cleanup still requires verified preservation

#### Scenario: Restart keeps the snapshot
- **WHEN** the development panel restarts in place
- **THEN** the launcher retains the snapshot lease and restarts the child with the same copied workspace and isolated home, without refreshing assets or settings

### Requirement: Managed development backup retention

Managed refresh SHALL designate at most one recovery backup and expire it after the next distinct successful wrapper start. Failed starts and child-only restarts SHALL not consume expiry. Committed dev identity preservation SHALL make old identity copies disposable; signing presence SHALL NOT create an indefinite-backup retention exception. Migration, lock or deletion failures SHALL be reported and retried, not called successful cleanup.

#### Scenario: Ordinary refreshed backup reaches its next successful launch
- **WHEN** a later distinct invocation of a refreshed sandbox reaches its own serving-child readiness
- **THEN** cleanup attempts to remove the backup after readiness and any required identity-store commit, not on the creating invocation or during ordinary startup preparation

#### Scenario: Replacement cannot start successfully
- **WHEN** preparation, spawn or readiness fails during or after refresh
- **THEN** that failure does not consume backup expiry and the next distinct successful recovery start attempts expiry after required identity preservation

#### Scenario: Another refresh is requested
- **WHEN** an idle managed sandbox already has one recovery backup and a fresh replacement has been prepared
- **THEN** publication designates only the formerly current copy as the new recovery backup and leaves older copies eligible for cleanup after readiness, without making publication depend on removing them

#### Scenario: Publication fails
- **WHEN** atomic selection of a prepared replacement fails
- **THEN** the previously selected snapshot and its existing recovery record remain unchanged, and the replacement is not served

#### Scenario: Recovery copy contains a development identity
- **WHEN** a backup holds an admitted development identity that is not yet committed in the store
- **THEN** the narrow migration preserves and readback-verifies it before expiry, and the whole backup is then removable without losing the identity

#### Scenario: Several legacy backups contain protected identities
- **WHEN** a pre-existing group holds multiple backups with distinct supported development identities
- **THEN** migration preserves their small identity entries and bindings, after which backups normalize automatically to the single-backup rule

#### Scenario: An obsolete copy is locked
- **WHEN** cleanup cannot remove an expired generation or legacy backup because it is held open
- **THEN** it reports the affected path, continues independent cleanup without failing the launch, and retries on a later launch or through explicit cleanup

#### Scenario: Custom storage is outside the managed root
- **WHEN** a development launch uses custom snapshot storage outside the managed sandbox root
- **THEN** whole-root collection does not infer or sweep its external parent, while that explicit group's backup maintenance uses its separately verified caller-selected boundary and the same identity-reference and retention rules

### Requirement: Explicit managed development sandbox cleanup

The repository SHALL offer `pnpm panel:dev:clean` to list managed sandbox paths and sizes before deleting them, warn about lost development state and report successfully removed bytes as a space-freed estimate. It SHALL refuse all deletion if any selected group is live or uncertain, unless `--skip-locked` is supplied. An explicit temporary root SHALL be supported without launching a panel.

#### Scenario: All groups are idle
- **WHEN** explicit cleanup targets a safe managed root and all selected groups can be exclusively leased
- **THEN** recognized sandboxes, paired backups and obsolete locks are listed with sizes and removed after required identity preservation, including explicitly selected ownerless groups, while the development identity store remains intact

#### Scenario: One group is locked
- **WHEN** cleanup without skip mode finds a live, uncertain or newly acquired competing group lease
- **THEN** it lists blockers, releases its acquired leases, exits nonzero and deletes none of the selected groups

#### Scenario: Locked groups are explicitly skipped
- **WHEN** cleanup receives `--skip-locked`
- **THEN** entire locked or uncertain groups remain and are named, while independently leased eligible groups are removed

#### Scenario: Missing root or unrelated entries
- **WHEN** the selected root is absent or contains unrelated unrecognized children
- **THEN** absence reports zero freed bytes without creating the root, and unrelated children remain untouched

#### Scenario: Partial removal failure
- **WHEN** explicit cleanup cannot remove part of a group
- **THEN** it reports exact failures, continues safe independent groups, exits nonzero and includes only actually removed file bytes in its explicitly labeled logical-space estimate

#### Scenario: Both snapshot layouts are present
- **WHEN** a managed root contains receipted generations and legacy plain snapshots or legacy backup siblings
- **THEN** cleanup recognizes members in both layouts under their checkout's common lease without following links or treating lookalike names as ownership evidence
