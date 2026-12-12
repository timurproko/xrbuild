# Platform targets delta

## MODIFIED Requirements

### Requirement: Shared platform Run declaration

Each supported platform SHALL have one ordered, checked Run declaration covering parameters, controls, options, defaults, conditions, preset participation, summaries, safe bindings, capabilities and feature tabs in an owner-bound registry. Page fields, preset editing/lifecycle, summaries and feature applicability, as well as server preset processing, SHALL consume that declaration without per-platform parameter lists.

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in platform's Run declaration is read from the registry
- **THEN** it passes the same validation as a declaring plugin and reproduces main's fields, options, defaults, locks and preset keys

#### Scenario: Server presets follow the declaration
- **WHEN** a Run preset is saved, validated, classified or used by Build or Export
- **THEN** its parameters and stored keys come from the owning platform's checked declaration and bindings, without a fixed per-platform key list

#### Scenario: Page consumers share declared behavior
- **WHEN** a platform's Run fields, Save preset editor, summary or feature settings are rendered
- **THEN** their parameters, defaults, labels, participation and conditions come from the checked declaration
- **AND** existing per-consumer behavior, presentation, wording and storage compatibility remain unchanged, including the disabled-provider Fullscreen difference

#### Scenario: Optimistic settings and platform saves
- **WHEN** parameter edits, platform presses or surface changes overlap with save acknowledgements, failures or project refreshes
- **THEN** fields, chips, Custom and feature tabs follow the latest owned optimistic state and roll back together when that intent fails
- **AND** older completions cannot settle a newer request or change another project's selection

## ADDED Requirements

### Requirement: Declaration-only Run parameter extension

A public packager SHALL gain support for a new switch and dropdown by declaring them, without edits to field, preset, persistence, comparison or summary consumers. Both parameters SHALL participate in Run fields, Save preset, persistence, restore, Custom detection, reset and chips according to their declaration, within the existing admission and owner boundaries.

#### Scenario: New public packager parameters round trip
- **WHEN** a discovered public packager declares a new switch and dropdown and the person saves non-default values through Save preset
- **THEN** both appear in Run and Save preset, persist under the checked owner, and restore after reload and preset application
- **AND** editing either makes the selection Custom and chips show the declared selected labels without any consumer edits

#### Scenario: Defaults and declared visibility
- **WHEN** the person resets that platform or a declared parameter or feature condition changes
- **THEN** defaults, visible fields, chips and eligible feature tabs follow the same declaration without adding a production parameter or changing launch or packaging policy
