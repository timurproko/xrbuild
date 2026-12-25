# Hand-postprocessing spec delta

## MODIFIED Requirements

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose Smoothing as an engine that owns smoothing and prediction, with six declared settings, and allow another module to register without provider-specific ingress code. Off SHALL remain the default and correction SHALL NOT be enabled by default. Smoothing SHALL carry each pose from its capture to the draw at the estimated velocity, and on from the draw by Prediction's share of the display lead, never further than the estimate is certain of; a moving hand SHALL be kept up for at least the hand filter's late-pose window, moved by the display lead beyond 8 ms. Smoothing SHALL glide each new pose in by the hand filter's rule.

#### Scenario: First available module
- **WHEN** the person explicitly selects Smoothing in a compatible live consumer
- **THEN** its adapter runs through the same validated ingress as other modules, subject to the same runtime allowance and raw-bypass policy
- **THEN** it gates outliers, fits the palm as one rigid body, estimates the palm and bone directions with speed-dependent noise, enforces learned bone lengths and the palm shape, and predicts the pose to display time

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
- **WHEN** Smoothing predicts a hand moving at 1 m/s tracked at 60, 30 or 26 fps, poses arrive 25, 40 or 61 ms after capture and the page's display lead is 69 ms
- **THEN** every draw until the next pose shows the wrist within 3 mm of where it is when the frame lights the panel

#### Scenario: Smoothing's look-ahead follows the measured delay
- **WHEN** Smoothing at a 69 ms display lead draws a pose 300 ms after its capture
- **THEN** the pose is carried to the window's limit: the delay plus 1.5 intervals, never under 50 ms, plus the lead past 8 ms and an interval of fade, not to where the hand is 300 ms on

#### Scenario: Smoothing at the default display lead
- **WHEN** the display lead is 8 ms or shorter
- **THEN** Smoothing draws the same joints as when the runtime gives no display lead

#### Scenario: Smoothing glides a new pose in
- **WHEN** Smoothing, told a 69 ms display lead, draws a recorded hand with a PC's own camera arrivals and draw times at tracking about 59 fps
- **THEN** under 45% of the moving wrist's draws step under half or over 1.5 times its true step, with a step error under 6.5 mm and the wrist trailing under 12 mm

#### Scenario: Smoothing at slower tracking
- **WHEN** Smoothing, told a 69 ms display lead, draws that recorded hand with the PC's own camera arrivals and draw times and tracker passes long enough for tracking about 31 or 26 fps
- **THEN** the moving wrist trails where it is when the frame lights the panel by no more than 1 mm beyond what the hand filter's wrist trails in the same replay
