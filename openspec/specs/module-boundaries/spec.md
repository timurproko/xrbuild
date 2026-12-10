# module-boundaries Specification

## Purpose

Every core package publishes the entries other modules may use, and core code, tools, embedded code and tests reach
another package only through those entries, so a package can change its internals without breaking another.

## Requirements

### Requirement: Packages publish their entries

Every package under `packages/` SHALL declare an `exports` map covering what other modules import from it, test
helpers shared with other packages SHALL be published under a `./testing` entry, and runtime internals the core needs
SHALL be published under `@app/runtime/core`, documented as not part of the app API.

#### Scenario: Another package needs a runtime internal
- **WHEN** core code needs a runtime file that apps do not use
- **THEN** it imports it from `@app/runtime/core`, and app templates and embedded projects never import that entry

#### Scenario: A test needs another package's fixture
- **WHEN** a test uses a helper that lives in another package
- **THEN** it imports the helper from that package's `./testing` entry

### Requirement: Cross-package imports use published entries

Core source, tools, embedded code, native fixtures and tests SHALL import another package only by its package name
and a subpath its `exports` publishes, and SHALL NOT load another package's files by a relative or core-joined path,
except listed data reads such as runtime vendoring, served files and recipe fingerprints, each with a reason.

#### Scenario: A relative import into another package
- **WHEN** a file imports `../../<other-package>/src/<file>`
- **THEN** the module boundary test fails naming the file, line and target

#### Scenario: An unpublished subpath
- **WHEN** a file imports a package subpath that the target's `exports` does not list
- **THEN** the module boundary test fails naming the file, line and subpath

#### Scenario: A listed data read
- **WHEN** core copies or serves another package's files as data and the read is listed with its reason
- **THEN** the module boundary test passes
