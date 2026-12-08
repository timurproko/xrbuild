## ADDED Requirements

### Requirement: Hard-linked packaged mesh runs from a private verified copy

When the only refusal of an installed packaged mesh runtime is that its files have more than one link, the host SHALL copy the inventoried runtime and supervisor into a per-user generation folder keyed by the exact manifest hash, verify the copy with the unchanged single-link and SHA-256 checks and execute only from the copy. Later starts SHALL reuse a copy that verifies.

#### Scenario: Install shared through hard links
- **WHEN** every packaged mesh file is a hard link into a deployment agent's store and all hashes match the manifest
- **THEN** the host copies the runtime once, verifies every copied file as single-link and reaches Ready from the copy

#### Scenario: Ordinary single-link install
- **WHEN** the installed runtime files each have one link
- **THEN** the host verifies and runs them in place without making a copy

#### Scenario: Linked tree with changed bytes
- **WHEN** a hard-linked runtime file does not match its manifest hash or the tree has an unexpected file
- **THEN** mesh fails with a skeleton-only reason and no copy is published or executed

#### Scenario: Copy reused or repaired
- **WHEN** a later start finds the generation folder verified, or finds it changed, linked or incomplete
- **THEN** it reuses the verified copy without copying, or rebuilds it once before launch and fails the mesh if that rebuild does not verify

#### Scenario: Copy path would exceed MAX_PATH
- **WHEN** the longest plain path of the published copy would exceed 259 characters
- **THEN** the host copies nothing, fails the mesh with a path-length cause in the host log and refuses the same way on later starts without copying

#### Scenario: Made copy fails verification
- **WHEN** a freshly made copy does not verify
- **THEN** the host records the failed generation and later starts of the same inputs fail with that cause without copying again

#### Scenario: Copy cancelled or out of time
- **WHEN** Stop, owner loss, a consumer watchdog or the copy allowance ends the copy
- **THEN** no generation is published, no processor starts and the next start begins a fresh copy

### Requirement: Packaged mesh failures reach the host log

The packaged host SHALL write every mesh failure, including failures on the background verification and launch thread, to its host log with the page reason and an internal cause, naming at most a package-relative file and never an absolute path or the gateway credential.

#### Scenario: Background verification fails
- **WHEN** verification refuses a runtime file after start returned a descriptor
- **THEN** host.log contains one `[mesh] Failed:` line with the reason and cause for that launch
