## MODIFIED Requirements

### Requirement: Extensible experimental correction module

The shared registration path SHALL expose Smoothing as an engine that owns smoothing and prediction, with seven declared settings, and allow another module to register without provider-specific ingress code. Off SHALL remain the default and correction SHALL NOT be enabled by default.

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

## ADDED Requirements

### Requirement: Constraints module

The core module `core/constraints` SHALL declare `post-filter` and fix bone orientations on the joints it is given. The wrist, the knuckles and the thumb base SHALL stay where they were, and joint positions SHALL keep the incoming bone lengths. A plugin declaring `post-filter` SHALL be refused.

#### Scenario: Sideways and backward bends
- **WHEN** Constraints runs on the rig recording after Off or after Smoothing
- **THEN** at most 0.5 percent of finger joints have a side angle over 15 degrees, none bends its end joint backward past 20 degrees, none spreads past 30 degrees, and at most 10 percent have an end joint more than 30 degrees from two thirds of the middle joint's bend

#### Scenario: Fingertips stay put
- **WHEN** Constraints runs on the same recording
- **THEN** fingertips move a median of at most 2 mm and a 95th percentile of at most 6 mm from the incoming joints

#### Scenario: Left hand
- **WHEN** a hand is mirrored and its handedness is left
- **THEN** Constraints returns the mirror of the right hand's answer, thumb included

#### Scenario: Unknown side
- **WHEN** a hand's handedness is unknown
- **THEN** Constraints leaves its joints as measured

#### Scenario: Failure
- **WHEN** Constraints throws, runs over the 2 ms allowance or fails three times
- **THEN** the hand shows as if the layer were Off, and the third failure keeps it off until reset

### Requirement: Constraints frames and rotations

Each finger SHALL be solved in a frame made from the palm frame turned by that finger's own MCP spread and flex, never from its bent bones, and the thumb frame SHALL be the palm frame with a fixed opposition turn. A finger with an unmeasured joint and a hand with an unmeasured palm SHALL keep their incoming joints. The module SHALL return 21 unit rotations per hand, which the runtime keeps.

#### Scenario: Unmeasured joint
- **WHEN** one joint of a finger was not measured
- **THEN** that finger keeps its incoming joints and the other fingers are still solved

#### Scenario: Rotations
- **WHEN** Constraints solves a hand
- **THEN** each of the 21 rotations is a unit quaternion whose hinge axis is square to its bone
