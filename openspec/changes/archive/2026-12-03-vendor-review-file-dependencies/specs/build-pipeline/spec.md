## ADDED Requirements

### Requirement: Independently pinned single-file supplier reviews

Supplier-path review generation and delivery SHALL support dependencies of kind `file` using only the exact declared destination and its own SHA-256 lock entry. A file dependency SHALL NOT authorize siblings, children or directories. Existing review provenance, exact destination/hash/finding/reason checks and all protected-content rules SHALL remain mandatory.

#### Scenario: Generated review through ordinary Build
- **WHEN** a selected file dependency has its own matching lock entry and a generated, repository-reviewed exception matching its exact staged destination and findings
- **THEN** ordinary Build passes those unchanged bytes through the real staging and gate path without a directory alias or special Build waiver

#### Scenario: Wrong hash or findings
- **WHEN** a single-file review has a wrong hash, count or digest, or its file contains extra or missing path occurrences
- **THEN** Build refuses before target execution and preserves prior output

#### Scenario: Unused single-file review
- **WHEN** a selected payload declares a single-file review whose exact destination is absent or whose file has no reviewed findings
- **THEN** Build refuses instead of retaining an unused exception

#### Scenario: Another file or directory cannot inherit authority
- **WHEN** a file dependency review maps to another file, a sibling, a nested child or a directory, even with matching bytes
- **THEN** generation or delivery refuses rather than expanding that dependency's authority

#### Scenario: Protected single-file content
- **WHEN** an exactly reviewed file contains a protected author path, credential, key or protected-root raw-byte fingerprint, or uses a sensitive or dot-file path
- **THEN** generation and delivery retain the existing blocking checks despite matching pins and findings

#### Scenario: One pin in multiple loader locations
- **WHEN** the same independently pinned supplier file is selected at two exact destinations with a separate matching review record for each
- **THEN** each copy is checked independently and neither review authorizes a missing, changed or additional unreviewed copy

#### Scenario: Redistributable runtime libraries
- **WHEN** a selected runtime library has an independent file pin or directory member pin, exact reviewed findings and the required distribution approval and notices
- **THEN** it uses the same supplier-review mechanism without any supplier-name or system-installation exemption

#### Scenario: Prepared copy of a single-file dependency
- **WHEN** a selected prepared runtime maps an exact byte-identical file to an independently pinned file dependency
- **THEN** review admission requires both the original file pin and the existing verified-generation, distribution and destination proofs

### Requirement: Supplier review identities match the dependency contract

Review and dependency identity validation SHALL accept exactly the identities supported by the dependency declaration and lock contract, including dots, without a narrower review-only pattern or a looser replacement. Relief SHALL still require one uniquely matching declared dependency and its independently matching file pin. Identity spelling SHALL NOT relax any source or destination path validation.

#### Scenario: Versioned dotted dependency identity
- **WHEN** a declared file dependency has a supported dotted version identifier and its review names that exact identifier
- **THEN** generation, payload resolution and ordinary Build recognize the same independently pinned dependency

#### Scenario: Identity boundaries
- **WHEN** an identity is invalid under the dependency contract, undeclared, ambiguous or different from the selected dependency
- **THEN** it cannot authorize a review even when the file hash matches
