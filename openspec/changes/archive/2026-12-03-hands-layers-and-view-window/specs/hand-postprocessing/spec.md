## MODIFIED Requirements

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose the existing capture-only refiner as Corrective skeleton with pre-filter policy and allow another module to register without provider-specific ingress code. Off SHALL remain the default. Experimental availability SHALL NOT claim improved physical accuracy, acceptable visual quality or plugin-owned temporal behavior.

#### Scenario: First available module
- **WHEN** the person explicitly selects Corrective skeleton in a compatible live consumer
- **THEN** its adapter runs through the same validated ingress as other modules, subject to the same runtime allowance and raw-bypass policy

#### Scenario: Independent corrector registration
- **WHEN** another available module registers with pre-filter policy and fixed capture lengths
- **THEN** it can be selected without rewriting source-specific transport or adding a new control

#### Scenario: Lazily loaded module in the panel
- **WHEN** Hands loads Corrective skeleton from the panel's SDK
- **THEN** every module it imports, statically or on demand, is served, so adding the layer never fails on a missing file
