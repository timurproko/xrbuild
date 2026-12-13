# Spec Delta

## ADDED Requirements

### Requirement: Run summary chips name only selected values

The Run preset summary SHALL show chips only for values the person selected. An empty Input SHALL show no chip, while its selector still reads None. A switch MAY declare an off label shown while it is off; the Desktop and Browser 2D switch SHALL read 2D or 3D. A display provider's chip SHALL name its screen without its default mode.

#### Scenario: No input selected
- **WHEN** an app's Run Input is None on Desktop, Browser or Headset
- **THEN** the summary shows no input chip
- **AND** the Input selector and the saved inputs are unchanged

#### Scenario: Inputs selected
- **WHEN** Mouse and Keyboard are the selected inputs
- **THEN** the summary shows one Mouse, Keyboard chip in declaration order

#### Scenario: The active view mode
- **WHEN** the 2D switch is on or off on Desktop or Browser
- **THEN** the summary shows 2D or 3D respectively
- **AND** the switch, its saved preference and what Run starts behave as before

#### Scenario: A 3D display provider shown in 2D
- **WHEN** a display provider whose default mode is 3D is selected and the 2D switch is on
- **THEN** the display chip names the provider's screen without its mode and the mode chip reads 2D
- **AND** the Display selector still names the provider with its mode

#### Scenario: Earlier declarations stay valid
- **WHEN** a platform declaration still carries `emptyLabel` on a multi-select
- **THEN** it passes validation and the label is never shown
- **AND** an off label on a control other than a switch is refused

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
- **AND** true visible switches emit their label, false visible switches emit their declared off label or nothing, hidden switches and empty choices emit nothing, selected choice labels remain exact, and Dev server never emits a chip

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

### Requirement: Platform parameters extend Run by declaration alone

Adding an admitted switch or dropdown to a platform's public Run declaration SHALL automatically extend its fields, Run adjustment dialog, persistence, restore, Custom comparison, defaults and summary chips. Conditions, labels and order SHALL come from the declaration, without parameter-specific consumer changes. Existing platform behavior and wording SHALL remain unchanged.

#### Scenario: New conditional controls
- **WHEN** a discovered public packager declares a new switch and a dropdown whose visibility depends on that switch
- **THEN** Run and its adjustment dialog use the declared labels, options, defaults, order and visibility condition
- **AND** a visible true switch emits its label, a false switch without a declared off label or a hidden switch emits nothing, and a visible dropdown emits its selected value label

#### Scenario: Shared Save preset dialog stays unchanged
- **WHEN** the person saves the current declared Run values as a new preset
- **THEN** the unchanged Save preset dialog keeps its title, Save to and Name fields, and disabled Save until a nonblank name is entered
- **AND** parameter fields remain on Run and in the Run adjustment dialog, not inside Save preset

#### Scenario: Real preset persistence and restore
- **WHEN** the person saves both parameters with non-default values, reloads the page, changes either value and reapplies the saved preset
- **THEN** the preset survives workspace storage and reload, each edit makes the selection Custom, and applying restores both values and their chips in the checked owner's namespace
- **AND** reset uses declared defaults without affecting another platform's settings

#### Scenario: Missing display cache entry has no inherited label
- **WHEN** a saved display has a prototype-property name, no installed provider and no own cached name
- **THEN** its chip uses the saved raw display ID rather than an inherited property
- **AND** an own cached provider name still supplies the existing loading fallback
