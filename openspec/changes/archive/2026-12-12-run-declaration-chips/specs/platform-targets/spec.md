## MODIFIED Requirements

### Requirement: Shared platform Run declaration

Each supported platform SHALL have one ordered, checked Run declaration covering parameters, controls, options, defaults, conditions, presets, summaries, safe bindings, capabilities and feature tabs in an owner-bound registry. Page fields, snapshots, preset application, selected-preset and preference keys, defaults, summaries, feature sections, preset lifecycle and server presets SHALL consume that declaration without per-platform factories or copied parameter lists.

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

#### Scenario: Preset menu lifecycle follows the declaration
- **WHEN** the person selects, saves, overwrites, duplicates, renames, deletes, reorders or resets a Desktop, Browser or Headset Run preset through its menu
- **THEN** the checked declaration determines the menu's platform list, selected-versus-Custom comparison, copied values and reset defaults
- **AND** existing routes, captured revisions, record formats, refusal wording and choice timing remain unchanged, deletion keeps current values as Custom, and other platforms' records keep their positions during reorder

#### Scenario: Page values and preset application use the checked owner
- **WHEN** Run, its dialog, Build or Export reads current values, applies a preset or resets Desktop, Browser or Headset values
- **THEN** the checked owner's model determines snapshots, application patches, selected-versus-Custom state and defaults
- **AND** another owner's preset is refused with existing wording, unavailable Hands stays saved but excluded from current offered values, Dev server stays outside presets, and supplied surface facts retain their meaning

#### Scenario: Preference identity and fallback remain compatible
- **WHEN** the page resolves a selected-preset key or a Run preference with current, legacy or absent saved values
- **THEN** selected-preset suffixes and preference keys remain exact, current values take precedence over legacy aliases, and legacy preference copying keeps main's existing timing
- **AND** missing Fullscreen preferences fall back to run defaults and the manifest as before, while explicit false wins and ordinary default resolution does not rewrite user state

#### Scenario: Page summary consumes declared observations
- **WHEN** Desktop, Browser or Headset Run values are summarized
- **THEN** the checked owner's effective values and declaration determine chip text, order and visibility without per-platform chip lists
- **AND** true visible switches emit only their label, false or hidden switches emit nothing, selected choice labels and empty-input wording remain exact, and Dev server never emits a chip

#### Scenario: Summary and field availability remain consumer-specific
- **WHEN** a saved display is unavailable, providers are loading or unavailable Hands is retained in the manifest
- **THEN** main's per-consumer wording remains unchanged, including unavailable field suffixes and cached provider names or existing raw-ID and monitor fallbacks in chips
- **AND** unavailable Hands remains excluded from chips, while a disabled external display with Fullscreen saved off still contributes Fullscreen to chips without changing its saved-false field

#### Scenario: Auto cursor preview does not depend on preset record shape
- **WHEN** a declared host platform uses owner-qualified parameter records and the cursor style is Auto
- **THEN** the preview follows the model-resolved backend display and 2D state, showing the system pointer except for a 3D external display's arrow
- **AND** an absent legacy record field does not force the arrow

#### Scenario: Wrong-owner refusal precedes preference effects
- **WHEN** a preset for another platform is applied while only legacy Run preference keys exist
- **THEN** application refuses with "Choose a Run preset for the selected platform" before copying preferences or writing any manifest or settings
- **AND** the refusal causes no render or reload effects
