## ADDED Requirements

### Requirement: A 3D display's eye poses are predicted to the display time

Outside WebXR the runtime SHALL filter a 3D display's eye poses once per message and predict each eye to the frame's display time, the display lead after the draw, from its velocity low-passed at 4 Hz. The look-ahead SHALL count from the pose's poll, at most 100 ms, and scale from none at 5 cm/s to full at 10 cm/s. A stale pose (lost tracking, or a 2D view's fixed pose) SHALL NOT be predicted.

#### Scenario: A head moving at 0.3 m/s

- **WHEN** a head moves at 0.3 m/s, its eye poses are polled at 60 Hz and each frame lights the panel 66 ms after its poll
- **THEN** the drawn eye is closer to where the eye is at that time than the filtered pose alone by at least 90% of the 19.8 mm the head moves meanwhile

#### Scenario: A still head

- **WHEN** a still head's eye poses carry 0.5 mm of tracker noise
- **THEN** the drawn eye stays within 0.1 mm of the filtered pose

#### Scenario: A stale pose and a far display time

- **WHEN** the newest eye pose is stale
- **THEN** it is drawn as filtered, without prediction
- **AND** a live, moving eye is predicted no further than 100 ms past its poll

#### Scenario: The same message on two frames

- **WHEN** the page reads the same eye message again on a later frame
- **THEN** the filter and the velocity do not change
