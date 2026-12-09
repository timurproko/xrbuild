## ADDED Requirements

### Requirement: Host portable verification reuses verified files

Host portable verification SHALL skip the author-path scans of a native file only when its relative path and content hash equal a file of the previous runtime, whose files still match its receipt and whose receipt records verification with the same roots, reviewed supplier hashes and verifier version. Any other file SHALL be scanned. Every file SHALL be re-hashed after verification.

#### Scenario: Host source edit
- **WHEN** a host source edit changes only the host executable and the previous runtime was verified with the same roots and verifier version
- **THEN** only the changed executable is scanned, the unchanged supplier libraries are not, and the log names how many files were reused

#### Scenario: Same bytes, other verification
- **WHEN** an unchanged supplier library contains a root that the previous runtime's verification did not search for, or was verified by another verifier version
- **THEN** the library is scanned and the build fails naming it

#### Scenario: No usable previous runtime
- **WHEN** there is no previous runtime, its receipt has no verification record, or its files no longer match the receipt
- **THEN** every native file is scanned

### Requirement: Host root search runs in parallel with the same verdict

The search for author and build roots in a native file SHALL give the same verdict as the sequential search over the same windows, overlap, decodings and matcher. Large files MAY be searched on worker threads; cancellation SHALL stop the search with the cancellation reason and a worker error SHALL fail it.

#### Scenario: Root at a window boundary
- **WHEN** a root is planted across a window boundary in any of the searched decodings
- **THEN** the parallel and the sequential search both report it

#### Scenario: Cancelled search
- **WHEN** a large file's search is cancelled
- **THEN** it stops with the cancellation reason and leaves no worker running

## MODIFIED Requirements

### Requirement: Unchanged host output keeps its runtime

When a host build produces output whose content fingerprint equals the published runtime's, and that runtime still matches its receipt and was verified with the current roots, reviewed supplier hashes and verifier version, the panel SHALL keep that runtime and record the new source fingerprint, without copying or re-verifying it. Any difference, a missing receipt or a changed runtime SHALL publish a new verified runtime.

#### Scenario: Comment-only source change
- **WHEN** a host source changes and the compiled files are byte-identical to the published runtime
- **THEN** the receipt records the new sources with the same runtime, and no new runtime folder is created

#### Scenario: Published runtime was altered
- **WHEN** the published runtime no longer matches its receipt
- **THEN** a new runtime is published and verified before it is used

#### Scenario: Roots changed since verification
- **WHEN** the compiled files equal the published runtime but its receipt records verification with other roots or no verification record
- **THEN** a new runtime is published and verified before it is used
