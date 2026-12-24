## MODIFIED Requirements

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose Smoothing as an engine that owns smoothing and prediction, with seven declared settings, and allow another module to register without provider-specific ingress code. Off SHALL remain the default and correction SHALL NOT be enabled by default. Smoothing's Prediction limit SHALL move later by the page's display lead beyond 8 ms. Smoothing SHALL glide each new pose in from its newest draw by the hand filter's rule.

#### Scenario: First available module
- **WHEN** the person explicitly selects Smoothing in a compatible live consumer
- **THEN** its adapter runs through the same validated ingress as other modules, subject to the same runtime allowance and raw-bypass policy

#### Scenario: Independent corrector registration
- **WHEN** another available module registers with either filtering policy
- **THEN** it can be selected without rewriting source-specific transport or adding a new control

#### Scenario: Lazily loaded module in the panel
- **WHEN** Hands loads Smoothing from the panel's SDK
- **THEN** every module it imports, statically or on demand, is served, so adding the layer never fails on a missing file

#### Scenario: Settings change without rebuilding
- **WHEN** only setting values of the selected module change and the module can configure itself
- **THEN** the running instance receives them without a new stage, reset or boundary, and a module that cannot configure itself is rebuilt as before

#### Scenario: Pose-space engine
- **WHEN** Smoothing processes a hand
- **THEN** it gates outliers, fits the palm as one rigid body, filters unit bone directions, enforces learned bone lengths and the palm shape, and predicts the pose to display time

#### Scenario: Smoothing at a measured display lead
- **WHEN** Smoothing predicts a hand moving at 1 m/s tracked at 60 fps, poses arrive 25 ms after capture and the page's display lead is 69 ms
- **THEN** every draw until the next pose shows the wrist within 3 mm of where it is when the frame lights the panel
- **AND** a pose too old for the limit is carried at most Prediction plus 61 ms past its capture

#### Scenario: Smoothing at the default display lead
- **WHEN** the display lead is 8 ms or shorter
- **THEN** Smoothing draws the same joints as when the runtime gives no display lead

#### Scenario: Smoothing glides a new pose in
- **WHEN** Smoothing, told a 69 ms display lead, draws a recorded hand with a PC's own camera arrivals and draw times at tracking about 59 fps
- **THEN** under 45% of the moving wrist's draws step under half or over 1.5 times its true step, with a step error under 6.5 mm and the wrist trailing under 12 mm
