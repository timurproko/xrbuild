## ADDED Requirements

### Requirement: Component installs hold only what components use

When application components are rebuilt per package and the package store is complete, the install SHALL put only the plugin packages, the workspace packages they depend on and their external dependencies into the new generation. It SHALL stay frozen against every importer of the lock file, with scripts disabled and files copied. Otherwise everything SHALL be installed, as before.

#### Scenario: Plugin file changed with a complete store
- **WHEN** a plugin file changes and application components are rebuilt per package from a complete package store
- **THEN** the generation holds no dependencies that only embedded apps use, and every plugin service loads from it

#### Scenario: An app manifest does not match the lock file
- **WHEN** an embedded app's manifest no longer matches the lock file and application components are rebuilt
- **THEN** the install fails as a frozen install does, although no app dependency is installed

#### Scenario: Store incomplete
- **WHEN** the package store has no complete marker for this lock file
- **THEN** everything is installed, without renewing the store, as before

#### Scenario: Store damaged or narrowed install failed
- **WHEN** the package store is damaged, or the narrowed offline install fails
- **THEN** the store is renewed and everything is installed online once, as before

#### Scenario: One fingerprint for everything
- **WHEN** the setting selects one fingerprint for everything
- **THEN** every package is built and everything is installed, as before
