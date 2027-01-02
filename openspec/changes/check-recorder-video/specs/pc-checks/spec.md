## ADDED Requirements

### Requirement: Recorder video comparison

Debug Tests SHALL offer a separate Recorder video test. One Play SHALL compare the offered formats in 2D and 3D, and check resize and app-end settlement. It SHALL read saved clips back and leave unobserved evidence Incomplete and observed broken output Failed.

#### Scenario: An unidentified Video Start
- **WHEN** Start does not return the clip identity
- **THEN** the check closes its own app and ends the comparison without sending a Video Stop or crediting another clip

### Requirement: Play to saved Results deadline

All Debug Tests SHALL share one monotonic five-minute limit from Play through admission, app launch, execution, owned cleanup, and saving Results. Preparing Prerequisites SHALL remain outside that limit.

#### Scenario: The run reaches its deadline
- **WHEN** a Debug Test lacks time for more work after Play
- **THEN** it stops admitting work, uses the reserved time for cleanup and Results, and does not report missing evidence as a pass
