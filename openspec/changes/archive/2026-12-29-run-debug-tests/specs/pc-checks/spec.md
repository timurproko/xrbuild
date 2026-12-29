## ADDED Requirements

### Requirement: Selectable comparisons share one execution engine
The panel and CLI SHALL dispatch real checks through one registry. A check SHALL run its full ordered comparison or independently prepare a named part. A check SHALL NOT replace missing measurements or wearer observations with a pass.

#### Scenario: An independent later part
- **WHEN** a later part is selected before any other part
- **THEN** the engine prepares its prerequisites and runs only that part without requiring earlier results

#### Scenario: Full comparison
- **WHEN** all steps is selected
- **THEN** every required variant runs in order with automatic setting changes and one attributable report

#### Scenario: A stopped or stalled run
- **WHEN** preparation fails, the user stops, or a fresh frame fails to arrive
- **THEN** the engine records the stage, retires only owned work, and preserves unrelated settings and applications
