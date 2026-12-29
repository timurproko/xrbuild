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

### Requirement: Panel UI layers import only downward

The control panel's `ui/` folder SHALL be organised in layers, lowest first: `shared`, `design-system`, `services`, `state`, `features`, `pages` and `gallery`.
A file SHALL import only files of its own layer or a lower one, so application composition depends on features and features depend on the design system, never the reverse.

#### Scenario: A lower layer imports a higher one
- **WHEN** a file under `ui/design-system/` imports a file under `ui/features/`, or a file under `ui/features/` imports one under `ui/pages/`
- **THEN** the layer test fails naming the file, the import and both layers

#### Scenario: A file imports its own or a lower layer
- **WHEN** a file under `ui/features/` imports a file under `ui/design-system/` or `ui/state/`
- **THEN** the layer test passes

### Requirement: The shared model is pure, type-checked TypeScript

The shared model in `packages/control-panel/ui/shared/models/` SHALL be TypeScript that `pnpm check:types` checks, and the panel server and the browser UI SHALL both import it. A model file SHALL import only other model files and SHALL read no DOM, storage, network, process or node API; a model file that needs such a value receives it from its caller. The JavaScript files under `ui/` SHALL be listed in a ratchet test, and that list SHALL only shrink, so new UI code is TypeScript.

#### Scenario: A model file reads the page
- **WHEN** a file under `ui/shared/models/` reads `window`, `document`, `localStorage` or a DOM member such as `querySelectorAll`
- **THEN** the purity test fails naming the file and the API it reads

#### Scenario: A model file imports outside the model folder
- **WHEN** a file under `ui/shared/models/` imports a module outside that folder, or a node built-in
- **THEN** the purity test fails naming the file and the import

#### Scenario: New UI code in JavaScript
- **WHEN** a new `.js` file is added under `ui/`
- **THEN** the ratchet test fails until the file is TypeScript, and a converted file fails until it leaves the recorded list

#### Scenario: The server imports the shared model
- **WHEN** a server module under `src/` imports a file from `ui/shared/models/`
- **THEN** the import uses the `.ts` path and the module boundary test passes
