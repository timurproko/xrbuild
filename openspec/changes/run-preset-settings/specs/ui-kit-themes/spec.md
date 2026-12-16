# UI Kit themes delta

## MODIFIED Requirements

### Requirement: Theme selection is scoped and declared per consuming app

Apps SHALL select themes through a scoped provider or controlled prop, with a side-effect-free per-app default. Explicit selections SHALL override inheritance, then app defaults. Omission SHALL fall back to Default without global state or automatic persistence. Saved project selections SHALL use the scene prop; a declared panel selector SHALL live inside App, outside the scene and Run presets.

#### Scenario: Real consuming apps
- **WHEN** UI Kit or Launcher runs with Default or Accent
- **THEN** its controls use that theme within its single runtime and no selector, message or button appears in the scene
- **AND** the app's declared selector is inside App, never a UI KIT tab, and a Run preset apply or reset does not change it

#### Scenario: Nested and independent consumers
- **WHEN** two consuming subtrees choose different themes and one changes or removes its override
- **THEN** only the affected subtree re-resolves its visuals, app defaults do not mask an explicit surrounding choice and unrelated state remains independent

#### Scenario: Declared default import
- **WHEN** a consumer imports either app's declared theme default and reusable scene without mounting them
- **THEN** it can read the default identifier and supply a controlled selection without starting a renderer, timer, network request or device

#### Scenario: Imperative selection
- **WHEN** a non-component consumer supplies a theme at construction or changes an existing object's theme
- **THEN** the same built-in styles and visual-only switching behavior are available without a provider dependency

#### Scenario: Saved consuming-project selection
- **WHEN** Launcher starts with an explicitly saved UI Kit theme or receives it through a supported live-settings path
- **THEN** the existing scene prop selects that theme for Launcher only, without changing UI Kit's default declaration or introducing theme-selection UI inside Launcher
