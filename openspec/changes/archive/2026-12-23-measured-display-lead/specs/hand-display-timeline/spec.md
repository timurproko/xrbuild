## MODIFIED Requirements

### Requirement: Display-time hand poses between tracker poses

The page's hand input SHALL keep a tracked hand moving between tracker poses, also late ones. With `predict`, the default, it SHALL keep the newest pose's velocity until the next pose is half a capture interval overdue (measured delay plus 1.5 intervals, at least 50 ms), fade it out over one interval and stop at the delay plus 2.5 intervals, at most 150 ms, all moved by the display lead past 8 ms. With `interpolate` it SHALL draw the hand one interval late, blended between the last two poses.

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

#### Scenario: A display lead of 69 ms

- **WHEN** a hand moves at 1 m/s at tracking 30 fps, poses arrive 40 ms after capture and the display lead is 69 ms
- **THEN** every draw until the next pose shows the wrist within 0.5 mm of where it is 69 ms later
- **AND** the look-ahead still keeps its speed until the next pose is half an interval overdue in page time, then fades out over one interval

#### Scenario: A hand missing from the newest pose at a 69 ms lead

- **WHEN** a hand is absent from the newest pose and the display lead is 69 ms
- **THEN** half of its look-ahead is left half an interval after that pose arrived, and none one interval after
- **AND** a new pose still glides in from the newest draw

## ADDED Requirements

### Requirement: The display lead is measured on every run

On the managed Windows display path the host SHALL measure each page frame's delay from its copy to the vblank that first showed it from DXGI frame statistics, and send the median of 64 with the newest four copy times after every presented frame. The page SHALL predict hands to its display lead: that median, plus its median from a frame's hand sample to that frame's copy, plus 8 ms of scan-out, at most 150 ms.

#### Scenario: Timing of the browser's 60 Hz timer on a PC

- **WHEN** draws end 5.4 ms after their hand sample, the browser paints them 22.5 ms later and the host reports 32.7 ms from copy to vblank
- **THEN** the page's share is 27.9 ms and the display lead is 68.6 ms
- **AND** the copy that lands right after a draw, which still shows the previous draw, is not taken as that draw's copy

#### Scenario: Frames the host starts

- **WHEN** the host starts each page frame itself
- **THEN** the page takes the first copy after a draw ended as that draw's copy

#### Scenario: A page that reads messages late

- **WHEN** the page reads only every second display message
- **THEN** it still matches every draw to its copy, because each message carries the newest four copies

#### Scenario: Not measured yet

- **WHEN** the host sends no display timing, has measured fewer than 8 frames, or the page matched fewer than 8 draws
- **THEN** the page predicts hands by the app's `displayLatencyMs`, 8 ms by default

#### Scenario: Presents that show no new copy

- **WHEN** a Present repeats an earlier copy, presents black, or its vblank comes before its copy or more than 500 ms after it
- **THEN** the host counts no delay for it

#### Scenario: A headset session

- **WHEN** the page presents to a WebXR headset
- **THEN** hands and eyes keep the headset's own prediction and the display lead is not applied
