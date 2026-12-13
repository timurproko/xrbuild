# Control-panel delta

## ADDED Requirements

### Requirement: Managed development sandbox orphan collection

After successful isolated development startup, the launcher SHALL collect only managed sandboxes whose recorded owning worktree is positively absent. It SHALL preserve the sandbox being started, live or uncertain leases, existing owners and unknown owners. Collection SHALL run outside the startup critical path and report failures without failing the running panel.

#### Scenario: Recorded worktree was removed
- **WHEN** another managed sandbox has a recorded worktree that no longer exists and an exclusive cleanup lease can be safely acquired
- **THEN** its primary, paired backups and obsolete lock are removed without touching source workspaces

#### Scenario: Owner was never recorded
- **WHEN** a managed group has no trustworthy recorded worktree owner
- **THEN** startup leaves its sandbox, backups and lock and prints one line naming the group, without guessing from its hash, source or age

#### Scenario: Owner is adopted during an actual launch
- **WHEN** a checkout validates and reuses an ownerless snapshot under its exclusive lease
- **THEN** it records that checkout as owner without replacing development edits, while conflicting recorded ownership refuses reuse

#### Scenario: Worktree still exists or cannot be inspected
- **WHEN** the recorded worktree exists, its inspection fails, or the storage is merely old
- **THEN** automatic collection leaves the group and does not infer orphan status from age or branch changes

#### Scenario: Panel is live or lock evidence is uncertain
- **WHEN** a wrapper or serving child may still hold a sandbox, including through restart or a crash-registration gap
- **THEN** cleanup preserves the entire group and never kills a process or removes its lease

#### Scenario: Current sandbox has misleading orphan metadata
- **WHEN** collection examines the sandbox being started or its exact paired siblings
- **THEN** orphan removal excludes that group regardless of owner-existence evidence

#### Scenario: Startup cleanup fails
- **WHEN** a scan or removal fails after the serving child becomes ready
- **THEN** the launcher reports the affected path, continues independent cleanup where safe and keeps the panel usable with its successful startup status

### Requirement: Managed development backup retention

Managed refresh SHALL keep at most one ordinary recovery backup and expire it after the next distinct successful launch following its successful refresh launch. Failed starts and child-only restarts SHALL not expire backups. A backup containing possible private signing material SHALL remain until explicit cleanup or recorded-owner orphan collection; refresh SHALL refuse rather than replace that sole recovery copy.

#### Scenario: Ordinary refreshed backup reaches its next successful launch
- **WHEN** a managed refresh has started successfully and a later distinct invocation of that sandbox reaches its own serving-child readiness
- **THEN** its ordinary backup is removed after readiness, not during startup preparation

#### Scenario: Replacement cannot start successfully
- **WHEN** preparation, spawn or readiness fails after refreshing a sandbox
- **THEN** its recovery backup remains through a later successful recovery invocation and is eligible for expiry on the following successful invocation

#### Scenario: Another refresh is requested
- **WHEN** an idle managed sandbox already has one ordinary backup and a fresh replacement has been staged
- **THEN** eligible older backups are removed before another backup is made, or refresh refuses before replacing current state if that cannot be done safely

#### Scenario: Publication fails
- **WHEN** retiring the current snapshot succeeded but publishing its replacement fails
- **THEN** the retired current snapshot is restored together with consistent recovery bookkeeping

#### Scenario: Recovery copy contains a development identity
- **WHEN** metadata inspection detects private signing entries in a backup or cannot establish their absence
- **THEN** the backup is retained with a named recovery notice, secrets are not read or copied, and another refresh refuses before replacing it

#### Scenario: Several legacy backups contain protected identities
- **WHEN** a pre-existing group holds multiple backups that cannot safely be discarded
- **THEN** the launcher preserves those copies, reports the unresolved retention bound and creates no additional refresh backup until the person resolves it explicitly

#### Scenario: Custom storage is outside the managed root
- **WHEN** a development launch uses custom snapshot storage outside the managed sandbox root
- **THEN** automatic whole-root collection and backup expiry do not extend to that external location and help explains the boundary

### Requirement: Explicit managed development sandbox cleanup

The repository SHALL offer `pnpm panel:dev:clean` to list managed sandbox paths and sizes before deleting them, warn about lost development state and report successfully removed bytes as a space-freed estimate. It SHALL refuse all deletion if any selected group is live or uncertain, unless `--skip-locked` is supplied. An explicit temporary root SHALL be supported without launching a panel.

#### Scenario: All groups are idle
- **WHEN** explicit cleanup targets a safe managed root and all selected groups can be exclusively leased
- **THEN** recognized sandboxes, paired backups and obsolete locks are listed with sizes and removed, including ownerless groups and protected signing backups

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

### Requirement: Development cleanup containment and Windows paths

Every cleanup deletion SHALL remain strictly below the verified managed root without traversing links or junctions. Escaping, uncertain or changed paths SHALL be refused. Cleanup SHALL support extended-length Windows paths without an unsafe recursive-shell fallback, use the same exclusive group lease as launch and refresh, and report failures rather than silently claiming removal.

#### Scenario: A path resolves outside storage
- **WHEN** a candidate, ancestor, receipt, lock or nested link resolves outside the managed root or cannot be safely resolved
- **THEN** that group is refused with a path diagnostic and outside content remains untouched

#### Scenario: Internal link is encountered
- **WHEN** a contained link points within the managed root
- **THEN** removal unlinks only that entry without traversing or deleting its target through the link

#### Scenario: Root itself or sibling-prefix path is submitted
- **WHEN** a candidate is the root, a parent, a traversal escape or a similarly prefixed sibling
- **THEN** deletion is refused by canonical segment-based containment

#### Scenario: Launch races cleanup
- **WHEN** a launch, refresh or another cleaner attempts to claim a selected group during cleanup
- **THEN** exclusive lease acquisition admits only one mutator and identity-checked release never removes a replacement owner's lock

#### Scenario: Windows path exceeds the legacy limit
- **WHEN** a contained sandbox holds a path longer than 260 characters on Windows
- **THEN** cleanup removes it using long-path-safe filesystem operations while preserving containment and truthful failure reporting
