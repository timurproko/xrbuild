## MODIFIED Requirements

### Requirement: Shared platform Run declaration

Each supported platform SHALL have one ordered, checked Run declaration covering parameters, controls, options, defaults, conditions, preset participation, summaries, safe bindings, capabilities and feature tabs in an owner-bound registry. Page fields, feature sections, preset lifecycle, defaults and summaries, and server preset processing SHALL consume that declaration without per-platform factories or parameter lists.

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

#### Scenario: Page preset lifecycle follows the declaration
- **WHEN** the person saves, loads, overwrites, duplicates, renames, deletes, reorders or resets a Desktop, Browser or Headset Run preset
- **THEN** the checked declaration determines values, defaults, platform list and selected-versus-Custom comparison
- **AND** the existing record format, preference keys, revision checks and wording remain unchanged, deletion keeps current values as Custom, and development-only parameters never enter presets, reset or comparison

#### Scenario: Page summary preserves verified selections
- **WHEN** the page summarizes the current Run values or a restored preset
- **THEN** chips use declaration order and selected labels, with a boolean label only while visible and on, and no chips from another platform or Dev server
- **AND** selected-but-unavailable field wording, provider-label cache fallback and the disabled-provider Fullscreen difference remain unchanged
