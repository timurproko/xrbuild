## ADDED Requirements

### Requirement: Panel server layers import only downward

The control panel server (`packages/control-panel/src`) SHALL be organised in layers, lowest first: shared models
(`ui/shared/models`), platform (`src/platform`), flat helper files (`src/*.ts`), feature modules (`src/features/<id>`) and
the app (`src/panel.ts` and `src/server.ts`). A file SHALL import only files of its own layer or a lower one. A feature
SHALL reach another feature only through that feature's `contracts.ts`, and `src` SHALL read `ui/` only through
`ui/shared/models`. Imports that break these rules today SHALL be listed with their file and target, and a listed
import SHALL be removed from the list when it no longer exists.

#### Scenario: A platform file imports the app
- **WHEN** a file under `src/platform/` imports `src/panel.ts` or `src/server.ts`
- **THEN** the server layer test fails naming the file, the line and both layers

#### Scenario: A feature imports another feature's service
- **WHEN** a file under `src/features/<a>/` imports a file under `src/features/<b>/` other than its `contracts.ts`
- **THEN** the server layer test fails naming the file, the line and the feature whose contracts it should use

#### Scenario: A listed import is removed
- **WHEN** a listed import no longer appears in the source
- **THEN** the server layer test fails until its entry is removed from the list

### Requirement: Source files stay under a size budget

Core source files under `packages`, `native`, `tools` and `embedded/plugins` (`.ts`, `.tsx`, `.js`, `.mjs`, `.cpp`, `.h` and
`.css`, excluding tests, `third_party` and generated files) SHALL stay at or under 800 lines. A file over 800 lines SHALL
be listed with a ceiling and a reason. A listed file SHALL stay at or under its ceiling, SHALL be removed from the list
once it is 800 lines or fewer, and an unlisted file SHALL NOT pass 800 lines.

#### Scenario: An unlisted file passes 800 lines
- **WHEN** a core source file that is not listed grows past 800 lines
- **THEN** the size budget test fails naming the file and its line count, and the change moves code into a feature or lists the file with a ceiling and a reason in the same pull request

#### Scenario: A listed file passes its ceiling
- **WHEN** a listed file grows past its ceiling
- **THEN** the size budget test fails naming the file, its line count and its ceiling
