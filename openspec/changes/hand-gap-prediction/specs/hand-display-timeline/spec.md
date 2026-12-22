## ADDED Requirements

### Requirement: Display-time hand poses between tracker poses

The page's hand input SHALL keep a tracked hand moving between tracker poses even when poses arrive later than 50 ms. With `predict`, the default, it SHALL keep the newest pose's velocity until the next pose is due (measured capture-to-arrival delay plus one capture interval, at least 50 ms), fade it out over half an interval and stop at the delay plus 1.5 intervals, at most 120 ms. With `interpolate` it SHALL draw the hand one capture interval late, blended between the last two poses.

#### Scenario: Tracking at 30 fps with poses 50 ms late

- **WHEN** the recorded rig wrist moves faster than 0.4 m/s over three consecutive poses at tracking 30 fps
- **THEN** no two consecutive draws at 60 fps show the same wrist pose
- **AND** a stop at 1 m/s overshoots by under 1 cm once the stopped pose arrived

#### Scenario: Tracking at 60 fps

- **WHEN** poses arrive 25 ms after capture at tracking 60 fps
- **THEN** the drawn hand equals the output before the measured delay was used, within 1 mm

### Requirement: Coasting and timers follow capture time

A hand missing from the newest pose SHALL keep a look-ahead that fades out over one capture interval. Velocity reset, pinch and grab debounce and joint-gate recovery SHALL count capture time, not poses. Hand mesh plugins SHALL read only the final filtered skeleton.

#### Scenario: A hand missing from the newest pose

- **WHEN** a hand moving at 1 m/s is absent from the newest pose
- **THEN** its look-ahead fades to zero over one capture interval after that pose arrived instead of ending at once

#### Scenario: One tracking fps against another

- **WHEN** a pinch distance stays past its threshold at tracking 30, 60 or 120 fps
- **THEN** the pinch starts after the same 12 ms of capture time, not after the same number of poses
