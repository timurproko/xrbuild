# Platform Run declaration delta

## ADDED Requirements

### Requirement: Shared platform Run declaration

Each supported platform SHALL have one ordered, checked Run declaration of parameter identity, label, control, options, default, conditions, preset participation, summary policy, admitted bindings, capabilities and feature-owned tabs. Desktop, Browser and declaring plugins SHALL use the same contract, gathered in one owner-bound registry. Server-side Run preset processing SHALL derive parameters and keys from it.

#### Scenario: Desktop and Browser use the public shape
- **WHEN** either built-in platform's Run declaration is read from the registry
- **THEN** it passes the same validation as a declaring plugin and reproduces main's fields, options, defaults, locks and preset keys

#### Scenario: Server presets follow the declaration
- **WHEN** a Run preset is saved, validated, classified or used by Build or Export
- **THEN** its parameters and stored keys come from the owning platform's checked declaration and bindings, without a fixed per-platform key list

### Requirement: Headless deterministic Run behavior

Run declarations SHALL be evaluable from explicit data into field models, effective values, preset save/load/apply/compare/reset results, chips and visible settings tabs, with no DOM, browser, server or hidden IO. Identical immutable inputs SHALL give identical results. A preset SHALL be read and applied in its checked owner's namespace without the caller naming the owner.

#### Scenario: Plain Node model conformance
- **WHEN** a caller supplies a declaration, saved records, option/runtime facts and an operation to the headless model
- **THEN** it receives deterministic data without DOM shims, sleeps, hardware, network or filesystem setup
- **AND** the timed fast set starts no server and reads no files

#### Scenario: A plugin preset round trip
- **WHEN** a plugin platform's values are saved as a preset, loaded and applied, and a snapshot is then taken
- **THEN** the values are written and read under that plugin's own logical key and the restored preset is selected

### Requirement: Deterministic queued Run and platform transitions

Run save and platform-slot state SHALL expose deterministic data/event transitions with explicit effects. Selected-slot and order queues SHALL preserve confirmed state, pending intent, press/surface-switch identity and rollback ownership. Stale completions SHALL NOT replace newer choices or another project's state. No-op order changes SHALL emit no write.

#### Scenario: Failed press followed by a surface switch
- **WHEN** a platform press is followed by a surface switch and its save fails without a newer platform press
- **THEN** the shared slot rolls back to the last confirmed choice on both surfaces and the failed choice cannot be saved again merely by returning to Run

#### Scenario: Newer press and stale failure
- **WHEN** a newer platform press occurs before an older save failure completes
- **THEN** the older failure cannot undo the newer intent, and a table-driven event trace produces the same result without real delays

#### Scenario: A press during a conflict rebase
- **WHEN** a platform save gets a conflict, is rebased, and a different platform is pressed before the rebase completes
- **THEN** the rebase settles only the presses it carried, and the newer choice is written afterwards and settled by its own write

#### Scenario: Parent and child field edits
- **WHEN** removing a default deletes a parent object and queued edits subsequently set its child or sibling while a write is pending
- **THEN** the final intended subtree survives merge and acknowledgement rebasing, with rollback affecting only the still-owned failed intent

#### Scenario: Cross-surface order saves
- **WHEN** quick order changes occur across Run and Build with interleaved success, failure and refreshed layout events
- **THEN** their data-only transition trace retains one consistent shared order and ignores stale receipts without affecting selected-slot state

### Requirement: Existing Run state loads without migration writes

Existing presets, Custom values and selected-preset preferences SHALL load unchanged, with declared defaults resolved in memory and no writes at read time. Legacy built-in record shapes SHALL keep main's admission and refusal messages. Undeclared plugins SHALL keep target-derived behavior. Unavailable plugin records SHALL be preserved. Revision, locking, atomic-write and admission checks SHALL remain effective.

#### Scenario: Existing Desktop, Browser and Headset records
- **WHEN** a prior preset store, manifest and browser preferences are opened
- **THEN** their files and keys are unchanged, every record main accepted still loads, and omitted default values compare equal to explicit defaults

#### Scenario: No Run declaration
- **WHEN** a legacy host or web platform plugin declares no Run parameters or capabilities
- **THEN** it keeps the same target-derived Run behavior and capabilities without a plugin source change

#### Scenario: Unavailable owner
- **WHEN** a preset belongs to a plugin whose declaration is unavailable
- **THEN** it is retained and cannot apply unchecked settings, while available platform presets remain usable

#### Scenario: Concurrent write
- **WHEN** a preset mutation supplies a stale revision or collides with an owned lock
- **THEN** it is refused without replacing existing state

### Requirement: Models reproduce main's per-platform behavior

The headless models SHALL reproduce main's Desktop, Browser and Headset field order, option order, defaults, locks, tooltips, chips, preset payloads, Custom comparison and tab visibility, as pinned by independent baseline cases. Where main gives different answers in different consumers, each consumer's model answer SHALL match main's for that consumer.

#### Scenario: Before and after per-platform cases
- **WHEN** baseline cases taken from main are replayed against the headless models
- **THEN** fields, preset values, payloads, Custom transitions, chips and feature tabs match, without adding Run fields or changing Headset packaging policy

#### Scenario: A disabled external display provider
- **WHEN** a saved external display's provider is disabled and Fullscreen is saved off
- **THEN** the Fullscreen field shows the saved value as main's switch does, while chips and Custom comparison count the display as fullscreen as main's current values do
