# Control-panel delta

## ADDED Requirements

### Requirement: Cleanup has an explicit terminal outcome

Every inspected cleanup candidate SHALL end an attempt as removed, kept with a named reason or failed with a named error. Probe, ownership, path-length, permission and sharing failures SHALL NOT become silent skips, empty-success results or deletion authority from a fallback. Protected-current data SHALL remain distinguishable from failed reclamation, with unknown sizes reported as unknown rather than zero.

#### Scenario: Another owner or unsafe state blocks removal
- **WHEN** a cleanup candidate cannot be removed because of a live or uncertain lease, KEEP, current reference or unverified material
- **THEN** it is named as kept with its actual protection reason, or failed with the specific invalid/probe error, rather than disappearing from the report

#### Scenario: Removal or probe fails
- **WHEN** a long path, held file, permission error or pool/owner probe failure occurs
- **THEN** the attempt reports its named error and does not silently select another root or report no candidates as successful cleanup

### Requirement: Pending cleanup is durable and retried

Kept and failed cleanup candidates SHALL remain in durable owner-scoped pending state with sizes or partial-size status, first-seen age, identity, reason, attempts and escalation state until removal or verified absence. Applicable next starts, finishes and cleanup runs SHALL re-evaluate them automatically using fresh ownership and reader evidence. Pending state SHALL be outside its deletion candidates and safe across concurrent writers and crashes.

#### Scenario: Process restarts after incomplete cleanup
- **WHEN** a later applicable start, finish or cleanup run encounters a durable kept or failed item
- **THEN** it retries classification and eligible contained long-path-safe removal instead of abandoning the item or replaying a stale deletion decision

#### Scenario: Same path now belongs to new content
- **WHEN** a candidate was replaced after the prior attempt
- **THEN** its new identity cannot inherit old age or removal permission and must be independently admitted

#### Scenario: Pending state cannot be committed
- **WHEN** the ledger write or journal recovery fails
- **THEN** that failure is visible, dependent unsafe mutation is refused and later discovery can reconstruct unresolved work without falsely claiming it was removed

### Requirement: Pending cleanup is visible where work is managed

Cleanup reports and existing maintenance status SHALL show pending paths, reasons, logical sizes and first-seen ages, with a warning at one GiB total or any item age of24hours. The project SHALL expose a versioned read-only pending projection for workflow and Crew integration. Their owners SHALL surface applicable task/project summaries at Crew start and status; unavailable bridge evidence SHALL be shown, never silently treated as an empty list.

#### Scenario: Pending footprint or age crosses its warning threshold
- **WHEN** pending bytes reach one GiB or an item reaches24hours
- **THEN** existing cleanup/maintenance surfaces show the warning and distinguish protected-current bytes from actionable failed reclamation without repeated blocking prompts

#### Scenario: Crew or workflow requests project summary
- **WHEN** the owning integration reads the versioned project projection
- **THEN** it receives stable item IDs, sizes, ages, reasons and safe action descriptors without secrets or arbitrary commands to execute

#### Scenario: Integration is unavailable
- **WHEN** a pending projection or pool probe cannot be read
- **THEN** that named unavailable error remains visible rather than an apparently clean fallback, while project code does not claim it changed external task lifecycle policy

### Requirement: Pending cleanup has bounded silent deferral

After three completed attempts or seven days, cleanup SHALL refresh proof and remove owner-authorized expendable items with no live or uncertain process and no unique data. Unique, protected, unmerged or unverifiable material SHALL never be discarded by age; it SHALL receive one durable state-bound escalation naming the item and an exact safe next-action command. The item SHALL stay visible and be rechecked until resolved rather than silently remain pending forever.

#### Scenario: Old stale item is now proven disposable
- **WHEN** retry or age threshold is reached and fresh owning-flow proof establishes regenerability or preserved remote work, no unique data and no active owner
- **THEN** automatic cleanup removes it through the checked remover and records actual bytes, subject to normal merged-task and boundary protections

#### Scenario: Item contains unique or protected work
- **WHEN** threshold review cannot safely discard it
- **THEN** the person receives one exact safely quoted review or explicit-resolution command for that item, escalation persists across restart and unchanged state does not spam notifications

#### Scenario: Active handle or insufficient proof still blocks deletion
- **WHEN** a live owner, kernel sharing refusal, KEEP or missing provenance remains
- **THEN** cleanup preserves the safety boundary, records and retries the concrete blocker and never pretends that a time threshold guarantees physical deletion

### Requirement: Isolated durable development identity ownership

Authorized isolated development launches SHALL reference one private development identity store under the original selected XR Build home's keys/dev/v1, never copy it into a sandbox. Real signing paths and non-dev behavior SHALL remain unchanged. The whole dev namespace SHALL be excluded from source copies, snapshots and delivery. A containing Git working tree SHALL require verified untracked and ignored storage before secret writes.

#### Scenario: Default or configured original home
- **WHEN** a development launch resolves identity storage before redirecting its child environment
- **THEN** it selects that original home's keys/dev/v1; custom snapshot, source and runtime-copy options do not silently select another identity home

#### Scenario: Real signing exists in that home
- **WHEN** the dev store is created or used
- **THEN** existing real config/plugins signing paths and keys siblings remain untouched and cannot be selected as the development store by name or browser/config/environment-only input

#### Scenario: Home is outside Git
- **WHEN** the selected home has no containing working tree
- **THEN** no Git setup or remote operation is required and private storage checks still apply

#### Scenario: Home is inside Git
- **WHEN** an identity operation could create or write private development storage
- **THEN** it first proves no store path is tracked and verifies an anchored ignore rule for present and future entries, or refuses without writing secrets

#### Scenario: Source copy contains the dev store
- **WHEN** snapshot copying, rebasing or delivery encounters keys/dev or an alias of its protected file identities
- **THEN** it excludes the private subtree before content reads and never creates sandbox links or copies to reach the store

#### Scenario: Referenced store is unavailable or unsafe
- **WHEN** containment, purpose, permissions or ownership cannot be established
- **THEN** signing refuses without falling back to real signing, another identity home or a newly generated replacement

#### Scenario: Committed development storage is lost
- **WHEN** a previously initialized store loses its index or a committed app entry directory disappears
- **THEN** existing and reopened references refuse signing with original-store recovery guidance rather than generating replacement keys or another reference
- **AND** a genuinely new uncommitted allocation can retry its failed first generation using the same reference

### Requirement: Verified legacy development identity preservation

Before deleting an old sandbox or backup, supported dev-only identity material SHALL be preserved once in the private store through a checked independent copy, readback and atomic binding commit. Destructive cleanup SHALL depend on that commit. Missing provenance SHALL not be invented or treated as permission to import real keys. Incomplete preserved material SHALL not become a usable signing identity without normal verification.

#### Scenario: Supported isolation-era dev key is the only copy
- **WHEN** its legacy sandbox or backup becomes eligible for refresh or deletion
- **THEN** migration verifies private scope and file identities, commits the same bytes and lineage reference in the store, and then permits the entire old tree to be removed automatically

#### Scenario: Several backups carry different dev identities
- **WHEN** migration finds distinct admitted identities for the same app
- **THEN** each is preserved as a small distinct entry with its old binding, while identical entries may be privately deduplicated and no full backup must remain for signing

#### Scenario: Migration is interrupted
- **WHEN** preservation fails before durable readback and index commit
- **THEN** dependent deletion does not proceed, independent panel startup remains usable and a later attempt resumes idempotently without overwriting an identity

#### Scenario: Pre-isolation provenance is missing
- **WHEN** an old snapshot's private bytes cannot be proven eligible for dev-only migration
- **THEN** the existing isolation guard is not bypassed, those bytes are not imported or silently discarded, and the affected destructive action reports a security refusal with the explicit identity-reset option and its cost

#### Scenario: Intervening sandbox parents are linked
- **WHEN** a workspace, configuration, plugin or signing parent resolves through a link outside the admitted sandbox
- **THEN** migration refuses before enumerating or reading signing members and never grants disposal authority

#### Scenario: An indexed preserved copy is missing or changed
- **WHEN** deduplication finds a matching digest but its stored entry is absent, unprotected, incomplete or byte-different
- **THEN** the commit transaction refuses disposal and leaves the sandbox's surviving bytes intact for recovery

#### Scenario: No JDK is provisioned during cleanup
- **WHEN** admitted legacy bytes can be safely preserved but private-key verification tooling is absent
- **THEN** checked byte preservation can commit without installing tools, but explicit Build still requires the existing cryptographic verification before using that entry

### Requirement: Managed development sandbox orphan collection

After successful isolated development startup, the launcher SHALL collect only managed sandboxes whose recorded owning worktree is positively absent. It SHALL preserve the sandbox being started, live or uncertain leases, existing owners and unknown owners. Collection SHALL run outside the startup critical path and report failures without failing the running panel.

#### Scenario: Recorded worktree was removed
- **WHEN** another managed sandbox has a recorded worktree that no longer exists and an exclusive cleanup lease can be safely acquired
- **THEN** accepted legacy dev identities are first committed outside the disposable tree, and its primary, paired backups and obsolete lock are removed without touching real signing or source workspaces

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

Managed refresh SHALL keep at most one recovery backup and remove it automatically after the next distinct successful wrapper start. Failed starts and child-only restarts SHALL not consume expiry. Committed dev identity preservation SHALL make old identity copies disposable; signing presence SHALL NOT create an indefinite-backup retention exception. Actual migration, lock or deletion failures SHALL be reported and retried, not called successful cleanup.

#### Scenario: Ordinary refreshed backup reaches its next successful launch
- **WHEN** a later distinct invocation of a refreshed sandbox reaches its own serving-child readiness
- **THEN** the backup is removed after readiness and any required identity-store commit, not on the creating invocation or during ordinary startup preparation

#### Scenario: Replacement cannot start successfully
- **WHEN** preparation, spawn or readiness fails after refreshing a sandbox
- **THEN** that failure does not consume expiry and its next distinct successful recovery start removes the backup after required identity preservation

#### Scenario: Another refresh is requested
- **WHEN** an idle managed sandbox already has one ordinary backup and a fresh replacement has been staged
- **THEN** eligible older backups are removed before another backup is made, or refresh refuses before replacing current state if that cannot be done safely

#### Scenario: Publication fails
- **WHEN** retiring the current snapshot succeeded but publishing its replacement fails
- **THEN** the retired current snapshot is restored together with consistent recovery bookkeeping

#### Scenario: Recovery copy contains a development identity
- **WHEN** a backup holds an admitted development identity that is not yet committed in the store
- **THEN** the narrow migration preserves and readback-verifies it before expiry, and the whole backup is then removable without losing the identity

#### Scenario: Several legacy backups contain protected identities
- **WHEN** a pre-existing group holds multiple backups with distinct supported development identities
- **THEN** migration preserves their small identity entries and bindings, after which backups normalize automatically to the single-backup rule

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

### Requirement: Explicit development identity reset

Default cleanup SHALL preserve the development identity store and bindings. Only a separate --include-identity option SHALL authorize deleting that selected home's keys/dev, after an explicit warning that headset apps signed with it must be uninstalled before a new identity's build installs. Reset SHALL refuse live or uncertain store usage and SHALL never delete real signing or install or uninstall device apps.

#### Scenario: Ordinary wipe
- **WHEN** the person wipes disposable development trees without the identity-reset option
- **THEN** sandbox and backup deletion leaves stored identity bytes and bindings unchanged and a recreated sandbox can reuse them

#### Scenario: Identity reset was requested
- **WHEN** the explicit identity option is present and all relevant usage leases are safely exclusive
- **THEN** the command prints the uninstall-before-new-build warning before mutation and removes only selected development identity storage, not real keys, other homes or the keys parent

#### Scenario: Another custom sandbox uses the store
- **WHEN** any dev wrapper or signing operation may still use the selected identity store
- **THEN** reset is refused even if that sandbox is outside the sandbox inventory root, without a force or skip-live-key bypass

#### Scenario: A repeated reset is interrupted
- **WHEN** reset fails after deleting versioned identity storage and before recreating its marker
- **THEN** a previously committed reset epoch outside that deletion tree still excludes pre-reset identities, normal opening refuses the interrupted state, and an explicit reset retry safely completes recovery

#### Scenario: Reset admission changes after store creation
- **WHEN** Git tracking, private ownership or the purpose marker no longer admits the selected development store
- **THEN** reset refuses before deleting any identity or tracked file rather than bypassing normal storage protection

### Requirement: Repository test and native-check scratch consumption

Repository test and disposable native-check commands SHALL use workflow-provided DELIVERY_SCRATCH unless the caller explicitly selects test storage, otherwise one documented repository fallback. They SHALL allocate and clean only owned per-run children after success, failure and graceful cancellation, unless keeping output was explicitly requested. Workflow task allocation, markers, crash aging and finish cleanup SHALL remain workflow-owned.

#### Scenario: Workflow supplies task scratch
- **WHEN** a supported test or disposable native-check command starts with DELIVERY_SCRATCH set
- **THEN** its test root and default out-of-tree native output use short owned run storage below that directory, without changing its workflow task marker or adding another task manager

#### Scenario: No workflow scratch is supplied
- **WHEN** neither an explicit test-storage parent nor DELIVERY_SCRATCH is set
- **THEN** the runner uses the documented repository fallback, creates a per-run child and never invents a drive-root or home-top-level directory

#### Scenario: Run exits normally or fails
- **WHEN** its test/build child exits or graceful cancellation completes
- **THEN** the runner stops and awaits all owned children before removing its own run directory, preserves the child result and reports cleanup failures truthfully

#### Scenario: Output is kept for debugging
- **WHEN** the person explicitly requests the unified keep-output switch
- **THEN** fixture and runner cleanup retain the run output and print its location, while workflow-owned task retention remains governed by delivery

#### Scenario: Wrapper is killed without teardown
- **WHEN** a run cannot execute its final cleanup after a crash
- **THEN** workflow-owned task recovery is delegated to delivery's ownership/age policy, and this repository adds no competing task/root sweeper

#### Scenario: Durable runtime or caller folder exists
- **WHEN** scratch is selected for validation
- **THEN** production host/plugin build caches and published runtime locations remain unchanged, and the runner never recursively deletes the caller's storage parent

### Requirement: One owned temporary-directory helper for tests

Every repository test or fixture helper that allocates temporary storage SHALL use one owned helper below its managed run root and register removal immediately. Test or run termination SHALL stop owned readers before removing storage, including on failure and graceful cancellation. Keep-for-debugging SHALL suppress deletion but not process shutdown. New direct temporary allocation or system-temp selection outside reviewed boundaries SHALL fail a static guard.

#### Scenario: An old leaking test helper is migrated
- **WHEN** a host, layout, host-build, projects, server, fetch, name-guard, desktop or packager fixture requests a temporary directory
- **THEN** the shared helper creates and registers it under the run scratch folder, including synchronous callers, without a new system-temp family

#### Scenario: Fixture setup throws early
- **WHEN** setup fails after exclusive allocation but before the fixture returns
- **THEN** the registered test/run boundary still removes the owned directory after its owned resources stop, unless keep was explicitly requested

#### Scenario: Direct temp use is added through an alias
- **WHEN** new test/tool code imports or requires mkdtemp or tmpdir through named, namespace, destructured or renamed forms outside its reviewed boundary
- **THEN** the import-aware guard fails with the file and call site rather than grandfathering a broad test or production folder

#### Scenario: Native child uses OS temp APIs
- **WHEN** an explicitly disposable test/native child runs
- **THEN** its TEMP, TMP and TMPDIR point to the run root while the parent and normal product environment remain unchanged

### Requirement: One-time source-proven legacy temp-family cleanup

The development wipe command SHALL offer an idempotent one-time migration of this repository's legacy system-temp fixture directories. Candidates SHALL match reviewed source-proven literal prefixes and exact generated suffixes with recognizable fixture ownership. Live, uncertain, linked, foreign or protected data SHALL remain. Aggregate survey wildcards SHALL NOT become deletion patterns; completion and partial failures SHALL be reported truthfully.

#### Scenario: Known old fixture is idle
- **WHEN** a current-user temp child matches a reviewed current or historical repository fixture shape and exact name, with no possible live owner
- **THEN** cleanup lists its size and removes only that child using contained long-path-safe operations, then records successful migration progress

#### Scenario: A similarly named folder is not this fixture
- **WHEN** a folder merely starts with xrb, panel or finalize or contains foreign Git, KEEP, private or unknown data
- **THEN** it is not enrolled by the aggregate family name and remains with a diagnostic

#### Scenario: Pass is interrupted or blocked
- **WHEN** a legacy migration has failed, locked or uncertain candidates
- **THEN** the completion receipt does not falsely claim all cleaned, and a later attempt compares identities and resumes safely without deleting a same-name replacement from stale inventory

### Requirement: Short real fixture path budget

Scratch consumers SHALL validate canonical real-path budgets before legacy Windows tooling runs. Controlled fixture layouts and package-store paths SHALL keep their successful generated paths within the supported budget without relying on aliases or skipping existing boundary tests. Contributor and archived executable examples SHALL use managed commands instead of caller-invented scratch roots.

#### Scenario: Workflow task prefix satisfies the measured contract
- **WHEN** canonical DELIVERY_SCRATCH is at most 48 characters and the planned compact fixture layout is used
- **THEN** the limiting measured-member-derived 196-character fixture tail plus the run suffix fits within 254 visible characters, and generated dependency/store paths are checked against the real legacy limit

#### Scenario: Supplied root is too long or inaccessible
- **WHEN** the canonical path exceeds the selected fixture's budget or is unsafe or unwritable
- **THEN** the command refuses with actionable guidance rather than selecting another arbitrary location or using an alias to disguise length

#### Scenario: Dependency paths grow
- **WHEN** a pinned dependency or generated build path becomes longer than the tested budget
- **THEN** focused path-budget checks and actual fixture enumeration report the offending path without weakening the test or moving output into product sources

#### Scenario: Existing legacy examples are read
- **WHEN** contributors follow the named archived replay, headset or run-parameter validation instructions
- **THEN** commands use the managed test/native helper and contain no executable personal-path or ad-hoc drive-root scratch recommendation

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
