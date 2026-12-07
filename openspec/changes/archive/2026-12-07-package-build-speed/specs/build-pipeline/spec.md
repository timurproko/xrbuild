## ADDED Requirements

### Requirement: Package builds detect changes to their inputs

Build SHALL refuse a package when a closure source changes between resolution and the end of staging, when a staged file changes between staging and the end of the target, or when a target changes its input tree. Every staged file SHALL be proven by SHA-256 against the resolved inventory after it is written and after the target ran. Checks MAY run in parallel or reuse a digest, but SHALL report failures in inventory order and stop on cancellation.

#### Scenario: Source changes during staging
- **WHEN** a payload file of the closure is rewritten after resolution and before staging ends
- **THEN** staging fails naming the change and no verified tree is passed to the target

#### Scenario: Staged file changes before the target
- **WHEN** a staged file changes after the leak gate checked it and before the target builds
- **THEN** the target's first tree check refuses the build, whether or not the target has an archive adapter

#### Scenario: Target changes its input
- **WHEN** a target or its tool changes, adds or removes a file in its read-only input tree
- **THEN** the build fails naming the target, and no package is published

#### Scenario: Parallel checks fail or are cancelled
- **WHEN** several files fail a parallel check, or the build is cancelled while checks run
- **THEN** the failure reported is that of the first file in inventory order, and cancellation stops every worker before the build ends
