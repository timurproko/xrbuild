## MODIFIED Requirements

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose Corrective skeleton as a pose-space engine that owns smoothing and prediction (outlier gate, rigid palm, learned bone lengths, hinge projection, One Euro filtering of palm pose and unit bone directions, display-time prediction) with eight declared settings, and allow another module to register without provider-specific ingress code. Off SHALL remain the default. Experimental availability SHALL NOT claim improved physical accuracy, acceptable visual quality and SHALL NOT enable correction by default.

#### Scenario: First available module
- **WHEN** the person explicitly selects Corrective skeleton in a compatible live consumer
- **THEN** its adapter runs through the same validated ingress as other modules, subject to the same runtime allowance and raw-bypass policy

#### Scenario: Independent corrector registration
- **WHEN** another available module registers with either filtering policy
- **THEN** it can be selected without rewriting source-specific transport or adding a new control

#### Scenario: Lazily loaded module in the panel
- **WHEN** Hands loads Corrective skeleton from the panel's SDK
- **THEN** every module it imports, statically or on demand, is served, so adding the layer never fails on a missing file

#### Scenario: Settings change without rebuilding
- **WHEN** only setting values of the selected module change and the module can configure itself
- **THEN** the running instance receives them without a new stage, reset or boundary, and a module that cannot configure itself is rebuilt as before
