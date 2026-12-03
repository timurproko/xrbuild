## ADDED Requirements

### Requirement: Dependency-owned upstream path reviews

A selected version 2 payload MAY declare bounded reviewed upstream path exceptions. Each exception SHALL identify an existing third-party dependency, exact destination, independently pinned per-file SHA-256, exact path findings and a nonempty review reason. Unknown fields, wildcards, duplicates and invalid bounds SHALL fail. Private review data SHALL remain with its owning repository.

#### Scenario: Exact reviewed supplier file
- **WHEN** a selected dependency's actual bytes and destination match its independent per-file pin and every reviewed upstream path occurrence
- **THEN** only those occurrences may pass the path gate after verified review-context admission

#### Scenario: Machine-generated review inventory
- **WHEN** a dependency contains hundreds of upstream path occurrences
- **THEN** an explicit generator records exact per-file hashes and finding counts/digests with a separate full occurrence audit for human review, without changing pins or declaring approval

#### Scenario: Bounded large review sidecar
- **WHEN** hundreds of selected supplier files exceed the embedded review limit
- **THEN** a contained owner-relative JSON sidecar supplies up to 4096 records within 1 MiB without enlarging the 64 KiB payload manifest limit, and its hash is rechecked through staging

#### Scenario: Coarse catalogue is not approval
- **WHEN** the generator reads a packaged-file catalogue of paths, hashes and coarse finding reasons
- **THEN** it selects only packaged path-only inputs, verifies their independent per-file pins and catalogue hashes, and rescans exact findings before producing review candidates

#### Scenario: Invalid declaration
- **WHEN** a selected payload review has unknown fields, excessive bounds, duplicate findings, wildcard destinations or an invalid digest
- **THEN** Build refuses the declaration before target execution

### Requirement: Reviews require checked dependency provenance

Only resolver-issued, non-serializable review capabilities bound to a selected owner, dependency, declaration, independent per-file pin, exact bytes and destination SHALL authorize relief. App code, plugin source, author-built binaries and ordinary prepared-runtime receipts SHALL NOT qualify. Repository review SHALL establish supplier origin; pins alone SHALL NOT be described as proof of third-party authorship.

#### Scenario: File without a supplier pin
- **WHEN** an exception names an unpinned file or relies only on an archive preparation stamp or runtime receipt
- **THEN** Build refuses rather than treating a caller-provided digest as independent provenance

#### Scenario: Authored or app file
- **WHEN** app code, plugin source or an author-built binary is declared as excepted
- **THEN** the declaration cannot mint a review capability even if its hash matches

#### Scenario: Forged or remapped capability
- **WHEN** a capability is forged, reused for another build, or moved to an unapproved destination
- **THEN** Build refuses the review without using an ambient global allowlist

#### Scenario: Missing consumer context
- **WHEN** a gate caller supplies no verified review context
- **THEN** existing checks remain active and staged declarations cannot self-authorize relief

### Requirement: Reviewed findings are exact and mandatory

The gate SHALL scan reviewed files normally and excuse only exact approved upstream path occurrences. Wrong hashes, extra or missing occurrences, non-matching destinations and unused exceptions in selected payloads SHALL fail Build. Explicit checked mappings SHALL preserve review identity across package and native-source layouts; prefixes alone SHALL grant no privilege.

#### Scenario: Replaced bytes
- **WHEN** the file digest differs from its reviewed digest or independent supplier pin
- **THEN** Build fails even if the remaining path findings appear identical

#### Scenario: Extra finding
- **WHEN** a matching reviewed file contains an additional unreviewed path finding
- **THEN** Build fails naming the staged file and unreviewed finding

#### Scenario: Stale or unused exception
- **WHEN** an exception in a selected payload has no file or its expected path occurrence is absent
- **THEN** Build fails rather than silently retaining the obsolete exception

#### Scenario: Native source mapping
- **WHEN** reviewed native bytes are exported under an explicit resolver-checked destination mapping
- **THEN** only the same exact file and reviewed findings retain relief and source branding restrictions remain blocking

### Requirement: Supplier reviews never waive protected findings

Supplier reviews SHALL NOT excuse credentials, keys, dot-files, sensitive or unsafe paths, links, collisions, author receipts, prohibited branding, integrity failures or unresolved imports. The author's own home, checkout, workspace, source and preparation roots SHALL remain blocking even if explicitly reviewed. Existing built-in browser-runtime compatibility SHALL remain unchanged.

#### Scenario: Author path explicitly reviewed
- **WHEN** a pinned reviewed file contains an author-owned path included in the exception finding list
- **THEN** Build still fails despite the exact hash and matching occurrence

#### Scenario: Sensitive or branding finding
- **WHEN** an otherwise reviewed binary carries credential/key material or prohibited branding, or its destination is hidden or sensitive
- **THEN** the ordinary safety checks block delivery and no upstream path review waives them

#### Scenario: Legal directory punctuation before traversal
- **WHEN** an author-owned path uses legal Windows or POSIX directory characters before dot segments, in literal, encoded or UTF-16 form
- **THEN** the complete candidate is normalized without a character whitelist and delivery and review generation both refuse it

#### Scenario: Existing browser-runtime compatibility
- **WHEN** an existing built-in reviewed browser-runtime destination retains its pinned bytes
- **THEN** its current compatibility behavior is preserved while replacement bytes receive the existing full path checks

### Requirement: Ordinary package and native-source consumers preserve review authority

Build and native-source export SHALL bind fresh review contexts from original resolver-proven plans and explicit final destinations before target execution. Prepared mesh copies SHALL retain both supplier-pin and generation provenance. Contexts and source plans SHALL NOT enter target options or portable metadata. Native-source hashes alone SHALL NOT recreate authority.

#### Scenario: Ordinary Desktop Build
- **WHEN** the selected provider or prepared CPU runtime declares exact valid supplier reviews
- **THEN** ordinary Build passes its checked vendor bytes through staging and artifact reconciliation with the same SHA-256, with no special Build flag

#### Scenario: Native-source export mapping
- **WHEN** the same reviewed closure is exported under final native paths
- **THEN** the source gate uses a new context mapped from original proof-bearing plans and retains strict source branding and protected-root checks

#### Scenario: Missing or changed review
- **WHEN** a real Build or native-source export has missing, stale, wrong-hash, extra-finding or unused review data, including a sidecar changed after resolution
- **THEN** delivery refuses before publication and preserves existing output

### Requirement: Independent author-root byte backstop

The gate and review generator SHALL reject reviewed files containing protected roots' full spellings or distinctive trailing fingerprints independently of path parsing. Matching SHALL be case-insensitive in UTF-8/ASCII, both UTF-16LE alignments, percent encoding and either separator. Literal finding bytes SHALL remain unchanged for review digests.

#### Scenario: Author identity without a parseable path
- **WHEN** raw bytes contain a protected root fingerprint as a scalar or amid punctuation/traversal that a candidate parser cannot interpret
- **THEN** the independent byte deny filter blocks both delivery and review generation despite matching file and finding digests

#### Scenario: Encoded fingerprint across a scan boundary
- **WHEN** an encoded protected-root fingerprint crosses a stream chunk boundary
- **THEN** sufficient overlap preserves the match and no exact supplier exception can waive it
