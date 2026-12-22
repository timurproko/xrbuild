## MODIFIED Requirements

### Requirement: Display-time hand poses between tracker poses

The page's hand input SHALL keep a tracked hand moving between tracker poses even when poses arrive later than 50 ms. With `predict`, the default, it SHALL keep the newest pose's velocity until the next pose is half a capture interval overdue (measured delay plus 1.5 intervals, at least 50 ms), fade it out over one interval and stop at the delay plus 2.5 intervals, at most 150 ms. With `interpolate` it SHALL draw the hand one capture interval late, blended between the last two poses.

#### Scenario: Tracking at 30 fps with poses 50 ms late

- **WHEN** the recorded rig wrist moves faster than 0.4 m/s over three consecutive poses at tracking 30 fps
- **THEN** no two consecutive draws at 60 fps show the same wrist pose
- **AND** a stop at 1 m/s overshoots by under 1 cm once the stopped pose arrived

#### Scenario: Tracking at 60 fps

- **WHEN** poses arrive 25 ms after capture at tracking 60 fps
- **THEN** the drawn hand equals the output before the measured delay was used, within 1 mm

#### Scenario: A pose half an interval overdue

- **WHEN** a hand moves at 1 m/s at tracking 30 fps, poses arrive 40 ms after capture and the newest pose is 90 ms old
- **THEN** the hand is drawn 90 mm ahead of that pose
- **AND** from 123 ms on it stays 107 mm ahead

## ADDED Requirements

### Requirement: A new pose glides in from the last draw

With `predict`, a new pose SHALL move each drawn joint from where the newest draw showed it to the pose's own look-ahead over one capture interval, when that draw's display time lies within one interval before the pose arrived. The glide SHALL cover at most twice the joint's own movement since the previous pose; the rest applies at once. Without a known arrival time or such a draw, and with `interpolate`, the pose SHALL apply at once.

#### Scenario: Tracking at 28 fps beside a page drawing at 60 fps

- **WHEN** the recorded rig wrist moves faster than 0.3 m/s, tracker passes take 35 ms and each takes the newest 60 fps camera frame
- **THEN** the drawn wrist's step along the direction of travel changes by under 5.5 mm, root mean square, from one draw to the next

#### Scenario: A hand that sped up

- **WHEN** a pose puts a hand further along than the look-ahead drawn 5 ms before it arrived
- **THEN** a draw at that same display time shows the hand where it was drawn before
- **AND** half of the correction is left half a capture interval later and none one interval later

#### Scenario: A hand that stopped

- **WHEN** a hand moving at 1 m/s stops and the pose that shows it at rest arrives
- **THEN** the drawn hand is within 1 cm of the stop from the next draw on

#### Scenario: Dropping a lost hand is not a draw

- **WHEN** a stage drops hands past their grace period through `HandInput.expire`
- **THEN** the next pose still glides from the newest `sample`
