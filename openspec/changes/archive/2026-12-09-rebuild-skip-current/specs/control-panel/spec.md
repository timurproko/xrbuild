## ADDED Requirements

### Requirement: Rebuild skips current native output

Rebuild SHALL compile the host and the selected native plugins only when the freshness check used before Run reports them missing or outdated, and SHALL name each skipped step in its log. Rebuild all SHALL rebuild application components and compile the host and plugins regardless of their state, as Rebuild did before, with the same dialog, guards and cancellation as Rebuild.

#### Scenario: Nothing changed
- **WHEN** Rebuild is pressed while components, host and plugins are current
- **THEN** no compiler or package manager runs, and the log says the host and plugins are current

#### Scenario: Only components changed
- **WHEN** Rebuild is pressed after an embedded plugin file changed and no native source changed
- **THEN** application components are rebuilt and the native step is skipped

#### Scenario: Only a plugin contribution is not current
- **WHEN** Rebuild is pressed while the host and plugins are current but a plugin's native-rebuild contribution, such as the camera bridge, reports that it is not current
- **THEN** only that plugin's contributions run, the host and plugins are not compiled, and the log says the host and plugins are current

#### Scenario: Rebuild all
- **WHEN** Rebuild all is chosen while everything is current
- **THEN** components are built into a new generation and the host and plugins are compiled

### Requirement: Unchanged host output keeps its runtime

When a host build produces output whose content fingerprint equals the published runtime's, and that runtime still matches its receipt, the panel SHALL keep that runtime and record the new source fingerprint, without copying or re-verifying it. Any difference, a missing receipt or a changed runtime SHALL publish a new verified runtime.

#### Scenario: Comment-only source change
- **WHEN** a host source changes and the compiled files are byte-identical to the published runtime
- **THEN** the receipt records the new sources with the same runtime, and no new runtime folder is created

#### Scenario: Published runtime was altered
- **WHEN** the published runtime no longer matches its receipt
- **THEN** a new runtime is published and verified before it is used

### Requirement: Component installs reuse a package store

Installs of the embedded workspace SHALL share one package store per lock file and pinned package manager, and SHALL install offline when that store is complete. They SHALL stay frozen, with lifecycle scripts disabled and files copied into the generation. A failed offline install SHALL remove that store and install online once. Cache cleanup SHALL keep the current lock file's store.

#### Scenario: Second rebuild with the same lock file
- **WHEN** application components are rebuilt again and the lock file is unchanged
- **THEN** no package is downloaded and the generation holds only plain single-link files

#### Scenario: Lock file changed
- **WHEN** the embedded lock file changes
- **THEN** the install uses a new store and downloads what it needs

#### Scenario: Damaged store
- **WHEN** an offline install fails because the store is incomplete or damaged
- **THEN** the store is removed, the install runs online once, and the job fails only if that fails too

#### Scenario: Two installs of one store
- **WHEN** a second job installs from a store while another install from it is running
- **THEN** it waits for that install, so a store is never removed or cleaned up while an install uses it
