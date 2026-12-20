## MODIFIED Requirements

### Requirement: Independent per-preset correction choice

Each hand preset SHALL store Off by default or an ordered list of skeleton layers (correction format version 2), each with a correction identity, enabled state and schema-versioned per-module settings, independently of mesh. The list SHALL hold at most one layer per place, and its order SHALL be the run order. Revision-safe writes SHALL preserve everything else, and reading or saving an idle preset SHALL NOT start anything.

#### Scenario: Existing workspace
- **WHEN** an existing preset has no correction choice
- **THEN** correction is Off and reading the preset does not create or rewrite state

#### Scenario: Unrelated fields and missing modules
- **WHEN** correction is edited, or a saved module is missing or disabled
- **THEN** source, adjustments, unrelated fields and unselected settings are preserved, the missing or disabled selection itself stays saved, and nothing is substituted for the missing module

#### Scenario: Version 1 preset
- **WHEN** a preset saved with one correction choice at version 1 is read
- **THEN** it shows as one layer with its enabled state and settings intact, and nothing is rewritten until correction is edited

#### Scenario: Layer added
- **WHEN** a skeleton layer is added to a preset that already has one
- **THEN** the new layer runs after the layers already saved

#### Scenario: Layer disabled or replaced
- **WHEN** a correction layer is switched off or another module is chosen for its place
- **THEN** per-module settings survive, the layer keeps its place in the order, and mesh/provider choices and the other layer remain unchanged

#### Scenario: Reorder
- **WHEN** a reorder names every saved layer once, in a new order
- **THEN** the preset saves that order with each layer's enabled state and settings unchanged, and a run applies the layers in that order

#### Scenario: Stale reorder
- **WHEN** a reorder names other layers than the saved ones, or comes from an older revision
- **THEN** it is refused and the saved order stays

#### Scenario: Concurrent edits
- **WHEN** two editors change unrelated fields or the same correction field
- **THEN** unrelated changes are preserved and same-field conflicts require explicit recovery rather than overwriting either intention
