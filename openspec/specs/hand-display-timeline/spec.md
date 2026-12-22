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
- **THEN** the local bounded export contains only allowlisted timing records, run-local IDs and counts, with incomplete tails identified and no camera imagery or joint data
- **AND** the summary gives rates and p50/p95 ages and gaps with sample counts, differentiating missing evidence from measured zero

#### Scenario: Capture expires while the app runs

- **WHEN** the opted-in capture reaches its time limit before the app stops
- **THEN** collection ends and the summary and download become available without stopping the app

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
- **THEN** the pinch starts after the same 8 ms of capture time, not after the same number of poses
