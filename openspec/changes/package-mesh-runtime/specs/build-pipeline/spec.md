## ADDED Requirements

### Requirement: Verified mesh runtime files pass the name gate

Files a package takes from a verified mesh runtime SHALL be admitted even when their names look like sources, headers, libraries, tests, builds or configuration, because the runtime needs them. They SHALL still be refused for unsafe or reserved paths, credential or secret names, duplicates, author-machine paths and build-tool markers. Every other payload file SHALL keep the full gate.

#### Scenario: Runtime headers and test folders
- **WHEN** a mesh runtime payload includes C headers and a library's tests folder
- **THEN** the package includes them and the build succeeds

#### Scenario: Secret in a mesh runtime
- **WHEN** a mesh runtime payload includes a file named like a private key or credentials
- **THEN** the build fails before output and names that file
