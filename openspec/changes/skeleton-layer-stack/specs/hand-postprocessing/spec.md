## MODIFIED Requirements

### Requirement: Independent per-preset correction choice

Each hand preset SHALL store Off by default or an ordered list of skeleton layers (correction format version 2), each with a correction identity, enabled state and schema-versioned per-module settings, independently of mesh. The list SHALL hold at most one layer per place, in run order, Smoothing before Constraints. Revision-safe writes SHALL preserve everything else, and reading or saving an idle preset SHALL NOT start anything.

#### Scenario: Existing workspace
- **WHEN** an existing preset has no correction choice
- **THEN** correction is Off and reading the preset does not create or rewrite state

#### Scenario: Unrelated fields and missing modules
- **WHEN** correction is edited, or a saved module is missing or disabled
- **THEN** source, adjustments, unrelated fields and unselected settings are preserved, the missing or disabled selection itself stays saved, and nothing is substituted for the missing module

#### Scenario: Version 1 preset
- **WHEN** a preset saved with one correction choice at version 1 is read
- **THEN** it shows as one layer with its enabled state and settings intact, and nothing is rewritten until correction is edited

#### Scenario: Layer disabled or replaced
- **WHEN** a correction layer is switched off or another module is chosen for its place
- **THEN** per-module settings survive and mesh/provider choices and the other layer remain unchanged

#### Scenario: Concurrent edits
- **WHEN** two editors change unrelated fields or the same correction field
- **THEN** unrelated changes are preserved and same-field conflicts require explicit recovery rather than overwriting either intention

## ADDED Requirements

### Requirement: Skeleton layers run together

Enabled skeleton layers SHALL activate and be delivered as one stack that live consumers apply and acknowledge together, with the stack's key naming every layer. Hands and managed apps SHALL run the same stack in the same order. A stack of one layer SHALL behave as a single correction did before.

#### Scenario: Both layers delivered
- **WHEN** Smoothing and Constraints are enabled and a run starts
- **THEN** the run receives both layers, status reports applied only after the stack is applied, and the corrected skeleton equals Smoothing's output passed through Constraints

#### Scenario: One layer switched off
- **WHEN** one of two layers is switched off during a run
- **THEN** only that layer stops and the other keeps running as the same stage; tracked hands restart once, as at any layer change, and editing the values of a built-in layer resets nothing, while a workspace plugin layer restarts tracked hands on every edit

### Requirement: Build omits every skeleton layer

Packaging, native export and publication SHALL leave out every enabled skeleton layer, and the Build report SHALL name each omitted layer and state that the packaged app runs without them.

#### Scenario: Build with two layers selected
- **WHEN** a Hand app is packaged with Smoothing and Constraints enabled
- **THEN** Build proceeds without correction and its report names both layers
