## ADDED Requirements

### Requirement: Voice asset path findings are reviewed narrowly

Package builds SHALL accept the built-in upstream path reviews for the five pinned voice model and runtime files only at their exact package destinations, with matching file hashes and exact finding counts and digests. Source exports, replacement bytes and other destinations SHALL receive the ordinary path checks. Branding, credentials and protected author roots SHALL remain blocking.

#### Scenario: An exact reviewed voice file is packaged
- **WHEN** a voice file has its pinned bytes, exact package destination and matching reviewed path findings
- **THEN** the upstream findings alone do not block the package
- **AND** branding, credential and protected author-root findings still block it

#### Scenario: A voice file or destination differs
- **WHEN** the file bytes, destination or reviewed finding inventory differ, or the operation is source export
- **THEN** the built-in voice review does not waive the ordinary path checks

### Requirement: Unicode regex ranges do not become author paths

The ordinary path verdict SHALL distinguish generated text regex character classes from UNC paths when a candidate is between `[` or `-` and `]`, contains at least three escaped Unicode code points and consists only of those escapes, dashes, periods and digits. Those candidates SHALL remain in the v1 supplier-review finding inventory. Actual author paths SHALL remain blocking.

#### Scenario: A generated Unicode range resembles a UNC path
- **WHEN** a text regex character class meets the Unicode-range conditions
- **THEN** it alone does not produce an author-path verdict and its v1 finding inventory is unchanged

#### Scenario: A real UNC path is present
- **WHEN** text contains an actual UNC author path rather than such a character class
- **THEN** the ordinary author-path check blocks delivery
