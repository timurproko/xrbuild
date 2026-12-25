## ADDED Requirements

### Requirement: Panel UI layers import only downward

The control panel's `ui/` folder SHALL be organised in layers, lowest first: `shared`, `design-system`, `services`, `state`, `features`, `pages` and `gallery`.
A file SHALL import only files of its own layer or a lower one, so application composition depends on features and features depend on the design system, never the reverse.

#### Scenario: A lower layer imports a higher one
- **WHEN** a file under `ui/design-system/` imports a file under `ui/features/`, or a file under `ui/features/` imports one under `ui/pages/`
- **THEN** the layer test fails naming the file, the import and both layers

#### Scenario: A file imports its own or a lower layer
- **WHEN** a file under `ui/features/` imports a file under `ui/design-system/` or `ui/state/`
- **THEN** the layer test passes
