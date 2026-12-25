# hand-display-timeline Specification

## Purpose

Explain hand update delays on the managed Windows display path by joining timestamps and run-local identifiers, without recording camera or pose content.

## Requirements

### Requirement: Native presentation timing and unavailable compositor attribution

The timeline SHALL record accelerated paint, shared-texture copy submission, observed completion, Present ID and matched DXGI sync where supported. The pinned browser's draw-to-paint join SHALL be unavailable because it lacks exact compositor-token lineage. The timeline SHALL NOT infer identity using pixels, readback, callback order or timestamps.

#### Scenario: Superseded draw and repeated image

- **WHEN** the compositor skips one draw and the presenter uses the same successful texture copy for two Presents
- **THEN** no draw-to-paint match is inferred and both Present IDs refer to the same full copy without counting two distinct images

#### Scenario: An overlap copy leaves older pixels

- **WHEN** an accelerated texture fills only part of the existing page texture
- **THEN** the copy and subsequent Present are recorded without claiming lineage for the whole image

#### Scenario: Optional or incomplete native timing

- **WHEN** a completion query is pending, paint is uncorrelated, or DXGI stats are unavailable or disjoint
- **THEN** CPU submission and Present results remain separate observations and unavailable completion or sync evidence does not become an age measurement

### Requirement: Passive capture-to-sample lineage

The timeline SHALL record supported camera frame IDs and arrival QPC, frame-set membership and inference spans, raw callback sequence and QPC before latest-wins, and actual host-channel publication and page admission. Each traced draw SHALL report the pose sample's requested target time and the input publication IDs actually used. Correlation SHALL use scoped IDs and checked monotonic clocks.

#### Scenario: A newer raw callback replaces an older one

- **WHEN** two provider callbacks arrive before the channel selects the latest live slot
- **THEN** both before-drop observations can be recorded but only the selected observation joins that channel publication, page admission and any later sample that uses it

#### Scenario: Multiple input dependencies

- **WHEN** a draw holds an older observation or predicts forward using the current raw pose and previous raw input
- **THEN** the observation anchor and direct earlier prediction inputs are distinguished from recursive filter state, and sample target time is distinct from observation or arrival time

#### Scenario: Uninstrumented provider and retired identity

- **WHEN** a provider lacks camera/inference instrumentation, or a new document or source reuses a previous numeric ID
- **THEN** unavailable stages are marked as such and no correlation crosses the retired identity or invents provider internals

### Requirement: Run-scoped opt-in and bounded local export

Managed native runs SHALL offer explicit run-scoped activation and local export of one bounded timing trace. Default runs SHALL perform no timeline sampling, allocations, IPC or GPU queries. Capture SHALL not start hardware, alter ordinary input/rendering or persist into configurations, packages or later runs. Producers SHALL not wait for trace capacity, processing or I/O.

#### Scenario: Off by default

- **WHEN** a managed app starts normally or a person only opens Debug
- **THEN** timeline collection does not start, and existing behavior and unrelated diagnostics are unchanged

#### Scenario: Slow consumer or full buffer

- **WHEN** an enabled buffer, transport or query pool cannot accept more evidence within its bound
- **THEN** the affected loss is visible independently of queue capacity, the retained evidence remains bounded and the live producer continues without waiting

#### Scenario: Export from the owning run

- **WHEN** a person finishes an opted-in capture or the owning run stops
- **THEN** the local bounded export contains only allowlisted timing records, run-local IDs, counts and wrist positions, with incomplete tails identified, no camera imagery and no joint other than the wrist
- **AND** the summary gives rates and p50/p95 ages and gaps with sample counts, differentiating missing evidence from measured zero

#### Scenario: Capture expires while the app runs

- **WHEN** the opted-in capture reaches its time limit before the app stops
- **THEN** collection ends and the summary and download become available without stopping the app

### Requirement: Display-time hand poses between tracker poses

The page's hand input SHALL keep a tracked hand moving between tracker poses, also late ones. With `predict`, the default, it SHALL keep the newest pose's velocity until the next pose is half a capture interval overdue (measured delay plus 1.5 intervals, at least 50 ms), fade it out over one interval and stop at the delay plus 2.5 intervals, at most 150 ms, all moved by the display lead past 8 ms. With `interpolate` it SHALL draw the hand one interval late, blended between the last two poses.

#### Scenario: Tracking at 30 fps with poses 50 ms late

- **WHEN** the recorded rig wrist moves faster than 0.4 m/s over three consecutive poses at tracking 30 fps
- **THEN** no two consecutive draws at 60 fps show the same wrist pose
- **AND** a stop at 1 m/s overshoots by under 1 cm once the stopped pose arrived

#### Scenario: Tracking at 60 fps

- **WHEN** poses arrive 25 ms after capture at tracking 60 fps
- **THEN** the drawn hand equals the output for the same poses arriving with no delay, within 1 mm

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

### Requirement: Coasting and timers follow capture time

A hand missing from the newest pose SHALL keep a look-ahead that fades out over one capture interval. Velocity reset, pinch and grab debounce and joint-gate recovery SHALL count capture time, not poses. Hand mesh plugins SHALL read only the final filtered skeleton.

#### Scenario: A hand missing from the newest pose

- **WHEN** a hand moving at 1 m/s is absent from the newest pose
- **THEN** its look-ahead fades to zero over one capture interval after that pose arrived instead of ending at once

#### Scenario: One tracking fps against another

- **WHEN** a pinch distance stays past its threshold at tracking 30, 60 or 120 fps
- **THEN** the pinch starts after the same 8 ms of capture time, not after the same number of poses

### Requirement: A new pose glides in from the last draw

With `predict`, a new pose SHALL move each drawn joint from where the newest draw showed it to the pose's own look-ahead over one capture interval, or three at intervals of 20 ms or less, when that draw's display time lies within one interval before the pose arrived. The glide SHALL cover at most twice the joint's own movement since the previous pose; the rest applies at once. Without a known arrival time or such a draw, and with `interpolate`, the pose SHALL apply at once.

#### Scenario: Tracking at 28 fps beside a page drawing at 60 fps

- **WHEN** the recorded rig wrist moves faster than 0.3 m/s, tracker passes take 35 ms and each takes the newest 60 fps camera frame
- **THEN** the drawn wrist's step along the direction of travel changes by under 5.5 mm, root mean square, from one draw to the next

#### Scenario: Tracking at about 60 fps with a 69 ms display lead

- **WHEN** the recorded rig wrist moves faster than 0.3 m/s, passes of 15.2 ms take frame sets at a PC's own camera arrival times with the camera view on, and the page draws at that PC's draw times 69 ms ahead
- **THEN** under 45% of the draws move the wrist, along its direction of travel, under half or over 1.5 times its true step
- **AND** the steps differ from the true ones by under 6.5 mm, root mean square, and the drawn wrist trails the true one by under 12 mm

#### Scenario: A hand that sped up

- **WHEN** at tracking 30 fps a pose puts a hand further along than the look-ahead drawn 5 ms before it arrived
- **THEN** a draw at that same display time shows the hand where it was drawn before
- **AND** half of the correction is left half a capture interval later and none one interval later

#### Scenario: A hand that sped up at tracking 60 fps

- **WHEN** at tracking 60 fps a pose puts a hand further along than the look-ahead drawn 5 ms before it arrived
- **THEN** a draw at that same display time shows the hand where it was drawn before
- **AND** two thirds of the correction are left one capture interval later, half one and a half intervals later and none three intervals later

#### Scenario: A hand that stopped

- **WHEN** a hand moving at 1 m/s stops and the pose that shows it at rest arrives
- **THEN** the drawn hand is within 1 cm of the stop from the next draw on

#### Scenario: Dropping a lost hand is not a draw

- **WHEN** a stage drops hands past their grace period through `HandInput.expire`
- **THEN** the next pose still glides from the newest `sample`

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

### Requirement: Drawn and tracker wrist positions

An opted-in timeline SHALL record each hand a traced draw showed as its wrist position with the draw's ID, the hand's ID, whether it was coasting, the draw start and its display target, and each hand of an admitted pose as its wrist position at the pose's capture time. Positions SHALL be integer micrometres in the panel frame. The host SHALL refuse a page record whose position is on a timing kind, missing from a wrist kind, not finite, or beyond 100 m.

#### Scenario: A drawn hand

- **WHEN** a traced draw shows a hand whose wrist is at -0.0425, -0.0071 and 0.31 m
- **THEN** the export holds a drawn wrist record with that draw's ID, the hand's ID, the draw start, the display target and -42500, -7100 and 310000 µm

#### Scenario: An admitted pose

- **WHEN** the page admits a pose holding a tracked hand
- **THEN** the export holds a tracker wrist record with the pose's sequence, the hand's ID and the pose's capture time on the host clock

#### Scenario: A malformed page record

- **WHEN** a page record carries a position on a timing kind, no position on a wrist kind, a value that is not finite, or a position beyond 100 m
- **THEN** the host records nothing for it

#### Scenario: A host that records no wrist

- **WHEN** the page sends a wrist record to a host built before wrist records
- **THEN** the host ignores it and records the page's timing records as before

### Requirement: The recorded sample target is the time the draw sampled at

A traced draw's requested sample target SHALL be the page time its hands were sampled at: the draw time with no correction stage, and the display time with one.

#### Scenario: A traced draw without a correction layer

- **WHEN** a draw starts at page time T with the display lead at 69 ms and no correction layer
- **THEN** its sample target is T on the host clock and not T plus 69 ms

#### Scenario: A traced draw with a correction layer

- **WHEN** a draw starts at page time T with the display lead at 69 ms and a correction layer on
- **THEN** its sample target is T plus 69 ms on the host clock

### Requirement: Moving wrist jitter without a correction layer stays at the Hands view level

With no correction layer the drawn wrist's jitter while the hand moves faster than 0.3 m/s SHALL be no more than the Hands view path's, which samples at the draw time with the default lead, in a replay of a recorded hand.

#### Scenario: Replay of the recorded rig hand

- **WHEN** the recording is replayed through the app's no-layer sampling and through sampling at the draw time plus a 69 ms lead
- **THEN** the no-layer wrist's moving jitter is under 3.5 mm and under three quarters of the measured-lead path's
