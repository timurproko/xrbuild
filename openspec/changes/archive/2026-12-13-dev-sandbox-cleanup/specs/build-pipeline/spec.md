# Build-pipeline retention delta

## ADDED Requirements

### Requirement: Bounded owned workspace generation retention

After a verified producer commit, managed regenerable workspace output SHALL converge while idle to its current generation plus at most one verified prior rollback, retaining active readers and explicit protection. Working caches SHALL retain current work and at most one latest failed diagnostic until the next success. Package stores SHALL remain only while a retained lock/manager closure requires them. Final packages and user-owned data SHALL not be treated as caches.

#### Scenario: Successful generations repeat
- **WHEN** an owned build or service producer commits many successive verified generations without older readers or protection
- **THEN** only current and one rollback immutable output remain, obsolete unreferenced work/stores are pruned and no current receipt points at removed content

#### Scenario: New generation fails
- **WHEN** a build fails before verified output publication
- **THEN** prior valid output remains usable and at most one latest owned failure diagnostic is retained until a later success

#### Scenario: Working source contains unique edits
- **WHEN** an earlier embedded project generation has user-authored changes, unknown legacy baseline or unproven merge equivalence
- **THEN** retention preserves it as user data with a specific reason rather than deleting it by generation count or age

#### Scenario: Workspace roots include protected state
- **WHEN** build or .xrb contains recordings, proof, keys, tracked or pinned files, KEEP, recovery journals or final packages
- **THEN** the generic retention policy does not enroll that data merely because it lies below an output-looking parent

### Requirement: Temporary delivery inputs have transaction lifetime

Publication, package and source-export staging SHALL belong to an explicit producer lifetime and be removed after its consumers finish, including setup failure and cancellation. Completed temporary stages SHALL not accumulate as retained releases. Cleanup failure SHALL report and retry independently without changing a successfully committed producer result or deleting final output.

#### Scenario: Publisher consumed staged app
- **WHEN** either versioned or unversioned publication completes or fails after its last staged-input read
- **THEN** the stage lifetime closes and removes its owned temporary input while the independently retained publication remains untouched

#### Scenario: Stage construction fails before return
- **WHEN** temporary input creation throws before returning an app path
- **THEN** its registered producer lifetime still cleans the owned partial stage safely

### Requirement: Reader-safe automatic workspace maintenance

Automatic retention SHALL run after producer commit, last reader release or idle startup, outside startup's critical path. It SHALL use producer-specific ownership, immutable references, checked containment and the same locks and leases as readers and writers. Unknown or changed state SHALL refuse mutation with a reason; no successful cleanup claim SHALL hide skipped or failed data.

#### Scenario: Runtime or preview is still reading old output
- **WHEN** a host, service, preview, export, publication or dependency consumer holds a generation lease
- **THEN** retention keeps that generation until its lease safely ends, including an old-client uncertainty fence

#### Scenario: Maintenance races a writer
- **WHEN** catalog, receipt, lock or path identity changes during candidate inspection
- **THEN** cleanup revalidates or refuses that candidate without breaking current routes, references or outside content

#### Scenario: Removal fails after a successful build
- **WHEN** owned obsolete output cannot be fully removed
- **THEN** the build's committed result remains successful, precise maintenance failure and actual removed bytes are reported, and a later idle pass retries safely

### Requirement: Bounded local publication payload history

The local publisher SHALL retain the newest three verified completed releases per publication plus live, requested and active-reader releases. After a successful local catalog mutation it SHALL prune other unprotected owned payloads under its serialized transaction, preserving version high-water and ownership guarantees. This policy SHALL not delete remote or site-repository releases or unreviewed legacy source.

#### Scenario: Local release history grows
- **WHEN** more than three completed local versions exist without protected older readers
- **THEN** newest three payloads and any older live or requested payload remain, obsolete payloads are removed and next-version monotonicity survives

#### Scenario: User unpublishes
- **WHEN** a local live route is withdrawn
- **THEN** the bounded retained history remains available without retaining every historical payload forever

#### Scenario: Remote history or unverified legacy copy exists
- **WHEN** retention encounters production remote history or a legacy import whose completion and exact equivalence are unproven
- **THEN** it leaves that owner untouched rather than turning a local cache policy into a remote or source deletion

### Requirement: Declared download cache does not multiply identical payloads

Managed archive fetching SHALL reuse one verified compressed blob per SHA-256 required by current declared dependency closures, with reader/fetch leases. Successful replacement SHALL retire proven-owned obsolete temporary downloads or unreferenced generated installs. Git or LFS-tracked pins, current declared payloads, active consumers and unknown or licensed source data SHALL remain; duplicate-looking names or sizes SHALL not prove redundancy.

#### Scenario: Same pinned archive is fetched repeatedly
- **WHEN** several fresh generated installs require the same verified archive
- **THEN** the managed download cache holds one reusable blob rather than a full archive per generation, without hardlinking or changing installed runtime file-identity guarantees

#### Scenario: New extraction fails or pin changes
- **WHEN** new archive verification or installation fails before its receipt commits
- **THEN** current usable payload remains, failed partial storage is bounded and a retained consumer's dependencies are not removed

#### Scenario: Three similarly sized vendor directories exist
- **WHEN** candidate copies are only known to have similar names or sizes
- **THEN** automatic retention requires full declared hash, ownership, reference and tracking evidence before removing any, and otherwise reports why each remains
