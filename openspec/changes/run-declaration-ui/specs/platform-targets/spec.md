# Platform targets delta

## MODIFIED Requirements

### Requirement: Shared platform Run declaration

Each supported platform SHALL have one ordered, checked Run declaration covering parameters, controls, options, defaults, conditions, preset participation, summaries, safe bindings, capabilities and feature tabs in an owner-bound registry. Page Run and dialog fields and feature settings sections, as well as server preset processing, SHALL consume that declaration without per-platform field factories.

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in platform's Run declaration is read from the registry
- **THEN** it passes the same validation as a declaring plugin and reproduces main's fields, options, defaults, locks and preset keys

#### Scenario: Server presets follow the declaration
- **WHEN** a Run preset is saved, validated, classified or used by Build or Export
- **THEN** its parameters and stored keys come from the owning platform's checked declaration and bindings, without a fixed per-platform key list

#### Scenario: Page fields and feature sections share declared behavior
- **WHEN** a platform's Run fields, Run dialog fields or feature settings sections are rendered
- **THEN** their parameters, defaults, labels, locks and conditions come from the checked declaration of the platform's registry owner
- **AND** existing per-consumer behavior, presentation, wording and storage compatibility remain unchanged, including the disabled-provider Fullscreen difference

#### Scenario: Optimistic platform saves
- **WHEN** platform presses, surface switches, Run pins or slot-order drops overlap with save acknowledgements, failures or project refreshes
- **THEN** the page follows the latest owned optimistic state and rolls back when that intent fails
- **AND** older completions cannot settle a newer request or change another project's selection
