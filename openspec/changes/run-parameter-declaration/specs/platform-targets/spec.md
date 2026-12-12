# Platform Run declaration delta

## ADDED Requirements

### Requirement: Shared platform Run declaration

Each supported platform SHALL provide one ordered Run declaration describing parameter identity, label, control, options, default, visibility, preset participation, summary policy, admitted value bindings, capabilities and feature-owned settings tabs. Desktop, Browser and declaring plugins SHALL use the same contract. All Run/preset consumers SHALL derive parameter behavior from it, without platform-specific field factories, chip lists or preset key lists.

#### Scenario: A platform adds ordinary parameters
- **WHEN** a fixture platform adds one switch and one dropdown only to its declaration
- **THEN** both appear in Run and Save preset, save and restore through the server-backed preset store, make the selection Custom when edited, and produce the declared summary chips
- **AND** no renderer, modal, store, comparison or chip code changes are required

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in platform's Run values are displayed or processed
- **THEN** the same declaration semantics used by a declaring plugin determine fields, defaults, comparison, reset and persistence

### Requirement: Headless deterministic Run behavior

Run declarations SHALL be evaluable from explicit data inputs into field models, effective values, preset save/load/compare/reset results, chips and visible settings tabs without a DOM, browser, server or hidden IO. Rendering and persistence adapters SHALL consume those same results rather than implement parallel behavior. Identical immutable inputs SHALL produce identical results.

#### Scenario: Plain Node model conformance
- **WHEN** a caller supplies a declaration, saved records, option/runtime facts and an operation to the headless model
- **THEN** it receives the same decisions used by Run and preset rendering without DOM shims, sleeps, hardware, network or filesystem setup
- **AND** exhaustive platform/input/visibility combinations are checkable as data-only cases while browser coverage is limited to thin wiring and actual page behavior

#### Scenario: Declaration-only extension without a page
- **WHEN** a fixture adds a switch and dropdown only to its declaration
- **THEN** headless fields, persistence projection, restore, Custom comparison, reset and chips all include them automatically
- **AND** a separate real-page/server smoke confirms the adapters use those results

### Requirement: Deterministic queued Run and platform transitions

Run save and platform-slot state SHALL expose deterministic data/event transitions with explicit effects for adapters. Selected-slot and order queues SHALL preserve confirmed state, pending field intent, press/surface-switch identity and rollback ownership. Stale completions SHALL NOT replace newer choices or another project's state. No-op order changes SHALL emit no write.

#### Scenario: Failed press followed by a surface switch
- **WHEN** a platform press is followed by a surface switch and its save fails without a newer platform press
- **THEN** the shared slot rolls back to the last confirmed choice on both surfaces and the failed choice cannot be saved again merely by returning to Run

#### Scenario: Newer press and stale failure
- **WHEN** a newer platform press occurs before an older save failure completes
- **THEN** the older failure cannot undo the newer intent, and a table-driven event trace produces the same result without real delays

#### Scenario: Parent and child field edits
- **WHEN** removing a default deletes a parent object and queued edits subsequently set its child or sibling while a write is pending
- **THEN** the final intended subtree survives merge and acknowledgement rebasing, with rollback affecting only the still-owned failed intent

#### Scenario: Cross-surface order saves
- **WHEN** quick order changes occur across Run and Build with interleaved success, failure and refreshed layout events
- **THEN** their data-only transition trace retains one consistent shared order and ignores stale receipts without affecting selected-slot state

### Requirement: Declared effective values govern every Run view

Run fields, preset modal, client/server preset validation, Custom comparison, reset, defaults and summaries SHALL use the same declared effective values and conditions. Hidden or unavailable values SHALL remain stored unless explicitly changed. Dynamic choices SHALL retain valid saved selections while unavailable, and forced rules SHALL preserve existing locks and explanations.

#### Scenario: Consistent fields and preset projection
- **WHEN** any platform's effective values change and its preset modal is opened
- **THEN** the Run and modal fields agree immediately, projected preset keys match preset-participating parameters, and chips reflect visible effective selections without values leaking from another platform

#### Scenario: Forced fullscreen
- **WHEN** the Desktop display requires fullscreen
- **THEN** its field is checked and disabled with the existing explanation, its effective summary includes Fullscreen, and the ignored stored flag does not make an otherwise matching preset Custom

#### Scenario: Reset and restore
- **WHEN** a declared parameter is changed, a preset is saved and restored, or Reset to defaults is chosen
- **THEN** its value follows the same declared validation, binding and default rules across all those operations

#### Scenario: Dynamic choices are temporarily unavailable
- **WHEN** a previously saved display or input is not currently offered
- **THEN** reading presets does not erase it or rewrite the store and existing unavailable-choice behavior remains available

### Requirement: Declared summaries and development-only exclusions

A visible switch SHALL contribute only its label when true and nothing when false. Visible choice parameters SHALL contribute selected option labels in declaration order. Hidden or summary-disabled parameters SHALL contribute nothing. A parameter declared outside presets SHALL be excluded from preset editing, storage, comparison and preset reset; Dev server SHALL use that exclusion and retain its existing Platform-row placement.

#### Scenario: Switch and choice chips
- **WHEN** a fixture switch is on and its dropdown selects a non-default option
- **THEN** chips contain the switch label without on/off wording and the selected option label
- **AND** switching off or hiding the switch removes only its chip

#### Scenario: Dev server changes
- **WHEN** Dev server alone is toggled
- **THEN** it remains absent from Save preset, payloads and summaries, the selected preset stays selected, and preset reset does not change it

### Requirement: Feature tabs are declared against effective settings

Feature-owned settings tabs SHALL share the declaration condition mechanism on every platform and evaluate optimistic effective values, including the selected Build preset. Debug SHALL require declared overlay support and module availability. Hiding an active feature tab SHALL select and remember RUN immediately. Failed writes SHALL restore field and tab availability together without resurrecting a hidden active tab.

#### Scenario: Mouse and Hands ownership
- **WHEN** Mouse or Hands is absent from effective platform inputs
- **THEN** its MOUSE or HANDS settings tab is absent through the shared condition mechanism

#### Scenario: Controllers and selected Build preset
- **WHEN** effective Headset inputs lose Controllers through a Run edit or Build preset selection while LEFT or RIGHT is active
- **THEN** both tabs disappear immediately and RUN becomes selected and remembered
- **AND** enabling Controllers restores LEFT and RIGHT after RUN, while a failed save restores availability with its field value

#### Scenario: Overlay and Publish remain unchanged
- **WHEN** a platform declares no effective overlay support or the surface is Publish
- **THEN** Debug is unavailable for that platform or the whole lower settings card is absent respectively

### Requirement: Existing Run state loads without migration writes

Existing presets, Custom values and selected-preset preferences SHALL load unchanged with declared defaults resolved in memory and no read-time writes. Legacy built-in record shapes SHALL remain supported. Undeclared plugins SHALL retain target-derived behavior. Unavailable plugin records SHALL be preserved rather than corrupting unrelated presets. Existing revision, locking, atomic-write and admission checks SHALL remain effective.

#### Scenario: Existing Desktop, Browser and Headset records
- **WHEN** a prior preset store, manifest and browser preferences are opened
- **THEN** their files and keys are unchanged, each platform keeps its values and separate preset selection, and omitted default values compare equivalently to explicit defaults

#### Scenario: No Run declaration
- **WHEN** a legacy host or web platform plugin declares no Run parameters or capabilities
- **THEN** it keeps the same target-derived Run behavior and overlay applicability without a plugin source change

#### Scenario: Unavailable owner
- **WHEN** a preset belongs to a plugin whose declaration is unavailable
- **THEN** it is retained and cannot apply unchecked settings, while available platform presets remain usable

#### Scenario: Concurrent write
- **WHEN** a preset mutation supplies a stale revision or collides with an owned lock
- **THEN** it is refused without replacing existing state

### Requirement: Declaration migration preserves platform parity

The shared declaration migration SHALL retain existing Desktop, Browser and Headset field order, option order, defaults, layout, locks, preset behavior, chips, feature visibility and optimistic rollback. Shared Run/Build slot selection and ordering, non-Headset Embedded controls, unsupported Headset Run and Publish presentation SHALL remain unchanged. The refactor SHALL NOT add selectable Headset content or startup policy.

#### Scenario: Before and after per-platform cases
- **WHEN** independent baseline cases are captured for each platform before migration and replayed against the shared headless production models after extraction
- **THEN** matching fields, modal values, preset payloads, Custom transitions, chips, reload behavior and feature tabs produce the same results, without introducing production Run fields or altering separately owned Headset packaging policy
- **AND** a small per-platform browser happy path checks fields, preset wiring and platform switching while actual focus, drag and floating geometry retain real-page coverage

#### Scenario: Rapid optimistic changes
- **WHEN** run switches or feature selections change rapidly during delayed or failing saves
- **THEN** the latest intent appears immediately across fields, chips and tabs and the existing queued-write and rollback behavior is retained
